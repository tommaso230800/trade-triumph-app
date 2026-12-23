import { lazy, Suspense, useMemo } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { it } from "date-fns/locale";
import { ChevronRight, RefreshCw } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useKPIYoY } from "@/hooks/useKPIYoY";
import { useProdotti } from "@/hooks/useProdotti";
import { useClienti } from "@/hooks/useClienti";
import { segmentoCliente } from "@/lib/cruscottoAziende";
import { parseLocalDate, type DashboardPeriod } from "@/lib/periodRange";
import { aziendaColorValue, useAziendaColorMap } from "@/lib/aziendaColor";
import { formatCurrency, formatNumberIT } from "@/components/ordini/ordiniShared";
import { VariazioneAnnua } from "@/components/clienti/SituazioneCliente";
import type { useAnalisiAzienda } from "@/hooks/useAnalisiAzienda";

const DashRevenueChart = lazy(() => import("@/components/dashboard/DashRevenueChart").then((m) => ({ default: m.DashRevenueChart })));

const PERIODI: Record<DashboardPeriod, string> = { mese: "Mese", trimestre: "90 giorni", anno: "Anno a oggi" };
const nd = <span className="text-muted-foreground">N/D</span>;

type Analisi = ReturnType<typeof useAnalisiAzienda>;

function Kpi({ etichetta, valore, nota }: { etichetta: string; valore: React.ReactNode; nota?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg bg-muted/40 p-3">
      <p className="truncate text-xs text-muted-foreground">{etichetta}</p>
      <p className="mt-1 font-display text-lg font-bold tabular-nums">{valore}</p>
      {nota && <p className="mt-0.5 text-xs text-muted-foreground">{nota}</p>}
    </div>
  );
}

/** Classifica a barre orizzontali (prodotti o clienti) col colore dell'azienda. */
function Classifica({ titolo, voci, colore, vuoto }: { titolo: string; voci: { id: string; nome: string; curr: number; prev: number; to?: string }[]; colore: string; vuoto: string }) {
  const max = Math.max(1, ...voci.map((v) => v.curr));
  return (
    <section className="rounded-xl border bg-card p-4 shadow-card sm:p-6">
      <h3 className="mb-4 text-base font-semibold">{titolo}</h3>
      {voci.length === 0 ? (
        <p className="text-sm text-muted-foreground">{vuoto}</p>
      ) : (
        <ol className="space-y-3">
          {voci.map((v, i) => {
            const riga = (
              <>
                <div className="flex items-baseline gap-2 text-sm">
                  <span className="w-5 shrink-0 text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">{v.nome}</span>
                  <VariazioneAnnua valore={v.prev > 0 ? ((v.curr - v.prev) / v.prev) * 100 : null} />
                  <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(v.curr)}</span>
                </div>
                <div className="ml-7 mt-1 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <div className="h-full rounded-full" style={{ width: `${Math.max(2, (v.curr / max) * 100)}%`, backgroundColor: colore }} />
                </div>
              </>
            );
            return <li key={v.id}>{v.to ? <Link to={v.to} className="block rounded-lg py-1 transition-colors hover:bg-muted/40">{riga}</Link> : <div className="py-1">{riga}</div>}</li>;
          })}
        </ol>
      )}
    </section>
  );
}

export function PanoramicaAzienda({ aziendaId, analisi, periodo, setPeriodo, apriClienti }: { aziendaId: string; analisi: Analisi; periodo: DashboardPeriod; setPeriodo: (p: DashboardPeriod) => void; apriClienti: () => void }) {
  const mappa = useAziendaColorMap();
  const colore = aziendaColorValue(aziendaId, mappa);
  // Il grafico mensile mostra sempre l'anno (1 gen → oggi) contro l'anno prima, qualunque sia il periodo sopra.
  const filtriAnno = useMemo(() => { const o = new Date(); return { clienteIds: [], aziendaIds: [aziendaId], brandIds: [], startDate: new Date(o.getFullYear(), 0, 1), endDate: new Date(o.getFullYear(), o.getMonth(), o.getDate()) }; }, [aziendaId]);
  const anno = useKPIYoY(filtriAnno);
  const { data: prodotti } = useProdotti(aziendaId);
  const { data: clienti } = useClienti();
  const annoPrec = analisi.start.getFullYear() - 1;

  const nomiProdotti = useMemo(() => new Map((prodotti ?? []).map((p) => [p.id, p.nome])), [prodotti]);
  const nomiClienti = useMemo(() => new Map((clienti ?? []).map((c) => [c.id, c.nome])), [clienti]);

  const conteggi = useMemo(() => {
    const c = { attivi: 0, nuovi: 0, fermi: 0 };
    for (const d of analisi.yoy?.clientiYoY.values() ?? []) {
      if (d.curr > 0.005) c.attivi += 1;
      const s = segmentoCliente(d.curr, d.prev);
      if (s === "nuovo") c.nuovi += 1;
      if (s === "fermo") c.fermi += 1;
    }
    return c;
  }, [analisi.yoy]);

  const topProdotti = [...(analisi.yoy?.prodottiYoY.values() ?? [])].filter((p) => p.curr > 0).sort((a, b) => b.curr - a.curr).slice(0, 8).map((p) => ({ ...p, nome: nomiProdotti.get(p.id) ?? "Prodotto non più in catalogo" }));
  const topClienti = [...(analisi.yoy?.clientiYoY.values() ?? [])].filter((p) => p.curr > 0).sort((a, b) => b.curr - a.curr).slice(0, 8).map((p) => ({ ...p, nome: nomiClienti.get(p.id) ?? "Cliente N/D", to: `/clienti/${p.id}` }));

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-xl border bg-card p-4 shadow-card sm:p-6" aria-label="Panoramica">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Fatturato · {PERIODI[periodo].toLowerCase()} ({format(analisi.start, "d MMM", { locale: it })} – {format(analisi.end, "d MMM yyyy", { locale: it })})</p>
            {analisi.errore ? (
              <p className="mt-2 text-sm text-destructive">Dati non disponibili. <button type="button" onClick={analisi.riprova} className="inline-flex min-h-11 items-center gap-1 font-semibold underline"><RefreshCw className="h-4 w-4" />Riprova</button></p>
            ) : analisi.fatturato == null ? (
              <Skeleton className="mt-2 h-10 w-48" />
            ) : (
              <>
                <p className="mt-1 font-display text-4xl font-bold tracking-tight tabular-nums">{formatCurrency(analisi.fatturato)}</p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <VariazioneAnnua valore={analisi.variazione} className="text-sm" />
                  {analisi.variazione == null && <span>Variazione N/D</span>}
                  <span className="tabular-nums">stessi giorni del {annoPrec}: {analisi.precedente == null ? "N/D" : formatCurrency(analisi.precedente)}</span>
                  {analisi.precedente != null && analisi.fatturato != null && <span className="tabular-nums">· differenza {analisi.fatturato - analisi.precedente >= 0 ? "+" : "−"}{formatCurrency(Math.abs(analisi.fatturato - analisi.precedente))}</span>}
                </p>
              </>
            )}
          </div>
          <div role="group" aria-label="Periodo" className="flex gap-1 rounded-lg bg-muted p-1">
            {(Object.keys(PERIODI) as DashboardPeriod[]).map((p) => (
              <button key={p} type="button" aria-pressed={periodo === p} onClick={() => setPeriodo(p)} className={`min-h-11 flex-1 whitespace-nowrap rounded-md px-3 text-sm font-medium transition-colors ${periodo === p ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"}`}>{PERIODI[p]}</button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <Kpi etichetta="Clienti attivi" valore={analisi.yoy ? formatNumberIT(conteggi.attivi) : nd} />
          <Kpi etichetta="Nuovi" valore={analisi.yoy ? formatNumberIT(conteggi.nuovi) : nd} nota={`assenti nel ${annoPrec}`} />
          <Kpi etichetta="Fermi" valore={analisi.yoy ? <button type="button" onClick={apriClienti} className="underline-offset-2 hover:underline">{formatNumberIT(conteggi.fermi)}</button> : nd} nota={`acquistavano nel ${annoPrec}`} />
          <Kpi etichetta="Ordini" valore={analisi.ordini == null ? nd : formatNumberIT(analisi.ordini)} />
          <Kpi etichetta="Valore medio ordine" valore={analisi.valoreMedio == null ? nd : formatCurrency(analisi.valoreMedio)} />
          <Kpi etichetta="Provvigioni" valore={analisi.provvigioni === undefined ? nd : analisi.provvigioni === null ? nd : formatCurrency(analisi.provvigioni)} nota="maturate, incluse previste" />
        </div>
        <p className="text-xs text-muted-foreground">«Fermi» non significa persi: chi compra a stagione si legge nella scheda Clienti, con il ritardo calcolato sulla sua frequenza abituale.</p>
      </section>

      <section className="rounded-xl border bg-card p-4 shadow-card sm:p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-semibold">Andamento mensile {anno.data?.yearCurr ?? ""}</h3>
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-2"><i className="inline-block h-[3px] w-4 rounded-full bg-scatto-accent" />{anno.data?.yearCurr}</span>
            <span className="flex items-center gap-2"><i className="inline-block h-[3px] w-4 rounded-full bg-scatto-muted/60" />{anno.data?.yearPrev}</span>
            <span>€ · data ordine</span>
          </div>
        </div>
        {anno.data ? (
          <Suspense fallback={<Skeleton className="h-56 w-full rounded-lg" />}>
            <DashRevenueChart data={anno.data.monthlyComparison} currentMonthIndex={new Date().getMonth()} yearCurr={anno.data.yearCurr} yearPrev={anno.data.yearPrev} />
          </Suspense>
        ) : <Skeleton className="h-56 w-full rounded-lg" />}
        <Link to={`/analytics/azienda/${aziendaId}`} className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary">Analisi completa <ChevronRight className="h-4 w-4" /></Link>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Classifica titolo="Prodotti più venduti" voci={topProdotti} colore={colore} vuoto="Nessun prodotto venduto nel periodo." />
        <Classifica titolo="Clienti principali" voci={topClienti} colore={colore} vuoto="Nessun cliente con fatturato nel periodo." />
      </div>

      <section className="rounded-xl border bg-card p-4 shadow-card sm:p-6">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-base font-semibold">Ultimi ordini</h3>
          <Link to={`/ordini?azienda=${aziendaId}`} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary">Tutti <ChevronRight className="h-4 w-4" /></Link>
        </div>
        {analisi.ultimiOrdini.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nessun ordine nel periodo.</p>
        ) : (
          <ul className="divide-y">
            {analisi.ultimiOrdini.map((o) => (
              <li key={o.id}>
                <Link to={`/ordini?ordine=${o.id}&storico=1`} className="flex min-h-12 items-center gap-3 py-2 text-sm transition-colors hover:bg-muted/40">
                  <span className="min-w-0 flex-1 truncate font-medium">{(o.cliente_id && nomiClienti.get(o.cliente_id)) || "Cliente N/D"}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{(() => { const d = parseLocalDate(o.data_ordine) ?? (o.created_at ? new Date(o.created_at) : null); return d ? format(d, "d MMM", { locale: it }) : "N/D"; })()}</span>
                  <span className="w-24 shrink-0 text-right font-semibold tabular-nums">{formatCurrency(Number(o.totale) || 0)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
