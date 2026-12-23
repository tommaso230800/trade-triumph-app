import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { formatEuro, formatNumber } from "@/lib/format";
import { VariazioneAnnua } from "@/components/clienti/SituazioneCliente";
import type { DateRange } from "@/lib/productStats";

type Riga = { id: string; nome: string; citta: string | null; valore: number; prev: number; cartoni: number; pezzi: number; ultima: string | null };

const data = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "N/D");

/**
 * Prodotto → clienti: chi lo ha comprato nel periodo della pagina e nel
 * confronto. Usa lo stesso motore del report PDF (ripartizione dell'ordine
 * sulle righe, omaggi esclusi dal valore), quindi il totale torna con la riga
 * del prodotto. Cartoni e pezzi restano separati.
 */
export function ClientiProdotto({ prodottoId, aziendaId, clienteId, range, annoConfronto }: { prodottoId: string; aziendaId: string | null; clienteId: string | null; range: DateRange; annoConfronto: number | null }) {
  const q = useQuery({
    queryKey: ["clienti_prodotto", prodottoId, aziendaId, clienteId, range.from, range.to, annoConfronto],
    staleTime: 60_000,
    queryFn: async (): Promise<Riga[]> => {
      const [{ caricaGrezzi, preparaPerimetro }, { aggrega, SENZA_CLIENTE }] = await Promise.all([import("@/lib/reportStatistiche/dati"), import("@/lib/reportStatistiche/calcolo")]);
      const f = { periodo: range, annoConfronto, aziendaId, clienteId, prodottoId, ricerca: "" };
      const g = await caricaGrezzi(f);
      const { fatti } = preparaPerimetro(g, f).fatti;
      return [...aggrega(fatti, (x) => x.cliente_id)]
        .map(([id, c]) => ({
          id,
          nome: id === SENZA_CLIENTE ? "Senza cliente" : g.clienti.get(id)?.nome ?? "Cliente N/D",
          citta: g.clienti.get(id)?.citta ?? null,
          valore: c.curr.valore,
          prev: c.prev.valore,
          cartoni: c.curr.cartoni,
          pezzi: c.curr.pezzi,
          ultima: c.curr.ultimaData ?? c.prev.ultimaData,
        }))
        .sort((a, b) => b.valore - a.valore || b.prev - a.prev);
    },
  });

  const righe = useMemo(() => q.data ?? [], [q.data]);
  const max = Math.max(1, ...righe.map((r) => r.valore));

  return (
    <section className="rounded-xl border bg-card p-4 shadow-card sm:p-6" aria-label="Clienti che comprano il prodotto">
      <h2 className="text-base font-semibold">Chi lo compra</h2>
      <p className="mb-4 text-xs text-muted-foreground">
        {annoConfronto ? `Periodo selezionato contro stessi giorni del ${annoConfronto}.` : "Periodo selezionato."} Chi lo comprava e non l'ha ancora ordinato resta in elenco con 0 €.
      </p>
      {q.isLoading ? (
        <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}</div>
      ) : q.isError ? (
        <p className="text-sm text-destructive">Non riesco a leggere i clienti di questo prodotto. <Button variant="outline" size="sm" className="ml-2 h-11" onClick={() => void q.refetch()}><RefreshCw className="mr-2 h-4 w-4" />Riprova</Button></p>
      ) : righe.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nessun cliente ha comprato questo prodotto nei due periodi.</p>
      ) : (
        <ul className="space-y-1">
          {righe.map((r) => {
            const corpo = (
              <>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate font-medium">{r.nome}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatEuro(r.valore)}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden><div className="h-full rounded-full bg-primary" style={{ width: `${r.valore > 0 ? Math.max(2, (r.valore / max) * 100) : 0}%` }} /></div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                  <span className="tabular-nums">{formatNumber(r.cartoni)} cartoni · {formatNumber(r.pezzi)} pezzi</span>
                  <span className="tabular-nums">ultimo {data(r.ultima)}</span>
                  {annoConfronto && <span className="tabular-nums">{annoConfronto}: {formatEuro(r.prev)}</span>}
                  {annoConfronto && (r.prev > 0.005 ? <VariazioneAnnua valore={((r.valore - r.prev) / r.prev) * 100} /> : <span>nuovo</span>)}
                </div>
              </>
            );
            if (r.nome === "Senza cliente") return <li key={r.id}><div className="py-2">{corpo}</div></li>;
            const ordini = `/ordini?cliente=${r.id}${aziendaId ? `&azienda=${aziendaId}` : ""}`;
            return (
              <li key={r.id} className="flex items-center gap-1">
                <Link to={`/clienti/${r.id}`} className="block min-w-0 flex-1 rounded-lg px-1 py-2 transition-colors hover:bg-muted/40">{corpo}</Link>
                <Button asChild variant="ghost" className="h-11 shrink-0 px-2 text-xs"><Link to={ordini} aria-label={`Ordini di ${r.nome}`}>Ordini</Link></Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
