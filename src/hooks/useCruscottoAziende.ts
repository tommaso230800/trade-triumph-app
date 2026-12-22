import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useKPIYoY } from "@/hooks/useKPIYoY";
import { useFiscalCommissions } from "@/hooks/useFiscalCommissions";
import { caricaOrdiniContabili } from "@/lib/ordiniContabili";
import { caricaVociStatistiche } from "@/lib/statisticheLoader";
import { filtraVoci } from "@/lib/statisticheEsterne";
import { metricheAziende, variazionePct, type OrdineCruscotto, type RigaAzienda } from "@/lib/cruscottoAziende";
import { periodEnd, periodStart, toLocalISODate, type DashboardPeriod } from "@/lib/periodRange";

/**
 * Indicatori per azienda nel periodo (mese, ultimi 90 giorni, anno a oggi) con
 * confronto sugli stessi giorni dell'anno prima.
 * - Fatturato: useKPIYoY, lo stesso motore di Dashboard e Analytics.
 * - Clienti attivi, ordini, ultimo ordine: stesse regole (ordini contabili + statistiche).
 * - Provvigioni: le stesse righe della pagina Provvigioni (useFiscalCommissions),
 *   competenza nel periodo; incluse quelle previste non ancora documentate.
 */
export function useCruscottoAziende(periodo: DashboardPeriod, aziende: { id: string; nome: string }[] | undefined) {
  const oggi = useMemo(() => new Date(), []);
  const start = useMemo(() => periodStart(periodo, oggi), [periodo, oggi]);
  const end = useMemo(() => periodEnd(oggi), [oggi]);
  const filtri = useMemo(() => ({ clienteIds: [], aziendaIds: [], brandIds: [], startDate: start, endDate: end }), [start, end]);
  const yoy = useKPIYoY(filtri, { mantieniPrecedenti: true });
  const provv = useFiscalCommissions();

  const metriche = useQuery({
    queryKey: ["cruscotto_aziende", toLocalISODate(start), toLocalISODate(end)],
    staleTime: 60_000,
    queryFn: async () => {
      const [ordini, voci] = await Promise.all([
        caricaOrdiniContabili<OrdineCruscotto>({ select: "id, azienda_id, cliente_id, totale, data_ordine, data_conferma, created_at", dal: start, al: end }),
        caricaVociStatistiche(),
      ]);
      return metricheAziende(ordini, filtraVoci(voci, { start, end }));
    },
  });

  const righe = useMemo<RigaAzienda[]>(() => {
    const da = toLocalISODate(start), a = toLocalISODate(end);
    const provvPerAzienda = new Map<string, number>();
    const conAliquota = new Set<string>();
    for (const c of provv.data ?? []) {
      if (c.fiscal?.duplicate_of || !c.companyId || !c.competence) continue;
      const d = c.competence.slice(0, 10);
      if (d < da || d > a) continue;
      if (c.gross != null) conAliquota.add(c.companyId);
      provvPerAzienda.set(c.companyId, (provvPerAzienda.get(c.companyId) ?? 0) + (c.gross ?? 0));
    }
    return (aziende ?? []).map((az) => {
      const dim = yoy.data?.aziendeYoY.get(az.id);
      const m = metriche.data?.get(az.id);
      const fatturato = yoy.data ? dim?.curr ?? 0 : null;
      const precedente = yoy.data ? dim?.prev ?? 0 : null;
      return {
        id: az.id,
        nome: az.nome,
        fatturato,
        precedente,
        variazione: variazionePct(fatturato, precedente),
        clientiAttivi: metriche.data ? m?.clientiAttivi ?? 0 : null,
        ordini: metriche.data ? m?.ordini ?? 0 : null,
        ultimoOrdine: m?.ultimoOrdine ?? null,
        // Nessuna riga con importo calcolabile (es. percentuale mancante) = N/D, non 0.
        provvigioni: provv.data ? (conAliquota.has(az.id) ? provvPerAzienda.get(az.id) ?? 0 : provvPerAzienda.has(az.id) ? null : 0) : null,
      };
    });
  }, [aziende, yoy.data, metriche.data, provv.data, start, end]);

  return {
    righe,
    start,
    end,
    caricamento: yoy.isLoading || metriche.isLoading,
    errore: yoy.isError || metriche.isError,
    provvigioniErrore: provv.isError,
    riprova: () => { void yoy.refetch(); void metriche.refetch(); void provv.refetch(); },
  };
}
