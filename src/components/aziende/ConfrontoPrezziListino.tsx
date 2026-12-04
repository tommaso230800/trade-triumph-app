import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { confrontaListino, type RigaListino } from "@/lib/confrontoListino";
import { formatEuro, formatNumber } from "@/lib/format";

/**
 * Prezzi del listino letto a confronto con il catalogo dell'azienda.
 * Nessun prezzo cambia da solo: l'agente spunta i prodotti da aggiornare.
 * Si aggiorna solo il prezzo di catalogo (usato nei nuovi ordini dei clienti
 * senza prezzo personalizzato); ordini passati e prezzi dei clienti restano invariati.
 */
export function ConfrontoPrezziListino({ aziendaId, righe }: { aziendaId: string; righe: RigaListino[] }) {
  const qc = useQueryClient();
  const catalogo = useQuery({
    queryKey: ["prodotti", "confronto-listino", aziendaId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("prodotti")
        .select("id, codice, nome, formato, prezzo_listino")
        .eq("azienda_id", aziendaId)
        .is("deleted_at", null);
      if (error) throw error;
      return data ?? [];
    },
  });
  const esito = useMemo(() => confrontaListino(catalogo.data ?? [], righe), [catalogo.data, righe]);
  const [scelti, setScelti] = useState<Set<string>>(new Set());
  const [salvo, setSalvo] = useState(false);

  if (catalogo.isLoading || !esito.variati.length) {
    return righe.length > 0 && !catalogo.isLoading ? (
      <p className="text-xs text-muted-foreground">Prezzi di catalogo: nessuna variazione rispetto al listino.</p>
    ) : null;
  }

  const aggiorna = async () => {
    const daAggiornare = esito.variati.filter((v) => scelti.has(v.prodotto_id));
    if (!daAggiornare.length) return;
    setSalvo(true);
    try {
      for (const v of daAggiornare) {
        const { error } = await supabase.from("prodotti").update({ prezzo_listino: v.dopo }).eq("id", v.prodotto_id);
        if (error) throw error;
      }
      qc.invalidateQueries({ queryKey: ["prodotti"] });
      setScelti(new Set());
      toast.success(`${daAggiornare.length === 1 ? "1 prezzo aggiornato" : `${daAggiornare.length} prezzi aggiornati`} nel catalogo`, {
        action: {
          label: "Annulla",
          onClick: async () => {
            for (const v of daAggiornare) await supabase.from("prodotti").update({ prezzo_listino: v.prima }).eq("id", v.prodotto_id);
            qc.invalidateQueries({ queryKey: ["prodotti"] });
            toast.success("Prezzi ripristinati");
          },
        },
      });
    } catch {
      toast.error("Aggiornamento non riuscito. Nessun altro prezzo è stato modificato: riprova.");
    } finally {
      setSalvo(false);
    }
  };

  const tutti = scelti.size === esito.variati.length;
  return (
    <div className="space-y-2 rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">
          Prezzi cambiati <span className="font-normal text-muted-foreground tabular-nums">({esito.variati.length})</span>
        </p>
        <Button variant="ghost" size="sm" onClick={() => setScelti(tutti ? new Set() : new Set(esito.variati.map((v) => v.prodotto_id)))}>
          {tutti ? "Togli tutti" : "Seleziona tutti"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Spunta i prodotti da aggiornare nel catalogo. I prezzi personalizzati dei clienti e gli ordini già fatti non cambiano.
      </p>
      <ul className="max-h-56 divide-y overflow-y-auto rounded-lg border">
        {esito.variati.map((v) => (
          <li key={v.prodotto_id}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2">
              <Checkbox
                checked={scelti.has(v.prodotto_id)}
                onCheckedChange={(c) => setScelti((prev) => { const n = new Set(prev); if (c) n.add(v.prodotto_id); else n.delete(v.prodotto_id); return n; })}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{v.nome}</span>
                {v.codice && <span className="block text-xs text-muted-foreground">{v.codice}</span>}
              </span>
              <span className="shrink-0 text-right tabular-nums">
                <span className="block text-xs text-muted-foreground line-through">{formatEuro(v.prima)}</span>
                <span className="block font-medium">{formatEuro(v.dopo)}</span>
              </span>
              {v.variazione != null && (
                <span className="flex w-16 shrink-0 items-center justify-end gap-0.5 text-xs tabular-nums text-muted-foreground">
                  {v.variazione > 0 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}
                  {formatNumber(Math.abs(v.variazione), 1)}%
                </span>
              )}
            </label>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        {[esito.invariati && `${esito.invariati} invariati`, esito.nuovi && `${esito.nuovi} nuovi (importali qui sotto)`, esito.senzaPrezzo && `${esito.senzaPrezzo} senza prezzo leggibile`].filter(Boolean).join(" · ")}
      </p>
      <Button size="sm" className="min-h-11" disabled={!scelti.size || salvo} onClick={aggiorna}>
        {salvo ? "Aggiorno…" : scelti.size ? `Aggiorna ${scelti.size === 1 ? "1 prezzo" : `${scelti.size} prezzi`}` : "Aggiorna prezzi selezionati"}
      </Button>
    </div>
  );
}
