import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useKPIYoY } from "@/hooks/useKPIYoY";
import { useFiscalCommissions } from "@/hooks/useFiscalCommissions";
import { useReorderTracking } from "@/hooks/useReorderTracking";
import { caricaOrdiniContabili } from "@/lib/ordiniContabili";
import { provvigioniPerAzienda, variazionePct } from "@/lib/cruscottoAziende";
import { periodEnd, periodStart, toLocalISODate, type DashboardPeriod } from "@/lib/periodRange";

type OrdineAz = { id: string; cliente_id: string | null; totale: number | string | null; data_ordine: string | null; created_at: string | null };

/**
 * Tutti i numeri della scheda azienda nel periodo scelto, dalle fonti uniche:
 * fatturato (ordini + statistiche) da useKPIYoY filtrato sull'azienda, ordini
 * contabili per conteggi e ultimi ordini, riordino dalla frequenza storica
 * della coppia cliente-azienda, provvigioni dalle righe della pagina Provvigioni.
 */
export function useAnalisiAzienda(aziendaId: string | undefined, periodo: DashboardPeriod) {
  const oggi = useMemo(() => new Date(), []);
  const start = useMemo(() => periodStart(periodo, oggi), [periodo, oggi]);
  const end = useMemo(() => periodEnd(oggi), [oggi]);
  const filtri = useMemo(() => ({ clienteIds: [], aziendaIds: aziendaId ? [aziendaId] : [], brandIds: [], startDate: aziendaId ? start : null, endDate: aziendaId ? end : null }), [aziendaId, start, end]);
  const yoy = useKPIYoY(filtri, { mantieniPrecedenti: true });
  const provv = useFiscalCommissions();
  const riordino = useReorderTracking();

  const ordini = useQuery({
    queryKey: ["analisi_azienda_ordini", aziendaId, toLocalISODate(start), toLocalISODate(end)],
    enabled: !!aziendaId,
    staleTime: 60_000,
    queryFn: () => caricaOrdiniContabili<OrdineAz>({ select: "id, cliente_id, totale, data_ordine, created_at", aziendaIds: [aziendaId!], dal: start, al: end }),
  });

  const ordiniPerCliente = useMemo(() => {
    const m = new Map<string, number>();
    for (const o of ordini.data ?? []) if (o.cliente_id) m.set(o.cliente_id, (m.get(o.cliente_id) ?? 0) + 1);
    return m;
  }, [ordini.data]);

  const riordinoPerCliente = useMemo(() => new Map((riordino.data ?? []).filter((p) => p.azienda_id === aziendaId).map((p) => [p.cliente_id, p])), [riordino.data, aziendaId]);

  const provvigioni = useMemo(() => {
    if (!provv.data || !aziendaId) return undefined;
    const m = provvigioniPerAzienda(provv.data, toLocalISODate(start), toLocalISODate(end));
    return m.has(aziendaId) ? m.get(aziendaId)! : 0;
  }, [provv.data, aziendaId, start, end]);

  const fatturato = yoy.data?.curr.fatturato ?? null;
  const precedente = yoy.data?.prev.fatturato ?? null;
  const nOrdini = yoy.data ? yoy.data.curr.ordiniCount : null;
  return {
    start,
    end,
    yoy: yoy.data,
    fatturato,
    precedente,
    variazione: variazionePct(fatturato, precedente),
    ordini: nOrdini,
    // Valore medio sugli ordini veri: le statistiche portano fatturato ma non ordini.
    valoreMedio: ordini.data && ordini.data.length > 0 ? ordini.data.reduce((t, o) => t + (Number(o.totale) || 0), 0) / ordini.data.length : null,
    ultimiOrdini: [...(ordini.data ?? [])].sort((a, b) => (b.data_ordine ?? b.created_at ?? "").localeCompare(a.data_ordine ?? a.created_at ?? "")).slice(0, 5),
    ordiniPerCliente,
    riordinoPerCliente,
    provvigioni,
    caricamento: yoy.isLoading || ordini.isLoading,
    errore: yoy.isError || ordini.isError,
    riprova: () => { void yoy.refetch(); void ordini.refetch(); },
  };
}
