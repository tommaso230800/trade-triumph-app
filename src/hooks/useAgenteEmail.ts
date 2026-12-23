import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { useCurrentMember } from "@/hooks/useAgency";
import { AGENTE_EMAIL_URL, chiamaAgente, type Anteprima, type Elemento, type Lotto, type StatoAgente, type VoceCoda } from "@/lib/agenteEmail";

const KEY = ["agente-email"] as const;

/** Visibile solo al profilo "tommaso" (il server ripete il controllo a ogni chiamata). */
export function useAgenteEmailAbilitato() {
  const { me, isLoading } = useCurrentMember();
  const titolare = (me?.username ?? "").trim().toLowerCase() === "tommaso";
  return { abilitato: titolare && !!AGENTE_EMAIL_URL, titolare, configurato: !!AGENTE_EMAIL_URL, isLoading };
}

export function useStatoAgente(enabled = true) {
  return useQuery({
    queryKey: [...KEY, "stato"],
    enabled,
    queryFn: async () => {
      const stato = await chiamaAgente<StatoAgente>("/stato");
      if (!Array.isArray(stato?.caselle) || !stato.conteggi || typeof stato.collegato !== "boolean") {
        throw new Error("Risposta dell’agente email incompleta. Riprova tra poco.");
      }
      return stato;
    },
    refetchInterval: 30_000,
    retry: 1,
  });
}

export function useCodaAgente(enabled = true) {
  return useQuery({ queryKey: [...KEY, "coda"], enabled, queryFn: () => chiamaAgente<VoceCoda[]>("/coda"), refetchInterval: 60_000, retry: 1 });
}

export function useElementiAgente(enabled = true) {
  return useQuery({ queryKey: [...KEY, "elementi"], enabled, queryFn: () => chiamaAgente<Elemento[]>("/elementi?limite=30"), retry: 1 });
}

export function useLottiProva(enabled = true) {
  return useQuery({ queryKey: [...KEY, "lotti"], enabled, queryFn: () => chiamaAgente<Lotto[]>("/prova/lotti"), retry: 1 });
}

export function useCampioni(enabled = true) {
  return useQuery({ queryKey: [...KEY, "campioni"], enabled, queryFn: () => chiamaAgente<string[]>("/campioni"), staleTime: Infinity, retry: 1 });
}

/** Azioni sull'agente: ognuna aggiorna stato, coda ed elenco; gli errori arrivano già in italiano dal server. */
export function useAzioneAgente<T = unknown>(percorso: string | ((v: never) => string), successo?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (corpo: Record<string, unknown> | void) => {
      const p = typeof percorso === "function" ? percorso(corpo as never) : percorso;
      return chiamaAgente<T>(p, corpo ?? {});
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: KEY });
      qc.invalidateQueries({ queryKey: ["ordini_conferme"] });
      qc.invalidateQueries({ queryKey: ["documenti-email-scheda"] });
      qc.invalidateQueries({ queryKey: ["ordini"] });
      qc.invalidateQueries({ queryKey: ["stati-email-ordini"] });
      qc.invalidateQueries({ queryKey: ["fonti-email"] });
      if (successo) toast.success(successo);
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useAnteprimaAgente() {
  return useMutation({
    mutationFn: (corpo: { campioni?: string[]; casella?: string; n?: number }) => chiamaAgente<Anteprima[]>("/anteprima", corpo),
    onError: (e: Error) => toast.error(e.message),
  });
}

export type FonteEmail = {
  id: string;
  tipo: string;
  ordine_id: string | null;
  conferma_id: string | null;
  promemoria_id: string | null;
  documento_id: string | null;
  azienda_id: string | null;
  cliente_id: string | null;
  email_data: string | null;
  email_mittente: string | null;
  email_oggetto: string | null;
  documento_nome: string | null;
  da_verificare: string | null;
  messaggio_rif: string | null;
};

// Local contract for the pending 0040 migration; do not alter generated types.
type AgenteEmailDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables"> & {
    Tables: Database["public"]["Tables"] & {
      agente_email_fonti: {
        Row: FonteEmail;
        Insert: Partial<FonteEmail>;
        Update: Partial<FonteEmail>;
        Relationships: [];
      };
    };
  };
};
const agenteEmailClient = supabase as unknown as SupabaseClient<AgenteEmailDatabase>;

/** Origine "Da email" degli elementi visibili (RLS: il collega vede solo quella degli ordini che già vede). */
export function useFontiEmail(campo: "ordine_id" | "promemoria_id" | "conferma_id", ids: string[]) {
  const unici = [...new Set(ids.filter(Boolean))].sort();
  return useQuery({
    queryKey: ["fonti-email", campo, unici],
    enabled: unici.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const out: FonteEmail[] = [];
      for (let i = 0; i < unici.length; i += 150) {
        const { data, error } = await agenteEmailClient
          .from("agente_email_fonti")
          .select("id, tipo, ordine_id, conferma_id, promemoria_id, documento_id, azienda_id, cliente_id, email_data, email_mittente, email_oggetto, documento_nome, da_verificare, messaggio_rif")
          .in(campo, unici.slice(i, i + 150));
        // Prima che la migrazione 0040 sia applicata la tabella non esiste: nessuna origine da mostrare.
        if (error) return [];
        out.push(...(data ?? []));
      }
      return out;
    },
  });
}
