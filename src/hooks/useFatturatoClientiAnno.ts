import { useQuery } from "@tanstack/react-query";
import { caricaOrdiniContabili } from "@/lib/ordiniContabili";
import { caricaVociStatistiche } from "@/lib/statisticheLoader";
import { filtraVoci } from "@/lib/statisticheEsterne";

export type FatturatoClienteAnno = { fatturato: number; ordini: number };

/**
 * Fatturato e ordini di ogni cliente nell'anno in corso (1 gennaio → oggi),
 * con la regola unica (ordini contabili + quota delle statistiche aziende).
 * È il numero dell'elenco Clienti: stesso periodo della scheda cliente, non
 * più la somma di tutti gli anni.
 */
export function useFatturatoClientiAnno() {
  return useQuery({
    queryKey: ["fatturato_clienti_anno", new Date().toDateString()],
    staleTime: 60_000,
    queryFn: async () => {
      const oggi = new Date();
      const dal = new Date(oggi.getFullYear(), 0, 1);
      const al = new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate());
      const [ordini, voci] = await Promise.all([
        caricaOrdiniContabili<{ cliente_id: string | null; totale: number | string | null }>({
          select: "id, cliente_id, totale",
          dal,
          al,
        }),
        caricaVociStatistiche(),
      ]);
      const out = new Map<string, FatturatoClienteAnno>();
      const voce = (id: string) => {
        let v = out.get(id);
        if (!v) out.set(id, (v = { fatturato: 0, ordini: 0 }));
        return v;
      };
      for (const o of ordini) {
        if (!o.cliente_id) continue;
        const v = voce(o.cliente_id);
        v.fatturato += Number(o.totale) || 0;
        v.ordini += 1;
      }
      // Statistiche aziende: fatturato sì, ordini no.
      for (const s of filtraVoci(voci, { start: dal, end: al })) {
        voce(s.cliente_id).fatturato += s.totale;
      }
      return out;
    },
  });
}
