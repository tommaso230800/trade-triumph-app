import { useQuery } from "@tanstack/react-query";
import { PackageOpen } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cartoniProdotto } from "@/lib/pallet";
import { PalletRiga } from "./PalletRiga";

type Riga = {
  id: string;
  prodotto_id: string;
  quantita_cartoni: number;
  quantita_pezzi: number;
  pezzi_sfusi: number;
  is_omaggio: boolean;
  stralcio: boolean;
  prodotti: { nome: string; codice: string | null; cartoni_per_strato: number; strati: number } | null;
};

const nf = (n: number) => Number(n ?? 0).toLocaleString("it-IT");

/** Righe dell'ordine in sola lettura, con il pallet di ogni prodotto. Nessuna quantità si modifica da qui. */
export function RigheOrdineDettaglio({ ordineId }: { ordineId: string }) {
  const q = useQuery({
    queryKey: ["ordini_righe", ordineId, "dettaglio"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ordini_righe")
        .select("id, prodotto_id, quantita_cartoni, quantita_pezzi, pezzi_sfusi, is_omaggio, stralcio, prodotti(nome, codice, cartoni_per_strato, strati)")
        .eq("ordine_id", ordineId)
        .order("created_at", { ascending: true })
        .order("id");
      if (error) throw error;
      return data as unknown as Riga[];
    },
  });

  if (q.isLoading) return <div className="space-y-2"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>;
  if (q.isError) return <Button className="min-h-11" variant="outline" onClick={() => q.refetch()}>Righe non caricate · Riprova</Button>;
  const righe = q.data ?? [];
  if (!righe.length) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><PackageOpen className="h-4 w-4" />Nessuna riga registrata per questo ordine.</p>;

  const visti = new Set<string>();
  return (
    <ul className="space-y-2" data-testid="righe-dettaglio">
      {righe.map((r) => {
        const primo = !visti.has(r.prodotto_id);
        visti.add(r.prodotto_id);
        const tot = cartoniProdotto(righe, r.prodotto_id);
        const sfusi = righe.filter((x) => x.prodotto_id === r.prodotto_id).reduce((s, x) => s + Number(x.pezzi_sfusi ?? 0), 0);
        return (
          <li key={r.id} className="min-w-0 space-y-2 rounded-xl border p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="break-words text-sm font-medium">{r.prodotti?.nome ?? "Prodotto N/D"}</p>
                <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                  {r.prodotti?.codice && <span>{r.prodotti.codice}</span>}
                  {r.is_omaggio && <Badge variant="outline">Omaggio</Badge>}
                  {r.stralcio && <Badge variant="outline">Stralcio</Badge>}
                </div>
              </div>
              <div className="shrink-0 text-right tabular-nums">
                <p className="text-sm font-semibold">{nf(r.quantita_cartoni)} {Number(r.quantita_cartoni) === 1 ? "cartone" : "cartoni"}</p>
                <p className="text-xs text-muted-foreground">{nf(r.quantita_pezzi)} pezzi{Number(r.pezzi_sfusi) > 0 ? ` · ${nf(r.pezzi_sfusi)} sfusi` : ""}</p>
              </div>
            </div>
            {primo && (
              <PalletRiga
                prodottoNome={r.prodotti?.nome ?? "prodotto"}
                cartoniPerStrato={r.prodotti?.cartoni_per_strato}
                strati={r.prodotti?.strati}
                venduti={tot.venduti}
                omaggio={tot.omaggio}
                pezziSfusi={sfusi}
                cartoniRiga={Number(r.quantita_cartoni)}
                configurazioneDaCatalogo
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
