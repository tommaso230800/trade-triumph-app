import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { caricaStatistiche, invalidaVociStatistiche } from "@/lib/statisticheLoader";
import type { FonteStatistica, StatisticaEsterna } from "@/lib/statisticheEsterne";

/** Statistiche importate + voci di fatturato ricavate (vedi lib/statisticheEsterne). */
export function useStatisticheEsterne() {
  return useQuery({
    queryKey: ["statistiche_esterne"],
    queryFn: caricaStatistiche,
  });
}

export type NuovaStatistica = {
  azienda_id: string;
  cliente_id: string;
  periodo_dal: string;
  periodo_al: string;
  fatturato: number;
  fonte: FonteStatistica;
  import_id?: string | null;
  nome_cliente_documento?: string | null;
  note?: string | null;
};

/** Dopo ogni modifica tutte le statistiche dell'app vanno ricalcolate. */
function useAggiornaTutto() {
  const qc = useQueryClient();
  return () => {
    invalidaVociStatistiche();
    void qc.invalidateQueries();
  };
}

/** Salva più statistiche insieme. Se per cliente+azienda+periodo esiste già
 *  un valore alla stessa data, viene aggiornato (nessun doppione). */
export function useSalvaStatistiche() {
  const aggiorna = useAggiornaTutto();
  return useMutation({
    mutationFn: async (righe: NuovaStatistica[]) => {
      if (righe.length === 0) return 0;
      const { error, count } = await supabase
        .from("statistiche_esterne")
        .upsert(righe, { onConflict: "azienda_id,cliente_id,periodo_dal,periodo_al", count: "exact" });
      if (error) throw error;
      return count ?? righe.length;
    },
    onSuccess: aggiorna,
    onError: (e: Error) => toast.error(messaggioErrore(e)),
  });
}

export function useModificaStatistica() {
  const aggiorna = useAggiornaTutto();
  return useMutation({
    mutationFn: async ({ id, ...campi }: Partial<Omit<NuovaStatistica, "fonte">> & { id: string }) => {
      const { error } = await supabase.from("statistiche_esterne").update(campi).eq("id", id);
      if (error) throw error;
    },
    onSuccess: aggiorna,
    onError: (e: Error) => toast.error(messaggioErrore(e)),
  });
}

export function useEliminaStatistiche() {
  const aggiorna = useAggiornaTutto();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      if (ids.length === 0) return;
      const { error } = await supabase.from("statistiche_esterne").delete().in("id", ids);
      if (error) throw error;
    },
    onSuccess: aggiorna,
    onError: (e: Error) => toast.error(messaggioErrore(e)),
  });
}

/** Ripristina statistiche cancellate (per "Annulla" dopo un'eliminazione). */
export function useRipristinaStatistiche() {
  const aggiorna = useAggiornaTutto();
  return useMutation({
    mutationFn: async (righe: StatisticaEsterna[]) => {
      const pulite = righe.map(({ id, azienda_id, cliente_id, periodo_dal, periodo_al, fatturato, fonte, import_id, nome_cliente_documento, note }) => ({
        id, azienda_id, cliente_id, periodo_dal, periodo_al, fatturato: Number(fatturato), fonte: fonte ?? "manuale", import_id: import_id ?? null, nome_cliente_documento: nome_cliente_documento ?? null, note: note ?? null,
      }));
      const { error } = await supabase.from("statistiche_esterne").insert(pulite);
      if (error) throw error;
    },
    onSuccess: aggiorna,
    onError: (e: Error) => toast.error(messaggioErrore(e)),
  });
}

function messaggioErrore(e: Error): string {
  const m = e.message || "";
  if (/statistiche_esterne/.test(m) && /(does not exist|schema cache|not find)/i.test(m)) {
    return "Statistiche non ancora attive nel database: va applicata la migrazione 0034 in Lovable. Quello che hai inserito resta salvato su questo dispositivo.";
  }
  if (/duplicate key/i.test(m)) return "Esiste già una statistica con le stesse date per questo cliente.";
  return "Salvataggio non riuscito. Quello che hai inserito resta salvato su questo dispositivo: riprova.";
}
