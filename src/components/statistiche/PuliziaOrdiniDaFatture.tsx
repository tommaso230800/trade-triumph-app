import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { formatEuro } from "@/lib/format";

/**
 * Pulizia una tantum (richiesta dall'agente il 02/12/2026): elimina
 * definitivamente gli ordini SENZA prodotti creati quel giorno dalle fatture
 * storiche Zuegg, poi questo componente va rimosso.
 *
 * Selezione stretta, solo ordini dell'azienda indicata con 0 prodotti e:
 * - nota "Fattura storica n. … ordine senza prodotti", oppure
 * - nota tecnica "Storico 2025 ricostruito" ma data 2026 e creati dal
 *   02/12/2026 (ordini rimasti a metà); gli storici 2025 non sono toccati.
 * Eliminazione in due passi come il Cestino: la prima cancellazione sposta
 * nel cestino (trigger soft_delete_intercept), la seconda elimina davvero.
 * Nessuna notifica: lo spostamento nel cestino non è notificabile.
 */
type Ordine = { id: string; totale: number | null; note: string | null; data_ordine: string | null; created_at: string; prodotti: number | null };

const daEliminare = (o: Ordine) =>
  (o.prodotti ?? 0) === 0 &&
  ((/^Fattura storica n\. \S+/.test(o.note ?? "") && /ordine senza prodotti/.test(o.note ?? "")) ||
    ((o.note ?? "").trim() === "Storico 2025 ricostruito" && (o.data_ordine ?? "").startsWith("2026") && o.created_at >= "2026-12-02"));

export function PuliziaOrdiniDaFatture({ aziendaId }: { aziendaId: string }) {
  const qc = useQueryClient();
  const [conferma, setConferma] = useState(false);
  const [inCorso, setInCorso] = useState(false);
  const { data: ordini, refetch } = useQuery({
    queryKey: ["pulizia-ordini-da-fatture", aziendaId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ordini")
        .select("id, totale, note, data_ordine, created_at, prodotti")
        .eq("azienda_id", aziendaId)
        .or(`note.ilike."Fattura storica n. %",note.eq."Storico 2025 ricostruito"`);
      if (error) throw error;
      return ((data ?? []) as Ordine[]).filter(daEliminare);
    },
  });
  if (!ordini || ordini.length === 0) return null;
  const totale = ordini.reduce((t, o) => t + Number(o.totale ?? 0), 0);

  const elimina = async () => {
    setConferma(false);
    setInCorso(true);
    try {
      const ids = ordini.map((o) => o.id);
      for (let i = 0; i < ids.length; i += 50) {
        const blocco = ids.slice(i, i + 50);
        // 1° passo: nel cestino (o già lì); 2° passo: eliminazione definitiva.
        const { error: e1 } = await supabase.from("ordini").delete().in("id", blocco);
        if (e1) throw e1;
        const { error: e2 } = await supabase.from("ordini").delete().in("id", blocco);
        if (e2) throw e2;
      }
      const { data: rimasti, error: e3 } = await supabase.from("ordini").select("id").in("id", ids);
      if (e3) throw e3;
      const n = rimasti?.length ?? 0;
      if (n > 0) toast.error(`Eliminati ${ids.length - n} ordini su ${ids.length}: ${n} non eliminati. Riprova.`);
      else toast.success(`Eliminati definitivamente ${ids.length} ordini creati dalle fatture`);
      void qc.invalidateQueries();
      void refetch();
    } catch (e) {
      toast.error(`Eliminazione non riuscita: ${e instanceof Error ? e.message : "riprova"}`);
    } finally {
      setInCorso(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/40 p-3">
      <p className="min-w-0 flex-1 text-sm">
        {ordini.length} ordini senza prodotti creati dalle fatture ({formatEuro(totale)}).
      </p>
      <Button variant="destructive" className="h-11" disabled={inCorso} onClick={() => setConferma(true)}>
        {inCorso ? "Eliminazione…" : "Elimina definitivamente"}
      </Button>
      <AlertDialog open={conferma} onOpenChange={setConferma}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminare definitivamente {ordini.length} ordini?</AlertDialogTitle>
            <AlertDialogDescription>
              Sono gli ordini senza prodotti creati dalle fatture Zuegg ({formatEuro(totale)}). Spariscono anche dal cestino e non si
              possono recuperare. Nessun altro ordine viene toccato.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction onClick={elimina}>Elimina definitivamente</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
