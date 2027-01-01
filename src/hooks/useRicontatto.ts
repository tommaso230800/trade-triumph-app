import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { istanteLocale, oggiLocale } from "@/lib/chatCliente";
import { idRicontatto, oraRicontatto } from "@/lib/impegni";

type Ricontatto = {
  /** Nota o trattativa da cui nasce. */
  scheda: string;
  titolo: string;
  descrizione?: string | null;
  /** Giorno del ricontatto (YYYY-MM-DD): il promemoria arriva alle 9 (se è per oggi e sono passate, alle 18). */
  giorno: string;
  priorita?: "alta" | "media" | "bassa";
  cliente_id?: string | null;
  azienda_id?: string | null;
};

/**
 * Ricontatti di campioni, reclami e trattative: diventano promemoria personali,
 * quindi si vedono in Oggi e in Promemoria e usano le stesse notifiche.
 */
export function useRicontatto() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const aggiorna = () => void qc.invalidateQueries({ queryKey: ["promemoria"] });

  /** Crea il promemoria o lo sposta al nuovo giorno. false = non salvato. */
  const fissa = async ({ scheda, giorno, descrizione = null, priorita = "media", ...resto }: Ricontatto): Promise<boolean> => {
    if (!user?.id) return false;
    const id = idRicontatto(scheda, user.id);
    const ora = oraRicontatto(giorno, oggiLocale(), new Date().toTimeString().slice(0, 5));
    const riga = { ...resto, descrizione, priorita, data_promemoria: istanteLocale(giorno, ora), stato: "da_fare" };
    const { data, error } = await supabase.from("ai_promemoria").update(riga).eq("id", id).eq("user_id", user.id).select("id");
    if (error) return false;
    if (!data?.length) {
      const { error: e } = await supabase.from("ai_promemoria").insert({ ...riga, id, user_id: user.id });
      if (e) return false;
    }
    aggiorna();
    return true;
  };

  /** Scheda chiusa: il suo promemoria è fatto. */
  const chiudi = async (scheda: string) => {
    if (!user?.id) return;
    await supabase.from("ai_promemoria").update({ stato: "fatto" }).eq("id", idRicontatto(scheda, user.id)).eq("user_id", user.id).eq("stato", "da_fare");
    aggiorna();
  };

  return { fissa, chiudi };
}
