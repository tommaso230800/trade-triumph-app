import { MesiFatturato } from "@/components/kpi/MesiFatturato";
import { useState, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { MainLayout } from "@/components/layout/MainLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { useAdvancedKPIStats, AdvancedKPIFilters } from "@/hooks/useAdvancedKPIStats";
import { useKPIYoY } from "@/hooks/useKPIYoY";
import { YoYDimensionPanel } from "@/components/dashboard/YoYDimensionPanel";
import { RevenueTrendChart } from "@/components/dashboard/RevenueTrendChart";
import { SectionCard } from "@/components/dashboard/SectionCard";
import { StatCard } from "@/components/dashboard/StatCard";
import { SectionKicker } from "@/components/dashboard/SectionKicker";
import { InsightsPanel, type Insight } from "@/components/kpi/InsightsPanel";
import { SalesOverviewPanel } from "@/components/kpi/SalesOverviewPanel";
import { QuickStatTiles } from "@/components/kpi/QuickStatTiles";
import { PeriodFilter } from "@/components/filters/PeriodFilter";
import { usePeriodoFiltro, usePrimoAnnoOrdini } from "@/hooks/usePeriodoFiltro";
import { isDefaultPeriodo, periodoLabel, periodoRange } from "@/lib/periodFilter";

import { MonthlyGoalCard } from "@/components/kpi/MonthlyGoalCard";
import { ClientMovementBadges } from "@/components/kpi/ClientMovementBadges";
import { TopClientsGrowthDecline } from "@/components/kpi/TopClientsGrowthDecline";
import { TopClientsRevenueBars } from "@/components/kpi/TopClientsRevenueBars";
import { ReorderHeatmap } from "@/components/kpi/ReorderHeatmap";
import { RipartizioniHighlights } from "@/components/kpi/RipartizioniHighlights";
import { BrandRevenueBars } from "@/components/kpi/BrandRevenueBars";
import { OrdersStatusDonut } from "@/components/kpi/OrdersStatusDonut";
import { MonthlyComparisonCards } from "@/components/kpi/MonthlyComparisonCards";
import { ClientRevenueCards } from "@/components/kpi/ClientRevenueCards";
import { KpiEntityCards } from "@/components/kpi/KpiEntityCards";
import { useColoriMandanti } from "@/lib/aziendaColor";
import { formatCompact, formatCurrency, formatNumberIT, mesiLabel } from "@/components/kpi/kpiShared";
import { MultiSelect } from "@/components/ui/multi-select";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";
import { it } from "date-fns/locale";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  TrendingUp,
  Search,
  Loader2,
  CalendarIcon,
  Tag,
  RotateCcw,
  Download,
  FileSpreadsheet,
  FileText,
  ShoppingCart,
  Users,
  Percent,
} from "lucide-react";
import { toast } from "sonner";
import { exportKPIToCSV } from "@/lib/exportKPI";
import { EsportaPdfAnalytics } from "@/components/report/EsportaPdfAnalytics";
import type { DatiAnalyticsPdf } from "@/lib/reportAnalytics/genera";
import { formatNumber } from "@/lib/format";
import { PageSkeleton, ListSkeleton } from "@/components/ui/page-skeleton";

interface AnalyticsProps {
  /** Se valorizzato, la pagina mostra SOLO i dati di questa azienda. */
  lockedAziendaId?: string;
  /** Titolo/descrizione della testata (sottopagina azienda). */
  title?: string;
  description?: string;
}

const Analytics = ({ lockedAziendaId, title, description }: AnalyticsProps = {}) => {
  // Periodo: selettore unico anno/mese, condiviso con la pagina Ordini
  // (stessa sorgente, stessa persistenza) cosi' i totali coincidono.
  const { periodo, setPeriodo, resetPeriodo } = usePeriodoFiltro();
  const { data: primoAnno } = usePrimoAnnoOrdini();
  // Dalla scheda cliente si arriva con ?cliente=<id>: la pagina parte già filtrata.
  const [searchParams, setSearchParams] = useSearchParams();
  // La scheda aperta sta nell'indirizzo: tornando da un dettaglio si riapre la stessa.
  const SCHEDE = ["clienti", "aziende", "brands", "prodotti"];
  const scheda = SCHEDE.includes(searchParams.get("scheda") ?? "") ? searchParams.get("scheda")! : "clienti";
  const apriScheda = (v: string) => setSearchParams((prima) => { const n = new URLSearchParams(prima); if (v === "clienti") n.delete("scheda"); else n.set("scheda", v); return n; }, { replace: true });
  const [selectedClienti, setSelectedClienti] = useState<string[]>(() => {
    const c = searchParams.get("cliente");
    return c ? [c] : [];
  });
  const [selectedAziende, setSelectedAziende] = useState<string[]>([]);
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [clientSearch, setClientSearch] = useState("");
  const [prodottoSearch, setProdottoSearch] = useState("");

  // Intervallo date derivato dal periodo (anno intero o mese solare).
  const dateRange = useMemo(() => periodoRange(periodo), [periodo]);

  // Sottopagina azienda: il filtro fornitore è bloccato e non modificabile.
  const aziendaIds = lockedAziendaId ? [lockedAziendaId] : selectedAziende;

  const filters: AdvancedKPIFilters = {
    clienteIds: selectedClienti,
    aziendaIds,
    brandIds: selectedBrands,
    startDate: dateRange.start,
    endDate: dateRange.end,
  };

  const { data: stats, isLoading, isError, refetch } = useAdvancedKPIStats(filters);
  // Senza costi di acquisto (utile = fatturato) il margine non è calcolabile: N/D, non 100%.
  const costiMancanti = !!stats && stats.fatturatoTotale > 0 && Math.abs((stats.utileLordo ?? 0) - stats.fatturatoTotale) < 0.005;
  // Confronto con l'anno prima sugli STESSI giorni: se il periodo scelto
  // comprende oggi (anno o mese in corso) si confronta fino a oggi. Prima "Anno
  // 2026" veniva confrontato con tutto il 2025 (a marzo: 3 mesi contro 12),
  // pur dichiarando "stesso periodo". Stessa regola di Dashboard e scheda cliente.
  const oggi = new Date();
  const oggiInizio = new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate());
  const confrontoFinoAOggi = dateRange.start <= oggiInizio && dateRange.end > oggiInizio;
  const yoyFilters: AdvancedKPIFilters = confrontoFinoAOggi ? { ...filters, endDate: oggiInizio } : filters;
  const { data: yoy, isError: erroreYoY, refetch: riprovaYoY } = useKPIYoY(yoyFilters);
  const fmtGiorno = (d: Date) => format(d, "d MMM", { locale: it });
  const confrontoLabel = (() => {
    const s = new Date(dateRange.start); s.setFullYear(s.getFullYear() - 1);
    const e = new Date(confrontoFinoAOggi ? oggiInizio : dateRange.end); e.setFullYear(e.getFullYear() - 1);
    return `vs ${fmtGiorno(s)}–${fmtGiorno(e)} ${e.getFullYear()}`;
  })();

  const aziendeNames = useMemo(() => {
    const m = new Map<string, string>();
    (stats?.allAziende || []).forEach((a: any) => m.set(a.id, a.nome));
    return m;
  }, [stats?.allAziende]);
  const aziendaColorMap = useColoriMandanti(stats?.allAziende);
  const clientiNames = useMemo(() => {
    const m = new Map<string, string>();
    (stats?.allClienti || []).forEach((c: any) => m.set(c.id, c.nome));
    return m;
  }, [stats?.allClienti]);
  const prodottiNames = useMemo(() => {
    const m = new Map<string, string>();
    (stats?.prodottiKPI || []).forEach((p) => m.set(p.id, p.nome));
    return m;
  }, [stats?.prodottiKPI]);
  const brandsNames = useMemo(() => {
    const m = new Map<string, string>();
    (stats?.allBrands || []).forEach((b: any) => m.set(b.id, b.name));
    return m;
  }, [stats?.allBrands]);

  // PDF: stessa grafica del report Statistiche, costruito SOLO con i numeri già
  // calcolati qui sopra (stessi filtri, stesso confronto), così coincide con la pagina.
  const [pdfAperto, setPdfAperto] = useState(false);
  const aziendaPdf = useMemo(() => {
    const id = lockedAziendaId ?? (selectedAziende.length === 1 ? selectedAziende[0] : null);
    type Az = { id: string; nome: string; logo_url?: string | null };
    const a = id ? ((stats?.allAziende || []) as Az[]).find((x) => x.id === id) : null;
    return a ? { id: a.id, nome: a.nome, logo_url: a.logo_url ?? null } : null;
  }, [lockedAziendaId, selectedAziende, stats?.allAziende]);
  const preparaPdf = (): Omit<DatiAnalyticsPdf, "azienda"> => {
    if (!stats) throw new Error("Dati di Analytics non ancora caricati");
    const iso = (d: Date) => format(d, "yyyy-MM-dd");
    const unAnnoPrima = (d: Date) => { const x = new Date(d); x.setFullYear(x.getFullYear() - 1); return x; };
    // Stessa regola della pagina: senza fatturato l'anno prima il confronto non è disponibile.
    const conConfronto = !!yoy && yoy.prev.fatturato > 0;
    const prevMappa = (m: Map<string, { prev: number }> | undefined) => new Map(Array.from(m?.entries() || []).map(([id, d]) => [id, d.prev]));
    const MESI = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];
    const nomiAziende = aziendaIds.length > 1 ? aziendaIds.map((id) => aziendeNames.get(id) ?? id) : [];
    // Un solo cliente e nessuna azienda scelta: il PDF parla di quel cliente.
    const clienteTitolo = !aziendaPdf && aziendaIds.length === 0 && selectedClienti.length === 1 ? clientiNames.get(selectedClienti[0]) ?? null : null;
    const filtriTesto = [
      nomiAziende.length ? `Aziende: ${nomiAziende.join(", ")}` : null,
      selectedClienti.length && !clienteTitolo ? `Clienti: ${selectedClienti.map((id) => clientiNames.get(id) ?? id).join(", ")}` : null,
      selectedBrands.length ? `Marchi: ${selectedBrands.map((id) => brandsNames.get(id) ?? id).join(", ")}` : null,
    ].filter((x): x is string => !!x);
    return {
      perimetro: aziendaPdf?.nome ?? clienteTitolo ?? (nomiAziende.length ? `${nomiAziende.length} aziende` : "Tutte le aziende"),
      periodo: { from: iso(dateRange.start), to: iso(dateRange.end) },
      periodoLabel: getPeriodoLabel(),
      confronto: conConfronto ? { from: iso(unAnnoPrima(dateRange.start)), to: iso(unAnnoPrima(confrontoFinoAOggi ? oggiInizio : dateRange.end)) } : null,
      filtriTesto,
      totali: {
        fatturato: stats.fatturatoTotale, ordini: stats.ordiniTotali, cartoni: stats.cartoniTotali, pezzi: stats.pezziTotali, ordineMedio: stats.scontrinoMedio,
        scontoMedio: stats.scontoMedio, scontoCascataMedio: stats.scontoCascataMedio, scontoMerceMedio: stats.scontoMerceMedio,
        costoAcquisto: stats.costoAcquistoTotale, utileLordo: stats.utileLordo, marginePct: stats.marginePercentuale, costiMancanti,
      },
      totaliPrev: conConfronto ? { fatturato: yoy!.prev.fatturato, ordini: yoy!.prev.ordiniCount } : null,
      senzaCliente: stats.senzaCliente,
      senzaAzienda: stats.senzaAzienda,
      clienti: stats.clientiKPI.map((c) => ({ id: c.id, nome: c.nome, citta: c.citta, fatturato: c.fatturato, ordini: c.ordini_count, cartoni: c.cartoni_totali, pezzi: c.pezzi_totali })),
      aziende: stats.aziendeKPI.filter((a) => Math.abs(a.fatturato_totale) > 0.005 || a.ordini_count > 0).map((a) => ({ id: a.id, nome: a.nome, fatturato: a.fatturato_totale, ordini: a.ordini_count, cartoni: a.cartoni_venduti, prodotti: a.prodotti_venduti })),
      marchi: stats.brandsKPI.filter((b) => b.fatturato_totale > 0.005).map((b) => ({ id: b.id, nome: b.name, azienda: b.azienda_nome, fatturato: b.fatturato_totale, ordini: b.ordini_count, pezzi: b.quantita_venduta })),
      prodotti: stats.prodottiKPI.map((x) => ({ id: x.id, nome: x.nome, azienda: x.azienda_nome, marchio: x.brand_nome, fatturato: x.fatturato_totale, pezzi: x.quantita_venduta, cartoni: x.cartoni_venduti, ordini: x.ordini_count })),
      mesiPeriodo: stats.ordiniPerMese.map((m, i) => ({ mese: MESI[i] ?? m.mese, fatturato: m.fatturato, ordini: m.ordini })),
      annoSuAnno: yoy ? { annoCurr: yoy.yearCurr, annoPrev: yoy.yearPrev, mesi: yoy.monthlyComparison.map((m) => ({ mese: m.mese, curr: m.curr, prev: m.prev, ordiniCurr: m.ordiniCurr, ordiniPrev: m.ordiniPrev })) } : null,
      prev: conConfronto ? { clienti: prevMappa(yoy!.clientiYoY), aziende: prevMappa(yoy!.aziendeYoY), marchi: prevMappa(yoy!.brandsYoY), prodotti: prevMappa(yoy!.prodottiYoY) } : null,
      nomiClienti: new Map(((stats.allClienti || []) as { id: string; nome: string | null; citta?: string | null }[]).map((c) => [c.id, { nome: c.nome ?? "Cliente", citta: c.citta ?? null }])),
    };
  };

  /** Excel con gli stessi dati del PDF: un foglio per argomento, celle numeriche. */
  const esportaExcel = async () => {
    try {
      const [{ creaExcel }, { fogliAnalytics }, { consegnaFile }, { nomeFileAnalytics }] = await Promise.all([
        import("@/lib/excel"), import("@/lib/excelReport"), import("@/lib/reportStatistiche/consegna"), import("@/lib/reportAnalytics/genera"),
      ]);
      const dati = preparaPdf();
      const { blob } = await creaExcel(fogliAnalytics(dati));
      await consegnaFile(blob, nomeFileAnalytics(dati.perimetro, dati.periodo, dati.confronto).replace(/\.pdf$/i, ".xlsx"));
    } catch {
      toast.error("Non sono riuscito a creare il file Excel. Riprova.");
    }
  };

  // Movimento clienti vs anno precedente: stessa soglia ±5% già usata in
  // ClientGrowthWidget, per restare coerenti col resto dell'app.
  const clientiClassificati = useMemo(() => {
    // Storico per cliente calcolato sugli stessi filtri e sullo stesso periodo
    // dell'anno precedente (mai il totale annuo generale del cliente).
    const conConfronto = (stats?.clientiKPI || [])
      .map((c) => ({ c, prev: yoy?.clientiYoY?.get(c.id)?.prev ?? 0 }))
      .filter(({ prev }) => prev > 0)
      .map(({ c, prev }) => ({
        ...c,
        fatturato_2025: prev,
        variazionePct: ((c.fatturato - prev) / prev) * 100,
      }));
    const crescita = conConfronto.filter((c) => c.variazionePct > 5).sort((a, b) => b.variazionePct - a.variazionePct);
    const calo = conConfronto.filter((c) => c.variazionePct < -5).sort((a, b) => a.variazionePct - b.variazionePct);
    const stabili = conConfronto.filter((c) => c.variazionePct >= -5 && c.variazionePct <= 5);
    return { crescita, calo, stabili };
  }, [stats?.clientiKPI, yoy]);

  // Obiettivo mensile: media del fatturato negli ultimi 12 mesi (stessa logica
  // già usata in Provvigioni per l'obiettivo mensile) — nessun target reale
  // impostabile esiste oggi, è una stima automatica.
  const now = useMemo(() => new Date(), []);
  const currentMonthIndex = now.getMonth();
  const obiettivoMensile = useMemo(() => {
    if (!yoy) return null;
    const rolling: number[] = [];
    for (let k = 1; k <= 12; k++) {
      const raw = currentMonthIndex - k;
      const idx = ((raw % 12) + 12) % 12;
      rolling.push(raw >= 0 ? yoy.monthlyComparison[idx].curr : yoy.monthlyComparison[idx].prev);
    }
    // Calcolato sulla selezione attiva; senza storico non c'è obiettivo.
    if (!rolling.some((v) => v > 0)) return null;
    const obiettivo = rolling.reduce((a, b) => a + b, 0) / 12;
    const fatturatoMese = yoy.monthlyComparison[currentMonthIndex]?.curr ?? 0;
    return { obiettivo, fatturatoMese };
  }, [yoy, currentMonthIndex]);

  // Insight automatici: frasi derivate da numeri già calcolati (nessun dato
  // nuovo, nessuna IA) — stesso approccio già in uso in Provvigioni.
  const insights = useMemo<Insight[]>(() => {
    if (!stats) return [];
    const list: Insight[] = [];

    const mesiConDati = stats.ordiniPerMese.filter((m) => m.fatturato > 0);
    if (mesiConDati.length > 0) {
      const maxFatt = Math.max(...mesiConDati.map((m) => m.fatturato));
      const recordIdx = stats.ordiniPerMese.findIndex((m) => m.fatturato === maxFatt);
      const record = stats.ordiniPerMese[recordIdx];
      const prevMonth = recordIdx > 0 ? stats.ordiniPerMese[recordIdx - 1] : null;
      const deltaVsPrev = prevMonth && prevMonth.fatturato > 0
        ? ((record.fatturato - prevMonth.fatturato) / prevMonth.fatturato) * 100
        : null;
      list.push({
        emoji: "📈",
        bold: `${mesiLabel[recordIdx]} è il mese record`,
        text: `con ${formatCurrency(record.fatturato)}${
          deltaVsPrev !== null ? ` (${deltaVsPrev >= 0 ? "+" : ""}${formatNumber(deltaVsPrev, 1)}% su ${mesiLabel[recordIdx - 1]})` : ""
        }.`,
      });
    }

    if (clientiClassificati.calo.length > 0) {
      const peggiori = clientiClassificati.calo.slice(0, 2).map((c) => c.nome).join(" e ");
      list.push({
        emoji: "⚠️",
        bold: `${clientiClassificati.calo.length} client${clientiClassificati.calo.length === 1 ? "e" : "i"} in calo`,
        text: `${peggiori} ${clientiClassificati.calo.length === 1 ? "ha" : "hanno"} perso oltre il ${Math.abs(
          Math.round(clientiClassificati.calo[0]?.variazionePct ?? 0)
        )}%. Da ricontattare.`,
      });
    }

    const aziendaTop = stats.aziendeKPI[0];
    if (aziendaTop && stats.fatturatoTotale > 0) {
      const quota = (aziendaTop.fatturato_totale / stats.fatturatoTotale) * 100;
      list.push({
        emoji: "🏆",
        bold: `${aziendaTop.nome} è il fornitore principale`,
        text: `${formatCurrency(aziendaTop.fatturato_totale)}, il ${formatNumber(quota, 0)}% del totale.`,
      });
    }

    return list;
  }, [stats, clientiClassificati]);

  const resetFilters = () => {
    setSelectedClienti([]);
    setSelectedAziende([]);
    setSelectedBrands([]);
    resetPeriodo();
  };

  const getPeriodoLabel = () => periodoLabel(periodo);
  // Prodotto → clienti che lo comprano, con lo stesso periodo e la stessa azienda di questa pagina.
  const linkProdotto = (id: string) => {
    const q = new URLSearchParams({ prodotto: id, anno: String(periodo.year) });
    if (periodo.kind === "month") q.set("mese", String(periodo.month));
    if (aziendaIds.length === 1) q.set("azienda", aziendaIds[0]);
    return `/statistiche?${q.toString()}`;
  };

  const hasActiveFilters =
    selectedClienti.length > 0 ||
    selectedAziende.length > 0 ||
    selectedBrands.length > 0 ||
    !isDefaultPeriodo(periodo);

  // Build options for multi-select
  const clientiOptions = useMemo(() => 
    (stats?.allClienti || []).map(c => ({ value: c.id, label: c.nome })),
    [stats?.allClienti]
  );

  const aziendeOptions = useMemo(() => 
    (stats?.allAziende || []).map(a => ({ value: a.id, label: a.nome })),
    [stats?.allAziende]
  );

  const brandsOptions = useMemo(() => 
    (stats?.allBrands || []).map(b => ({ value: b.id, label: b.name })),
    [stats?.allBrands]
  );

  // Filter tables by search
  const filteredClienti = useMemo(() => 
    (stats?.clientiKPI || []).filter((c) =>
      c.nome.toLowerCase().includes(clientSearch.toLowerCase()) ||
      c.azienda?.toLowerCase().includes(clientSearch.toLowerCase())
    ),
    [stats?.clientiKPI, clientSearch]
  );

  const filteredProdotti = useMemo(() =>
    (stats?.prodottiKPI || []).filter((p) =>
      p.nome.toLowerCase().includes(prodottoSearch.toLowerCase()) ||
      p.azienda_nome.toLowerCase().includes(prodottoSearch.toLowerCase()) ||
      p.brand_nome?.toLowerCase().includes(prodottoSearch.toLowerCase())
    ),
    [stats?.prodottiKPI, prodottoSearch]
  );

  const maxFatturato = Math.max(...(stats?.clientiKPI?.map((c) => c.fatturato) || [1]));
  const maxProdottoFatturato = Math.max(...(stats?.prodottiKPI?.map((p) => p.fatturato_totale) || [1]));
  const maxAziendaFatturato = Math.max(...(stats?.aziendeKPI?.map((a) => a.fatturato_totale) || [1]));
  const maxBrandFatturato = Math.max(...(stats?.brandsKPI?.map((b) => b.fatturato_totale) || [1]));

  if (isLoading) {
    return (
      <MainLayout>
        <PageSkeleton kpis={4} rows={6} />
      </MainLayout>
    );
  }

  if (isError || erroreYoY) return (
    <MainLayout>
      <section role="alert" className="space-y-3 rounded-xl bg-card p-5 shadow-card">
        <h1 className="text-xl font-semibold">KPI non disponibili</h1>
        <p>Non è stato possibile aggiornare {isError ? "le statistiche" : "il confronto annuale"}.</p>
        <Button className="min-h-11" onClick={() => { if (isError) void refetch(); if (erroreYoY) void riprovaYoY(); }}>Riprova</Button>
      </section>
    </MainLayout>
  );
  const ultimo = periodo.year < now.getFullYear() ? 11 : periodo.year > now.getFullYear() ? -1 : currentMonthIndex;
  // YoY unico per tutta la pagina: stessi filtri, periodo equivalente a/p.
  const yoyPrevFatturato = yoy?.prev.fatturato ?? 0;
  const hasYoyData = yoyPrevFatturato > 0;
  const yoyValue = hasYoyData ? (((stats?.fatturatoTotale || 0) - yoyPrevFatturato) / yoyPrevFatturato) * 100 : 0;
  const yoyByCliente = new Map<string, number>(
    Array.from(yoy?.clientiYoY?.entries() || []).map(([id, d]) => [id, d.prev])
  );

  return (
    <MainLayout>
      <div className="-m-4 -mt-6 min-h-[100dvh] bg-scatto-bg p-4 pt-6 lg:-m-8 lg:p-8 panel:m-0 panel:min-h-0 panel:p-0">
        <div className="space-y-6">
          <PageHeader
            title={title || "Analytics"}
            description={description || "Performance per cliente, azienda, marchio e periodo"}
            actions={
              <>
                {hasActiveFilters && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={resetFilters}
                    className="gap-2 border-scatto-line bg-scatto-surface text-scatto-ink hover:bg-scatto-bg"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Reset Filtri
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2 border-scatto-line bg-scatto-surface text-scatto-ink hover:bg-scatto-bg"
                  disabled={!stats}
                  onClick={() => stats && exportKPIToCSV({ ...stats, yoy: yoyValue, yoyPrevFatturato, topGrowers: clientiClassificati.crescita.slice(0, 5), topDecliners: clientiClassificati.calo.slice(0, 5), periodoLabel: getPeriodoLabel() } as any)}
                >
                  <Download className="h-4 w-4" />
                  Esporta CSV
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2 border-scatto-line bg-scatto-surface text-scatto-ink hover:bg-scatto-bg"
                  disabled={!stats || !yoy}
                  onClick={() => void esportaExcel()}
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  Esporta Excel
                </Button>
                <Button
                  size="sm"
                  className="gap-2"
                  disabled={!stats || !yoy}
                  onClick={() => setPdfAperto(true)}
                >
                  <FileText className="h-4 w-4" />
                  Esporta PDF
                </Button>
              </>
            }
          />

          <EsportaPdfAnalytics open={pdfAperto} onOpenChange={setPdfAperto} prepara={preparaPdf} azienda={aziendaPdf} />

          {/* Filtri a pillole */}
          <div className="flex flex-wrap items-center gap-2">
            <PeriodFilter
              value={periodo}
              onChange={setPeriodo}
              minYear={primoAnno ?? new Date().getFullYear()}
              className="h-11 w-auto gap-2 rounded-lg border border-scatto-line bg-scatto-surface px-4 text-sm font-medium text-scatto-ink [&>svg]:text-scatto-muted"
            />

            <MultiSelect
              options={clientiOptions}
              values={selectedClienti}
              onValuesChange={setSelectedClienti}
              placeholder="Tutti i clienti"
              className="h-auto min-h-11 w-auto rounded-lg border-scatto-line bg-scatto-surface px-4 text-sm font-medium text-scatto-ink"
            />
            {!lockedAziendaId && (
              <MultiSelect
                options={aziendeOptions}
                values={selectedAziende}
                onValuesChange={setSelectedAziende}
                placeholder="Tutte le aziende"
                className="h-auto min-h-11 w-auto rounded-lg border-scatto-line bg-scatto-surface px-4 text-sm font-medium text-scatto-ink"
              />
            )}
            <MultiSelect
              options={brandsOptions}
              values={selectedBrands}
              onValuesChange={setSelectedBrands}
              placeholder="Tutti i marchi"
              className="h-auto min-h-11 w-auto rounded-lg border-scatto-line bg-scatto-surface px-4 text-sm font-medium text-scatto-ink"
            />


            {hasActiveFilters && (
              <button
                onClick={resetFilters}
                className="flex items-center gap-2 rounded-full px-3 py-2 text-sm font-medium text-scatto-muted hover:text-scatto-ink"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
          </div>

          {/* Contesto attivo: a quali dati si riferiscono tutti i numeri */}
          {hasActiveFilters && (
            <p className="min-w-0 break-words text-sm font-semibold text-scatto-ink">
              {[
                selectedClienti.length > 0
                  ? selectedClienti.map((id) => clientiNames.get(id) ?? id).join(", ")
                  : null,
                aziendaIds.length > 0 && !lockedAziendaId
                  ? aziendaIds.map((id) => aziendeNames.get(id) ?? id).join(", ")
                  : null,
                periodoLabel(periodo),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}

          {/* Panoramica vendite (andamento per fornitore + ripartizione) */}
          <SalesOverviewPanel
            fatturatoTotale={stats?.fatturatoTotale || 0}
            deltaPct={hasYoyData ? yoyValue : null}
            deltaLabel={hasYoyData ? confrontoLabel : "Storico non disponibile per questa selezione"}
            periodoLabel={getPeriodoLabel()}
            mensilePerAzienda={stats?.mensilePerAzienda || []}
            aziende={(stats?.aziendeKPI || []).map((a) => ({
              id: a.id,
              nome: a.nome,
              fatturato_totale: a.fatturato_totale,
            }))}
            colorMap={aziendaColorMap}
          />

          {/* Tessere sintetiche */}
          <QuickStatTiles
            stats={[
              {
                label: "Ordini",
                value: formatNumberIT(stats?.ordiniTotali || 0),
                caption: `${formatNumberIT(stats?.cartoniTotali || 0)} cartoni`,
                icon: ShoppingCart,
              },
              {
                label: "Clienti attivi",
                value: formatNumberIT(stats?.clientiKPI?.length || 0),
                caption: "con almeno un ordine nel periodo",
                icon: Users,
              },
              {
                label: "Scontrino medio",
                value: formatCurrency(stats?.scontrinoMedio || 0),
                caption: "per ordine",
                icon: TrendingUp,
              },
              {
                label: "Margine",
                value: costiMancanti ? "N/D" : `${formatNumber(stats?.marginePercentuale || 0, 1)}%`,
                caption: costiMancanti ? "costi di acquisto non inseriti" : `utile lordo ${formatCurrency(stats?.utileLordo || 0)}`,
                icon: Percent,
              },
            ]}
          />

          {/* Ripartizione fornitori: già nella Panoramica (barre con quota). Per
              marchio: barre più sotto. I due quadranti circolari ripetevano gli
              stessi numeri una terza e quarta volta e sono stati tolti. MoM
              (pochi giorni del mese in corso contro un mese intero) e Utile lordo
              (già nella tessera Margine) idem. */}
          <div className="grid grid-cols-2 gap-3">
            <StatCard
              icon={CalendarIcon}
              label={yoy ? `Stesso periodo ${yoy.yearPrev}` : "Anno precedente"}
              value={hasYoyData ? formatCurrency(yoyPrevFatturato) : "N/D"}
              caption={
                hasYoyData
                  ? `${yoyValue >= 0 ? "+" : "−"}${formatNumber(Math.abs(yoyValue), 1)}% quest'anno`
                  : "Storico non disponibile per questa selezione"
              }
              tone={!hasYoyData ? "info" : yoyValue >= 0 ? "success" : "danger"}
            />
            <StatCard
              icon={Tag}
              label="Sconto medio"
              value={`${formatNumber(stats?.scontoCascataMedio || 0, 1)}%`}
              caption={`+ ${formatNumber(stats?.scontoMedio || 0, 1)}% sconto globale`}
              tone="info"
            />
          </div>

          {/* Grafico principale + distribuzione ordini */}
          {yoy && (
            <div className="grid gap-4 lg:grid-cols-3">
              <SectionCard
                className="lg:col-span-2"
                title={`Andamento · ${yoy.yearPrev} vs ${yoy.yearCurr}`}
                action={
                  yoy.prev.fatturato > 0 && (
                    <span
                      className={`rounded-lg px-2 py-0.5 text-xs font-bold ${
                        yoy.deltaPct >= 0 ? "bg-scatto-success/10 text-scatto-success" : "bg-scatto-danger/10 text-scatto-danger"
                      }`}
                    >
                      {yoy.deltaPct >= 0 ? "↑" : "↓"} {formatNumber(Math.abs(yoy.deltaPct), 1)}%
                    </span>
                  )
                }
              >
                <RevenueTrendChart
                  data={yoy.monthlyComparison}
                  currentMonthIndex={ultimo}
                  yearCurr={yoy.yearCurr}
                  yearPrev={yoy.yearPrev}
                />
                <MesiFatturato key={JSON.stringify(periodo)} dati={yoy.monthlyComparison}
                  anno={yoy.yearCurr} precedente={yoy.yearPrev} ultimo={ultimo}
                  indice={periodo.kind === "month" ? periodo.month - 1 : Math.max(0, ultimo)} />
              </SectionCard>
              {stats?.statusDistribuzione && (
                <OrdersStatusDonut
                  verificati={stats.statusDistribuzione.verificati}
                  inAttesa={stats.statusDistribuzione.inAttesa}
                  altri={stats.statusDistribuzione.altri}
                />
              )}
            </div>
          )}

          {/* Insight automatici */}
          <InsightsPanel insights={insights} />

          {/* Obiettivo mensile (stima: media ultimi 12 mesi) */}
          {!obiettivoMensile && yoy && (
            <SectionCard title={`Obiettivo ${format(now, "MMMM", { locale: it })}`}>
              <p className="text-sm text-scatto-muted">Obiettivo non disponibile per questa selezione.</p>
            </SectionCard>
          )}
          {obiettivoMensile && (
            <MonthlyGoalCard
              meseLabel={format(now, "MMMM", { locale: it })}
              fatturatoMese={obiettivoMensile.fatturatoMese}
              obiettivo={obiettivoMensile.obiettivo}
            />
          )}

          <SectionKicker tone="success">Clienti</SectionKicker>

          <ClientMovementBadges
            crescita={clientiClassificati.crescita.length}
            stabili={clientiClassificati.stabili.length}
            calo={clientiClassificati.calo.length}
          />

          <TopClientsGrowthDecline crescita={clientiClassificati.crescita} calo={clientiClassificati.calo} />

          <TopClientsRevenueBars clienti={stats?.clientiKPI || []} />

          <ReorderHeatmap mese={periodo.kind === "month" ? periodo.month - 1 : undefined} data={stats?.reorderHeatmap || []} />

          <SectionKicker tone="violet">Ripartizioni</SectionKicker>

          <RipartizioniHighlights
            aziendaTop={stats?.aziendeKPI?.[0] || null}
            prodottoTop={stats?.prodottiKPI?.[0] || null}
            fatturatoTotale={stats?.fatturatoTotale || 0}
          />

          <BrandRevenueBars brands={stats?.brandsKPI || []} />

          <SectionKicker tone="warning">Confronto mensile dettagliato</SectionKicker>

          {yoy && (
            <MonthlyComparisonCards data={yoy.monthlyComparison} yearCurr={yoy.yearCurr} yearPrev={yoy.yearPrev} />
          )}

          {/* Detailed Tabs */}
          <Tabs value={scheda} onValueChange={apriScheda} className="space-y-4">
            <TabsList className="grid h-auto w-full max-w-lg grid-cols-2 sm:grid-cols-4 [&>button]:min-h-11 rounded-lg border border-scatto-line bg-scatto-surface p-1">
              <TabsTrigger value="clienti" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">Clienti</TabsTrigger>
              <TabsTrigger value="aziende" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">Aziende</TabsTrigger>
              <TabsTrigger value="brands" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">Marchi</TabsTrigger>
              <TabsTrigger value="prodotti" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">Prodotti</TabsTrigger>
            </TabsList>

            {/* Clienti Tab */}
            <TabsContent value="clienti" className="space-y-4">
              {yoy && (
                <YoYDimensionPanel
                  title="Clienti — Crescita, Calo e Opportunità"
                  data={yoy.clientiYoY}
                  names={clientiNames}
                  yearCurr={yoy.yearCurr}
                  yearPrev={yoy.yearPrev}
                />
              )}
              <div className="relative max-w-md">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-scatto-muted" />
                <Input
                  placeholder="Cerca cliente..."
                  className="rounded-xl border-scatto-line bg-scatto-surface pl-10 text-scatto-ink"
                  value={clientSearch}
                  onChange={(e) => setClientSearch(e.target.value)}
                />
              </div>

              <ClientRevenueCards clienti={filteredClienti} yearPrev={yoy?.yearPrev} aziendaColorMap={aziendaColorMap} prevById={yoyByCliente} />
            </TabsContent>

            {/* Aziende Tab */}
            <TabsContent value="aziende" className="space-y-4">
              {yoy && (
                <YoYDimensionPanel
                  title="Aziende — Performance YoY"
                  data={yoy.aziendeYoY}
                  names={aziendeNames}
                  yearCurr={yoy.yearCurr}
                  yearPrev={yoy.yearPrev}
                />
              )}
              <KpiEntityCards
                items={(stats?.aziendeKPI || []).map((azienda) => ({
                  id: azienda.id,
                  nome: azienda.nome,
                  fatturato: azienda.fatturato_totale,
                  facts: [
                    azienda.settore || "Settore n/d",
                    `${azienda.ordini_count} ordini`,
                    `${formatNumberIT(azienda.cartoni_venduti)} cartoni`,
                    `${formatNumberIT(azienda.prodotti_venduti)} pz`,
                  ],
                  pct: (azienda.fatturato_totale / maxAziendaFatturato) * 100,
                  ...(lockedAziendaId ? {} : { to: `/analytics/azienda/${azienda.id}?scheda=prodotti`, azione: "Apri i prodotti dell'azienda" }),
                }))}
                emptyLabel="Nessuna azienda trovata"
              />
            </TabsContent>

            {/* Brands Tab */}
            <TabsContent value="brands" className="space-y-4">
              {yoy && (
                <YoYDimensionPanel
                  title="Marchi — Performance YoY"
                  data={yoy.brandsYoY}
                  names={brandsNames}
                  yearCurr={yoy.yearCurr}
                  yearPrev={yoy.yearPrev}
                />
              )}
              <KpiEntityCards
                items={(stats?.brandsKPI || []).map((brand) => ({
                  id: brand.id,
                  nome: brand.name,
                  fatturato: brand.fatturato_totale,
                  facts: [
                    brand.azienda_nome || "Azienda n/d",
                    `${brand.ordini_count} ordini`,
                    `${formatNumberIT(brand.quantita_venduta)} pz venduti`,
                  ],
                  pct: (brand.fatturato_totale / maxBrandFatturato) * 100,
                }))}
                emptyLabel="Nessun marchio trovato"
              />
            </TabsContent>

            {/* Prodotti Tab */}
            <TabsContent value="prodotti" className="space-y-4">
              {yoy && (
                <YoYDimensionPanel
                  title="Prodotti — Da spingere, da recuperare"
                  data={yoy.prodottiYoY}
                  names={prodottiNames}
                  yearCurr={yoy.yearCurr}
                  yearPrev={yoy.yearPrev}
                />
              )}
              <div className="relative max-w-md">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-scatto-muted" />
                <Input
                  placeholder="Cerca prodotto, azienda o marchio..."
                  className="rounded-xl border-scatto-line bg-scatto-surface pl-10 text-scatto-ink"
                  value={prodottoSearch}
                  onChange={(e) => setProdottoSearch(e.target.value)}
                />
              </div>

              <KpiEntityCards
                items={filteredProdotti.map((prodotto) => ({
                  id: prodotto.id,
                  nome: prodotto.nome,
                  fatturato: prodotto.fatturato_totale,
                  facts: [
                    prodotto.azienda_nome,
                    prodotto.brand_nome || "Marchio n/d",
                    formatCurrency(prodotto.prezzo_listino),
                    `${formatNumberIT(prodotto.cartoni_venduti)} cartoni`,
                    `${formatNumberIT(prodotto.quantita_venduta)} pz`,
                    `${prodotto.ordini_count} ordini`,
                  ],
                  pct: (prodotto.fatturato_totale / maxProdottoFatturato) * 100,
                  to: linkProdotto(prodotto.id),
                  azione: "Apri clienti e ordini del prodotto",
                }))}
                emptyLabel="Nessun prodotto trovato"
              />
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </MainLayout>
  );
};

export default Analytics;
