// Dashboard principale — redesign "professional light"
import { useMemo, useState, lazy, Suspense } from "react";
import { isCounted } from "@/lib/metricsEngine";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { it } from "date-fns/locale";
import { MainLayout } from "@/components/layout/MainLayout";
import { DashCard } from "@/components/dashboard/modern/DashCard";
import { useKPIYoY } from "@/hooks/useKPIYoY";
import { useAdvancedKPIStats, type AdvancedKPIFilters } from "@/hooks/useAdvancedKPIStats";
import { useAziende } from "@/hooks/useAziende";
import { useOrdini, type Ordine } from "@/hooks/useOrdini";
import { useOrdiniRighe } from "@/hooks/useOrdiniRighe";
import { useClienti } from "@/hooks/useClienti";
import { useBrands } from "@/hooks/useBrands";
import { useAuth } from "@/hooks/useAuth";
import { useReorderAlerts } from "@/hooks/useReorderTracking";
import { OrderStatusBadge } from "@/components/ui/status-badge";
import { aziendaColorValue, buildAziendaColorMap } from "@/lib/aziendaColor";
import { periodStart, periodEnd, type DashboardPeriod } from "@/lib/periodRange";
import { supabase } from "@/integrations/supabase/client";

import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerClose } from "@/components/ui/drawer";
import type { ProformaData } from "@/components/ordini/ProformaDialog";
import {
  ChevronRight,
  Download,
  TrendingUp,
  Building2,
  Package,
  Repeat,
} from "lucide-react";
import { formatNumber } from "@/lib/format";
import { csvCell } from "@/lib/csvSafe";
import { PromemoriaWidget } from "@/components/dashboard/PromemoriaWidget";
import { useWidgetIphone } from "@/hooks/useWidgetIphone";
import { NumeroAnimato, SlidingThumb, useSlidingThumb } from "@/components/ui/moments";

// html2canvas + jsPDF pesano ~590kB: caricati solo al primo "Apri proforma",
// non nel bundle iniziale della dashboard (pagina più visitata dell'app).
// Il grafico (recharts, la libreria più pesante dell'app) si scarica a parte:
// il primo avvio non lo aspetta, e le altre pagine non lo scaricano affatto.
const DashRevenueChart = lazy(() => import("@/components/dashboard/DashRevenueChart").then((m) => ({ default: m.DashRevenueChart })));
const ProformaDialog = lazy(() =>
  import("@/components/ordini/ProformaDialog").then((m) => ({ default: m.ProformaDialog }))
);

const formatNumberIT = (value: number) =>
  Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const formatCurrency = (value: number) => `${formatNumberIT(value)} €`;
const formatCompact = (value: number) =>
  Math.abs(value) >= 10000 ? `${formatNumberIT(value / 1000)}k €` : formatCurrency(value);
/** Con centesimi, per righe/totale ordine — dove la precisione conta. */
const formatCurrencyPrecise = (value: number) =>
  `${value.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

type Period = DashboardPeriod;

const periodLabels: Record<Period, string> = {
  mese: "Mese",
  trimestre: "90 giorni",
  anno: "Anno",
};


function deltaPct(curr: number, prev: number): number | null {
  if (!prev) return null;
  return ((curr - prev) / prev) * 100;
}

// Sfondo tenue derivato dal colore identità azienda: gli hex si possono
// sfumare con l'alpha, i fallback in CSS var restano su un grigio neutro.
function softBg(color: string) {
  return color.startsWith("#") ? `${color}1f` : "hsl(var(--scatto-ink) / 0.06)";
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
}

function relativeTime(iso: string | null) {
  if (!iso) return "N/D";
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (diffMin < 1) return "adesso";
  if (diffMin < 60) return `${diffMin} min fa`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `${h} h fa`;
  const d = Math.floor(h / 24);
  if (d === 1) return "ieri";
  if (d < 30) return `${d} giorni fa`;
  return format(new Date(iso), "d MMM", { locale: it });
}

function daysAgo(iso: string | null | undefined) {
  if (!iso) return null;
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
}

const statusLabels: Record<Ordine["status"], string> = {
  completato: "Completato",
  in_attesa: "In attesa",
  spedito: "Spedito",
  annullato: "Annullato",
  stand_by: "Stand-by",
};

/** Subtotale di una riga ordine: stessa formula di ModificaOrdineDialog (pezzi × prezzo, sconti a cascata). */
function rigaSubtotale(riga: { quantita_pezzi: number; quantita_cartoni: number; prezzo_unitario: number; sc1: number; sc2: number; sc3: number; pezziPerCartone: number }): number {
  const pezziTotali = riga.quantita_pezzi + riga.quantita_cartoni * riga.pezziPerCartone;
  const prezzoBase = pezziTotali * riga.prezzo_unitario;
  const scontoTotale = 1 - (1 - riga.sc1 / 100) * (1 - riga.sc2 / 100) * (1 - riga.sc3 / 100);
  return prezzoBase * (1 - scontoTotale);
}


/** Pillola compatta per una riga fornitore: "nuovo" se assente l'anno prima, altrimenti su/giù. */
function FornitorePill({ curr, prev }: { curr: number; prev: number }) {
  if (prev <= 0) {
    return (
      <span className="inline-flex items-center rounded-full bg-scatto-ink/5 px-2 py-0.5 text-xs font-semibold text-scatto-muted">
        nuovo
      </span>
    );
  }
  const d = ((curr - prev) / prev) * 100;
  return <DeltaBadge deltaPct={d} />;
}

function DeltaBadge({ deltaPct, size = "sm" }: { deltaPct: number | null; size?: "sm" | "md" }) {
  const positive = deltaPct !== null && deltaPct >= 0;
  return (
    <span
      className={`inline-flex items-center rounded-full font-semibold tabular-nums ${
        size === "md" ? "px-2 py-1 text-xs" : "px-2 py-0.5 text-xs"
      } ${
        deltaPct === null
          ? "bg-scatto-ink/5 text-scatto-muted"
          : positive
          ? "bg-scatto-success/[0.14] text-scatto-success"
          : "bg-scatto-danger/[0.14] text-scatto-danger"
      }`}
    >
      {deltaPct === null ? "N/D" : `${positive ? "↑" : "↓"} ${formatNumber(Math.abs(deltaPct), 1)}%`}
    </span>
  );
}

const Index = () => {
  const now = useMemo(() => new Date(), []);
  const currentMonthIndex = now.getMonth();
  const [period, setPeriod] = useState<Period>("mese");
  const periodSeg = useSlidingThumb<HTMLDivElement>(':scope > [aria-pressed="true"]');
  const { user } = useAuth();

  // Stessi confini della pagina KPI (periodo aperto, mese in corso incluso):
  // dashboard e KPI devono leggere esattamente gli stessi ordini.
  const start = useMemo(() => periodStart(period, now), [period, now]);
  const end = useMemo(() => periodEnd(now), [now]);

  const kpiFilters: AdvancedKPIFilters = useMemo(
    () => ({ clienteIds: [], aziendaIds: [], brandIds: [], startDate: start, endDate: end }),
    [start, end]
  );

  // Cambiando periodo restano i numeri di prima (attenuati) finché arrivano i
  // nuovi, poi il fatturato scorre al nuovo valore.
  const { data: yoy, isLoading: yoyLoading, isPlaceholderData: yoyPrecedenti } = useKPIYoY(kpiFilters, { mantieniPrecedenti: true });
  const { data: stats, isLoading: statsLoading, isPlaceholderData: statsPrecedenti } = useAdvancedKPIStats(kpiFilters, { mantieniPrecedenti: true });

  const { data: aziendeList, isLoading: aziendeLoading } = useAziende();
  const { data: ordini, isLoading: ordiniLoading } = useOrdini();
  const { data: clienti } = useClienti();
  const { data: brands } = useBrands();
  const { data: reorderAlerts, isLoading: reorderLoading } = useReorderAlerts();

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const { data: selectedOrderRighe } = useOrdiniRighe(selectedOrderId ?? undefined);
  const [isProformaOpen, setIsProformaOpen] = useState(false);
  const [proformaData, setProformaData] = useState<ProformaData | null>(null);

  const aziendaColorMap = useMemo(() => buildAziendaColorMap(aziendeList || []), [aziendeList]);
  const aziendaMap = useMemo(
    () => new Map((aziendeList || []).map((a) => [a.id, a])),
    [aziendeList]
  );

  const isLoading = yoyLoading || statsLoading || aziendeLoading || ordiniLoading;
  const aggiornando = !isLoading && (yoyPrecedenti || statsPrecedenti);

  const firstName =
    (user?.user_metadata?.full_name as string | undefined)?.split(" ")[0] ||
    user?.email?.split("@")[0] ||
    "";
  const hour = now.getHours();
  const greeting = hour < 13 ? "Buongiorno" : hour < 18 ? "Buon pomeriggio" : "Buonasera";

  // KPI del periodo selezionato: stessa fonte della pagina KPI
  // (useAdvancedKPIStats con gli stessi filtri) — i numeri devono coincidere.
  const fatturato = stats?.fatturatoTotale ?? 0;
  const fatturatoDelta = deltaPct(fatturato, yoy?.prev.fatturato ?? 0);
  const ordiniCount = stats?.ordiniTotali ?? 0;
  const ordiniDelta = deltaPct(ordiniCount, yoy?.prev.ordiniCount ?? 0);
  const clientiAttivi = stats ? stats.clientiKPI.filter((c) => c.fatturato > 0).length : 0;
  const clientiPrev = yoy ? Array.from(yoy.clientiYoY.values()).filter((c) => c.prev > 0).length : 0;
  const clientiDelta = deltaPct(clientiAttivi, clientiPrev);
  const ticket = ordiniCount > 0 ? (stats?.scontrinoMedio ?? fatturato / ordiniCount) : null;
  const ticketPrev = yoy && yoy.prev.ordiniCount > 0 ? yoy.prev.fatturato / yoy.prev.ordiniCount : 0;
  const ticketDelta = ticket !== null ? deltaPct(ticket, ticketPrev) : null;
  const cartoniTotali = stats?.cartoniTotali ?? 0;
  const pezziTotali = stats?.pezziTotali ?? 0;

  // Widget iPhone (solo app nativa): gli stessi numeri di questa schermata,
  // passati solo con il periodo "Mese" e a dati definitivi.
  useWidgetIphone({
    pronto: period === "mese" && !!stats && !!yoy && !statsPrecedenti && !yoyPrecedenti,
    fatturatoMese: fatturato,
    fatturatoAnnoScorso: yoy ? yoy.prev.fatturato : null,
    variazionePct: fatturatoDelta,
    ordini,
  });
  // Senza costi di acquisto (utile = fatturato) il margine non è calcolabile: N/D, non 100%.
  const costiMancanti = !!stats && stats.fatturatoTotale > 0 && Math.abs((stats.utileLordo ?? 0) - stats.fatturatoTotale) < 0.005;
  const marginePct = costiMancanti ? null : stats?.marginePercentuale ?? null;

  // Confronto sui soli mesi CHIUSI dell'anno (mai il mese in corso, che è
  // parziale): stessa fonte dati del grafico sotto (yoy.monthlyComparison),
  // così il badge e la linea del grafico non possono più raccontare due
  // storie diverse — unica funzione di calcolo condivisa (deltaPct sopra).
  const chartClosedComparison = useMemo(() => {
    if (!yoy) return null;
    const closedMonths = yoy.monthlyComparison.slice(0, currentMonthIndex);
    if (closedMonths.length === 0) return null;
    const curr = closedMonths.reduce((s, m) => s + m.curr, 0);
    const prev = closedMonths.reduce((s, m) => s + m.prev, 0);
    return {
      curr,
      prev,
      deltaPct: deltaPct(curr, prev),
      monthsIncluded: closedMonths.length,
      lastMonthLabel: closedMonths[closedMonths.length - 1]?.mese,
    };
  }, [yoy, currentMonthIndex]);

  const yearPrev = yoy?.yearPrev ?? now.getFullYear() - 1;
  const heroPeriodText: Record<Period, string> = {
    mese: format(start, "MMMM yyyy", { locale: it }),
    trimestre: "ultimi 90 giorni",
    anno: `Gen–${format(end, "MMM yyyy", { locale: it })}`,
  };
  const heroConfrontoText: Record<Period, string> = {
    mese: `vs ${format(start, "d", { locale: it })}–${format(end, "d MMM", { locale: it })} ${yearPrev}`,
    trimestre: `vs stessi giorni del ${yearPrev}`,
    anno: `vs 1 gen–${format(end, "d MMM", { locale: it })} ${yearPrev}`,
  };
  const sparkValues = (yoy?.monthlyComparison || [])
    .slice(0, currentMonthIndex + 1)
    .map((m) => m.curr);
  // Fatturato dell'anno in corso: 1° gennaio → oggi (somma dei mesi già
  // trascorsi + mese corrente), indipendente dal periodo selezionato sopra.
  const fatturatoYTD = sparkValues.reduce((s, v) => s + v, 0);


  // Obiettivo mensile: media del fatturato negli ultimi 12 mesi (stessa logica
  // già usata in KPI/Provvigioni) — nessun target reale impostabile esiste
  // oggi, è una stima automatica.
  const obiettivoMensile = useMemo(() => {
    if (!yoy) return null;
    const rolling: number[] = [];
    for (let k = 1; k <= 12; k++) {
      const raw = currentMonthIndex - k;
      const idx = ((raw % 12) + 12) % 12;
      rolling.push(raw >= 0 ? yoy.monthlyComparison[idx].curr : yoy.monthlyComparison[idx].prev);
    }
    const obiettivo = rolling.some((v) => v > 0) ? rolling.reduce((a, b) => a + b, 0) / 12 : 0;
    const fatturatoMese = yoy.monthlyComparison[currentMonthIndex]?.curr ?? 0;
    return { obiettivo, fatturatoMese };
  }, [yoy, currentMonthIndex]);
  const giorniNelMese = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const giorniRimanenti = Math.max(0, giorniNelMese - now.getDate());

  const fornitori = useMemo(() => {
    if (!yoy) return [];
    return Array.from(yoy.aziendeYoY.values())
      .filter((a) => a.curr > 0)
      .map((a) => ({ ...a, nome: aziendaMap.get(a.id)?.nome || "N/D" }))
      .sort((a, b) => b.curr - a.curr)
      .slice(0, 10);
  }, [yoy, aziendaMap]);
  const [fornitoriEspanso, setFornitoriEspanso] = useState(false);
  const fornitoriVisibili = fornitoriEspanso ? fornitori : fornitori.slice(0, 5);
  const fornitoreMax = Math.max(1, ...fornitori.map((f) => f.curr));

  const attivitaRecente = useMemo(() => {
    // Stessa regola di KPI/Ordini: esclusi annullato e stand_by, data_ordine come riferimento
    return [...(ordini || [])]
      .filter(isCounted)
      .sort(
        (a, b) =>
          new Date(b.data_ordine || b.created_at).getTime() -
          new Date(a.data_ordine || a.created_at).getTime()
      )
      .slice(0, 6);
  }, [ordini]);

  const selectedOrder = selectedOrderId ? attivitaRecente.find((o) => o.id === selectedOrderId) ?? null : null;
  const selectedOrderTotale = selectedOrder ? Number(selectedOrder.totale) : 0;

  // Apre la proforma dell'ordine selezionato: stessa costruzione dati di
  // handleShowProforma in pagina Ordini, righe recuperate al volo (codice e
  // brand non servono altrove in dashboard quindi non sono nell'hook condiviso).
  const handleApriProforma = async (order: Ordine) => {
    const cliente = clienti?.find((c) => c.id === order.cliente_id);
    const azienda = aziendeList?.find((a) => a.id === order.azienda_id);

    const { data: righeData } = await supabase
      .from("ordini_righe")
      .select(`*, prodotti (nome, codice, pezzi_per_cartone, brand_id)`)
      .eq("ordine_id", order.id);

    setProformaData({
      ordine_id: order.id,
      azienda_id: order.azienda_id,
      codice: order.codice || `ORD-${order.id.slice(0, 8)}`,
      created_at: order.created_at,
      data_ordine: order.data_ordine,
      cliente_nome: cliente?.nome || order.clienti?.nome || "N/A",
      cliente_indirizzo: cliente?.indirizzo || undefined,
      cliente_citta: cliente?.citta || undefined,
      cliente_cap: cliente?.cap || undefined,
      cliente_piva: cliente?.partita_iva || undefined,
      azienda_nome: azienda?.nome || order.aziende?.nome || "N/A",
      azienda_indirizzo: azienda?.indirizzo || undefined,
      azienda_citta: azienda?.citta || undefined,
      tipo_pagamento: order.tipo_pagamento || "Contanti",
      sconto: Number(order.sconto) || 0,
      sconto_merce: Number(order.sconto_merce) || 0,
      totale: Number(order.totale),
      note: order.note || undefined,
      righe: (righeData || []).map((r: any) => {
        const brandName = brands?.find((b) => b.id === r.prodotti?.brand_id)?.name;
        return {
          prodotto_codice: r.prodotti?.codice || undefined,
          prodotto_nome: r.prodotti?.nome || "Prodotto",
          prodotto_brand: brandName,
          prezzo_unitario: Number(r.prezzo_unitario),
          quantita_pezzi: r.quantita_pezzi,
          quantita_cartoni: r.quantita_cartoni,
          pezzi_per_cartone: Number(r.pezzi_per_cartone) || r.prodotti?.pezzi_per_cartone || 1,
          sc1: Number(r.sc1) || 0,
          sc2: Number(r.sc2) || 0,
          sc3: Number(r.sc3) || 0,
          is_omaggio: !!r.is_omaggio,
        };
      }),
    });
    setSelectedOrderId(null);
    setIsProformaOpen(true);
  };

  const handleExport = () => {
    const rows: string[][] = [
      ["Dashboard", periodLabels[period], format(now, "dd/MM/yyyy")],
      [],
      ["KPI", "Valore", "Var. %"],
      ["Fatturato", String(Math.round(fatturato)), fatturatoDelta === null ? "N/D" : fatturatoDelta.toFixed(1)],
      ["Ordini", String(ordiniCount), ordiniDelta === null ? "N/D" : ordiniDelta.toFixed(1)],
      ["Clienti attivi", String(clientiAttivi), clientiDelta === null ? "N/D" : clientiDelta.toFixed(1)],
      ["Scontrino medio", ticket === null ? "N/D" : String(Math.round(ticket)), ticketDelta === null ? "N/D" : ticketDelta.toFixed(1)],
      [],
      ["Fornitore", "Fatturato"],
      ...fornitori.map((f) => [f.nome, String(Math.round(f.curr))]),
    ];
    const csv = rows.map((r) => r.map((c) => csvCell(c ?? "", ";", true)).join(";")).join("\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `dashboard-${format(now, "yyyy-MM-dd")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const oggiRaw = format(now, "EEEE d MMMM", { locale: it });
  const oggiLabel = oggiRaw.charAt(0).toUpperCase() + oggiRaw.slice(1);
  const supportMetrics: Array<{ label: string; value: string; delta: number | null; href?: string }> = [
    { label: "Ordini", value: formatNumberIT(ordiniCount), delta: ordiniDelta, href: "/ordini" },
    { label: "Clienti attivi", value: clientiAttivi > 0 ? formatNumberIT(clientiAttivi) : "N/D", delta: clientiDelta, href: "/clienti" },
    { label: "Scontrino medio", value: ticket === null ? "N/D" : formatCurrency(ticket), delta: ticketDelta },
    { label: "Cartoni · pezzi", value: `${formatNumberIT(cartoniTotali)} · ${formatNumberIT(pezziTotali)}`, delta: null },
    // Il margine compare solo quando i costi d'acquisto ci sono: senza costi non è calcolabile.
    ...(marginePct !== null ? [{ label: "Margine", value: `${formatNumber(marginePct, 1)}%`, delta: null }] : []),
  ];
  const daRiordinare = (reorderAlerts || []).slice(0, 5);

  return (
    <MainLayout>
      <div className="mx-auto max-w-[1400px] space-y-6 text-scatto-ink">
          {/* 1 — INTESTAZIONE: dove sono, che giorno è, che periodo guardo */}
          <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-medium text-scatto-muted">{oggiLabel}</p>
              <h1 className="font-display text-2xl font-bold tracking-tight text-scatto-ink">
                {greeting}{firstName ? <>, <span className="titolo-accento">{firstName}</span></> : ""}
              </h1>
            </div>

            <div className="flex items-center gap-2">
              <div ref={periodSeg.listRef} role="group" aria-label="Periodo" className="chip-group relative flex-1 md:flex-initial">
                <SlidingThumb ref={periodSeg.thumbRef} />
                {(Object.keys(periodLabels) as Period[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPeriod(p)}
                    aria-pressed={period === p}
                    className="chip relative min-h-11 flex-1 md:flex-initial"
                  >
                    {periodLabels[p]}
                  </button>
                ))}
              </div>
              <button onClick={handleExport} className="chip min-h-11 min-w-11 justify-center" aria-label="Esporta i dati della dashboard in CSV" title="Esporta CSV">
                <Download className="h-4 w-4" />
                <span className="hidden xl:inline">Esporta</span>
              </button>
            </div>
          </header>

          <div
            className={`grid grid-cols-1 gap-6 transition-opacity duration-200 xl:grid-cols-12 xl:items-start ${aggiornando ? "opacity-60" : ""}`}
            aria-busy={aggiornando || undefined}
          >
            {/* 2 — DATO PROTAGONISTA: fatturato del periodo + supporto nello stesso riquadro */}
            <div className="order-1 xl:col-span-8">
              {isLoading ? (
                <Skeleton className="h-72 rounded-xl" />
              ) : (
                <DashCard className="superficie-protagonista" bodyClassName="space-y-6">
                  <div className="grid gap-6 md:grid-cols-[1.1fr,1fr] md:items-start">
                    <div className="min-w-0">
                      <p className="text-sm text-scatto-muted">
                        Fatturato · <span className="capitalize">{heroPeriodText[period]}</span>
                      </p>
                      <p className="mt-1 font-display text-4xl font-bold tracking-tight tabular-nums text-scatto-ink">
                        <NumeroAnimato valore={fatturato} formato={formatCurrency} />
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <DeltaBadge deltaPct={fatturatoDelta} size="md" />
                        <span className="text-xs text-scatto-muted">{heroConfrontoText[period]}</span>
                      </div>
                    </div>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-4 border-t border-scatto-line pt-4 md:border-l md:border-t-0 md:pl-6 md:pt-0">
                      {supportMetrics.map((m) => {
                        const body = (
                          <>
                            <dt className="text-xs text-scatto-muted">{m.label}</dt>
                            <dd className="mt-1 font-display text-xl font-bold tracking-tight tabular-nums text-scatto-ink">{m.value}</dd>
                            {m.delta !== null && <dd className="mt-1"><DeltaBadge deltaPct={m.delta} /></dd>}
                          </>
                        );
                        return m.href ? (
                          <Link key={m.label} to={m.href} className="-m-2 rounded-lg p-2 transition-colors hover:bg-muted/50">{body}</Link>
                        ) : (
                          <div key={m.label}>{body}</div>
                        );
                      })}
                    </dl>
                  </div>

                  {obiettivoMensile && obiettivoMensile.obiettivo > 0 && (
                    <div className="border-t border-scatto-line pt-4">
                      <div className="flex items-baseline gap-2">
                        <h3 className="text-sm font-semibold text-scatto-ink">
                          Obiettivo di {format(now, "MMMM", { locale: it })}
                        </h3>
                        <span className="text-xs text-scatto-muted">media degli ultimi 12 mesi</span>
                        <span className="ml-auto text-sm font-bold tabular-nums text-scatto-ink">
                          {Math.round(Math.min((obiettivoMensile.fatturatoMese / obiettivoMensile.obiettivo) * 100, 100))}%
                        </span>
                      </div>
                      <div
                        className="my-2 h-2 w-full overflow-hidden rounded-full bg-muted"
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(Math.min((obiettivoMensile.fatturatoMese / obiettivoMensile.obiettivo) * 100, 100))}
                        aria-label="Avanzamento obiettivo del mese"
                      >
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${Math.min((obiettivoMensile.fatturatoMese / obiettivoMensile.obiettivo) * 100, 100)}%` }}
                        />
                      </div>
                      <div className="flex justify-between gap-2 text-xs tabular-nums text-scatto-muted">
                        <span>
                          {formatCurrency(obiettivoMensile.fatturatoMese)} su {formatCurrency(obiettivoMensile.obiettivo)}
                        </span>
                        <span>{giorniRimanenti > 0 ? `restano ${giorniRimanenti} giorni` : "ultimo giorno"}</span>
                      </div>
                    </div>
                  )}
                </DashCard>
              )}
            </div>

            {/* 3 — DA FARE OGGI: promemoria, clienti da riordinare, ultimi ordini */}
            <div className="order-2 grid grid-cols-1 gap-6 md:grid-cols-2 xl:col-span-4 xl:row-span-3 xl:grid-cols-1">
              <PromemoriaWidget />

              <DashCard
                title="Da riordinare"
                icon={<Repeat className="h-4 w-4" />}
                action={
                  <Link to="/riordino" className="inline-flex min-h-11 items-center gap-0.5 text-xs font-semibold text-primary">
                    Tutti <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                }
                bodyClassName="p-0 sm:p-0"
              >
                {reorderLoading ? (
                  <div className="space-y-2 p-4">
                    {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-11 w-full rounded-lg" />)}
                  </div>
                ) : daRiordinare.length === 0 ? (
                  <p className="px-4 py-6 text-sm text-scatto-muted sm:px-6">Nessun cliente in ritardo sul riordino.</p>
                ) : (
                  <ul className="divide-y divide-scatto-line">
                    {daRiordinare.map((a) => (
                      <li key={`${a.cliente_id}-${a.azienda_id}`}>
                        <Link to={`/clienti/${a.cliente_id}`} className="flex min-h-14 items-center gap-3 px-4 py-2 transition-colors hover:bg-muted/50 sm:px-6">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-scatto-ink">{a.cliente_nome}</p>
                            <p className="truncate text-xs text-scatto-muted">
                              {a.azienda_nome}
                              {a.ultimo_ordine_data ? ` · ultimo ${format(new Date(`${String(a.ultimo_ordine_data).slice(0, 10)}T12:00:00`), "d MMM", { locale: it })}` : ""}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-semibold tabular-nums text-destructive">
                            +{a.giorni_ritardo} gg
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </DashCard>

              <DashCard
                className="md:col-span-2 xl:col-span-1"
                title="Ultimi ordini"
                icon={<Package className="h-4 w-4" />}
                action={
                  <Link to="/ordini" className="inline-flex min-h-11 items-center gap-0.5 text-xs font-semibold text-primary">
                    Tutti <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                }
                bodyClassName="p-0 sm:p-0"
              >
                {isLoading ? (
                  <div className="space-y-2 p-4 sm:p-6">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Skeleton key={i} className="h-12 w-full rounded-xl" />
                    ))}
                  </div>
                ) : attivitaRecente.length === 0 ? (
                  <div className="flex flex-col items-center gap-3 py-8 text-center">
                    <Package className="h-6 w-6 text-scatto-muted" aria-hidden="true" />
                    <p className="text-sm text-scatto-muted">Nessun ordine recente</p>
                    <Link to="/ordini?nuovo=1" className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">
                      Crea ordine
                    </Link>
                  </div>
                ) : (
                  <ul className="divide-y divide-scatto-line">
                    {attivitaRecente.map((o) => {
                      const color = aziendaColorValue(o.azienda_id, aziendaColorMap);
                      const nomeCliente = o.clienti?.nome || "N/D";
                      const dataO = o.data_ordine ? new Date(`${o.data_ordine}T12:00:00`) : new Date(o.created_at);
                      return (
                        <li key={o.id}>
                          <button
                            type="button"
                            onClick={() => setSelectedOrderId(o.id)}
                            className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-muted/50 sm:px-6"
                          >
                            <span aria-hidden className="h-8 w-1 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-scatto-ink">{nomeCliente}</p>
                              <p className="truncate text-xs text-scatto-muted">
                                {format(dataO, "d MMM", { locale: it })} · {o.aziende?.nome || "N/D"}
                              </p>
                            </div>
                            <span className="shrink-0 text-right">
                              <span className="block font-display text-sm font-bold tabular-nums text-scatto-ink">
                                {o.totale ? formatCurrencyPrecise(Number(o.totale)) : "N/D"}
                              </span>
                              <OrderStatusBadge status={o.status} className="mt-0.5" />
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </DashCard>
            </div>

            {/* 4 — ANDAMENTO: anno in corso contro anno precedente */}
            <DashCard
              className="order-3 xl:col-span-8"
              title={`Andamento ${yoy?.yearCurr ?? now.getFullYear()}`}
              icon={<TrendingUp className="h-4 w-4" />}
              action={
                <div className="text-right">
                  <p className="font-display text-base font-bold tabular-nums text-scatto-ink">{formatCurrency(fatturatoYTD)}</p>
                  <p className="text-xs text-scatto-muted">
                    1 gen – {format(now, "d MMM", { locale: it })}
                    {chartClosedComparison?.deltaPct != null && (
                      <>
                        {" · "}
                        <span className={chartClosedComparison.deltaPct >= 0 ? "font-semibold text-scatto-success" : "font-semibold text-scatto-danger"}>
                          {chartClosedComparison.deltaPct >= 0 ? "+" : "−"}{formatNumber(Math.abs(chartClosedComparison.deltaPct), 1)}%
                        </span>{" "}
                        mesi chiusi
                      </>
                    )}
                  </p>
                </div>
              }
            >
              <div className="mb-4 flex items-center gap-4 text-xs text-scatto-muted">
                <span className="flex items-center gap-2">
                  <i className="inline-block h-[3px] w-4 rounded-full bg-scatto-accent" />
                  {yoy?.yearCurr ?? now.getFullYear()}
                </span>
                <span className="flex items-center gap-2">
                  <i className="inline-block h-[3px] w-4 rounded-full bg-scatto-muted/60" />
                  {yoy?.yearPrev ?? now.getFullYear() - 1}
                </span>
                <span className="ml-auto">€ per mese · data ordine</span>
              </div>
              {isLoading ? (
                <Skeleton className="h-56 w-full rounded-xl" />
              ) : (
                <Suspense fallback={<Skeleton className="h-56 w-full rounded-xl" />}>
                  <DashRevenueChart
                    data={yoy?.monthlyComparison || []}
                    currentMonthIndex={currentMonthIndex}
                    yearCurr={yoy?.yearCurr ?? now.getFullYear()}
                    yearPrev={yoy?.yearPrev ?? now.getFullYear() - 1}
                  />
                </Suspense>
              )}
            </DashCard>

            {/* 5 — FORNITORI del periodo */}
            <DashCard
              className="order-4 xl:col-span-8"
              title={`Fatturato per fornitore · ${periodLabels[period].toLowerCase()}`}
              icon={<Building2 className="h-4 w-4" />}
            >
              {isLoading ? (
                <div className="space-y-3">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Skeleton key={i} className="h-8 w-full rounded-lg" />
                  ))}
                </div>
              ) : fornitori.length === 0 ? (
                <p className="py-8 text-center text-sm text-scatto-muted">Nessun fatturato nel periodo</p>
              ) : (
                <>
                  <ul className="space-y-4">
                    {fornitoriVisibili.map((f) => {
                      const color = aziendaColorValue(f.id, aziendaColorMap);
                      return (
                        <li key={f.id}>
                          <Link to={`/analytics/azienda/${f.id}`} className="block rounded-lg transition-colors hover:bg-muted/40">
                            <div className="mb-2 flex items-center gap-2">
                              <span className="flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold text-scatto-ink">
                                <i className="inline-block h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ backgroundColor: color }} />
                                <span className="truncate">{f.nome}</span>
                              </span>
                              <FornitorePill curr={f.curr} prev={f.prev} />
                              <span className="w-24 flex-shrink-0 text-right font-display text-sm font-semibold tabular-nums text-scatto-ink">
                                {formatCurrency(f.curr)}
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                              <div
                                className="h-full rounded-full"
                                style={{ width: `${Math.max(4, (f.curr / fornitoreMax) * 100)}%`, backgroundColor: color }}
                              />
                            </div>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                  {fornitori.length > 5 && (
                    <button
                      onClick={() => setFornitoriEspanso((v) => !v)}
                      className="mt-4 flex min-h-11 items-center gap-2 text-xs font-semibold text-scatto-muted"
                    >
                      {fornitoriEspanso ? "Mostra solo i primi 5" : `Mostra tutti e ${fornitori.length}`}
                      <ChevronRight className={`h-3.5 w-3.5 transition-transform ${fornitoriEspanso ? "rotate-90" : ""}`} />
                    </button>
                  )}
                </>
              )}
            </DashCard>
          </div>
      </div>

      {/* Scheda ordine: righe + totale, resta in dashboard (non naviga a /ordini) */}
      <Drawer open={!!selectedOrderId} onOpenChange={(open) => { if (!open) setSelectedOrderId(null); }}>
        <DrawerContent className="max-h-[86vh] rounded-t-xl bg-scatto-surface">
          {selectedOrder && (
            <>
              <div
                className="flex items-center gap-2 px-4 py-3 text-sm font-bold text-white"
                style={{ backgroundColor: aziendaColorValue(selectedOrder.azienda_id, aziendaColorMap) }}
              >
                <span className="truncate">{selectedOrder.aziende?.nome || "N/D"}</span>
                <span className="ml-auto flex-shrink-0 rounded-full bg-white/25 px-2 py-0.5 text-xs font-semibold">
                  {selectedOrder.status === "in_attesa" && selectedOrder.verificato_conferma ? "Verificato" : statusLabels[selectedOrder.status]}
                </span>
              </div>
              <div className="flex-1 overflow-y-auto px-4 pt-4">
                <div className="mb-4 flex items-center gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-base font-bold tracking-tight text-scatto-ink">
                      {selectedOrder.clienti?.nome || "N/D"}
                    </p>
                    <p className="text-xs text-scatto-muted">
                      {selectedOrder.codice} · {relativeTime(selectedOrder.created_at)}
                    </p>
                  </div>
                  <div className="ml-auto flex-shrink-0 text-right">
                    <p className="text-base font-bold tabular-nums text-scatto-ink">
                      {formatCurrencyPrecise(selectedOrderTotale)}
                    </p>
                    <p className="text-xs text-scatto-muted">
                      {selectedOrderRighe?.length ?? 0} {(selectedOrderRighe?.length ?? 0) === 1 ? "riga" : "righe"}
                    </p>
                  </div>
                </div>

                <p className="mb-0.5 mt-4 text-xs font-semibold uppercase tracking-wider text-scatto-muted">
                  Righe
                </p>
                {!selectedOrderRighe ? (
                  <div className="space-y-2 py-2">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <Skeleton key={i} className="h-6 w-full" />
                    ))}
                  </div>
                ) : (
                  selectedOrderRighe.map((r) => {
                    const qty = r.quantita_cartoni > 0 ? `${r.quantita_cartoni}ct` : `${r.quantita_pezzi}×`;
                    const importo = rigaSubtotale({
                      quantita_pezzi: r.quantita_pezzi,
                      quantita_cartoni: r.quantita_cartoni,
                      prezzo_unitario: Number(r.prezzo_unitario),
                      sc1: Number(r.sc1) || 0,
                      sc2: Number(r.sc2) || 0,
                      sc3: Number(r.sc3) || 0,
                      pezziPerCartone: Number(r.pezzi_per_cartone) || r.prodotti?.pezzi_per_cartone || 1,
                    });
                    return (
                      <div key={r.id} className="flex items-baseline gap-2 border-b border-scatto-line py-2 text-sm last:border-0">
                        <span className="w-10 flex-shrink-0 text-right font-semibold tabular-nums text-scatto-muted">{qty}</span>
                        <span className="flex-1 truncate font-medium text-scatto-ink">{r.prodotti?.nome || "Prodotto"}</span>
                        <span className="flex-shrink-0 font-bold tabular-nums text-scatto-ink">{formatCurrencyPrecise(importo)}</span>
                      </div>
                    );
                  })
                )}

                <div className="mt-2 flex items-baseline border-t-2 border-scatto-ink pt-3 font-bold text-scatto-ink">
                  <span className="text-sm">Totale imponibile</span>
                  <span className="ml-auto text-base tabular-nums">{formatCurrencyPrecise(selectedOrderTotale)}</span>
                </div>
              </div>

              <div className="flex gap-2 px-4 py-4 safe-bottom">
                <DrawerClose asChild>
                  <button
                    type="button"
                    className="flex-1 rounded-lg border border-scatto-line px-4 py-3 text-sm font-semibold text-scatto-ink touch-target"
                  >
                    Chiudi
                  </button>
                </DrawerClose>
                <button
                  type="button"
                  onClick={() => selectedOrder && handleApriProforma(selectedOrder)}
                  className="flex-1 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground touch-target"
                >
                  Apri proforma
                </button>
              </div>
            </>
          )}
        </DrawerContent>
      </Drawer>

      {isProformaOpen && (
        <Suspense fallback={null}>
          <ProformaDialog open={isProformaOpen} onOpenChange={setIsProformaOpen} data={proformaData} />
        </Suspense>
      )}
    </MainLayout>
  );
};

export default Index;
