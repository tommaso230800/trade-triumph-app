import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

/**
 * Stralcio: prodotti di un ordine già inviato che l'azienda spedirà dopo.
 * Si segna riga per riga (ordini_righe.stralcio); il database tiene il
 * contatore ordini.righe_stralcio che colora la card in Ordini.
 * Non cambia quantità, importi, fatturato né provvigioni.
 */

const MSG_MIGRAZIONE =
  "Lo stralcio non è ancora attivo: va applicata la migrazione 0051 in Lovable.";

const spiegaErrore = (e: { message?: string } | null | undefined) =>
  /stralcio/i.test(e?.message ?? "") ? MSG_MIGRAZIONE : "Stralcio non salvato. Controlla la connessione e riprova.";

function useInvalida() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["ordini"] });
    qc.invalidateQueries({ queryKey: ["ordini_righe"] });
    qc.invalidateQueries({ queryKey: ["cliente_ordini"] });
  };
}

export type SalvaStralcioInput = {
  ordineId: string;
  /** Righe da mettere (o lasciare) a stralcio: le altre dell'ordine tornano normali. */
  rigaIds: string[];
  dal: string | null;
  note: string | null;
};

export function useSalvaStralcio() {
  const invalida = useInvalida();
  return useMutation({
    mutationFn: async ({ ordineId, rigaIds, dal, note }: SalvaStralcioInput) => {
      const db = supabase as any;
      if (rigaIds.length > 0) {
        const { error } = await db
          .from("ordini_righe")
          .update({ stralcio: true, stralcio_dal: dal, stralcio_note: note })
          .eq("ordine_id", ordineId)
          .in("id", rigaIds);
        if (error) throw error;
      }
      let q = db
        .from("ordini_righe")
        .update({ stralcio: false, stralcio_dal: null, stralcio_note: null })
        .eq("ordine_id", ordineId)
        .eq("stralcio", true);
      if (rigaIds.length > 0) q = q.not("id", "in", `(${rigaIds.join(",")})`);
      const { error } = await q;
      if (error) throw error;
      return rigaIds.length;
    },
    onSuccess: (n) => {
      invalida();
      toast.success(n > 0 ? `Stralcio salvato: ${n} ${n === 1 ? "prodotto" : "prodotti"}` : "Stralcio tolto");
    },
    onError: (e: any) => toast.error(spiegaErrore(e)),
  });
}

/** Merce partita: tutte le righe dell'ordine tornano normali. */
export function useTogliStralcio() {
  const invalida = useInvalida();
  return useMutation({
    mutationFn: async (ordineId: string) => {
      const { error } = await (supabase as any)
        .from("ordini_righe")
        .update({ stralcio: false, stralcio_dal: null, stralcio_note: null })
        .eq("ordine_id", ordineId)
        .eq("stralcio", true);
      if (error) throw error;
    },
    onSuccess: () => {
      invalida();
      toast.success("Stralcio tolto: l'ordine torna normale");
    },
    onError: (e: any) => toast.error(spiegaErrore(e)),
  });
}
