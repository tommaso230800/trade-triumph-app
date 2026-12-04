import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useAuth } from "@/hooks/useAuth";
import { useCurrentMember } from "@/hooks/useAgency";
import { casellaPersonale } from "@/lib/postaLavoro";

/**
 * Posta di lavoro: dati PERSONALI (come i promemoria). Le righe le scrive solo
 * la funzione server `posta-lavoro`; qui si leggono e se ne aggiorna lo stato.
 * Cache non salvata sul dispositivo (App.tsx).
 */
export type PostaLavoro = Database["public"]["Tables"]["posta_lavoro"]["Row"];
export type PostaAllegato = Database["public"]["Tables"]["posta_lavoro_allegati"]["Row"];
export type PostaStato = Database["public"]["Tables"]["posta_lavoro_stato"]["Row"];

const KEY = ["posta_lavoro"] as const;

/** La posta di lavoro è visibile solo al profilo con casella personale. */
export function usePostaLavoroAbilitata() {
  const { me, isLoading } = useCurrentMember();
  const casella = casellaPersonale(me?.username);
  return { abilitata: !!casella, casella, isLoading };
}

export function usePostaLavoro(enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...KEY, "elenco", user?.id],
    enabled: enabled && !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("posta_lavoro")
        .select("*")
        .eq("user_id", user!.id)
        .order("ricevuta_at", { ascending: false })
        .limit(300);
      if (error) throw error;
      return data as PostaLavoro[];
    },
  });
}

export function usePostaStato(enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...KEY, "stato", user?.id],
    enabled: enabled && !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("posta_lavoro_stato").select("*").eq("user_id", user!.id).maybeSingle();
      if (error) throw error;
      return (data ?? null) as PostaStato | null;
    },
  });
}

export function usePostaAllegati(postaId: string | null) {
  return useQuery({
    queryKey: [...KEY, "allegati", postaId],
    enabled: !!postaId,
    queryFn: async () => {
      const { data, error } = await supabase.from("posta_lavoro_allegati").select("*").eq("posta_id", postaId!).order("created_at");
      if (error) throw error;
      return data as PostaAllegato[];
    },
  });
}

/** Messaggio leggibile dall'errore di una funzione server. */
async function messaggioErrore(error: unknown, fallback: string): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = await error.context.json();
      if (body?.error) return String(body.error);
    } catch { /* risposta non JSON */ }
  }
  return fallback;
}

async function chiama<T>(body: Record<string, unknown>, fallback: string): Promise<T> {
  const { data, error } = await supabase.functions.invoke("posta-lavoro", { body });
  if (error) throw new Error(await messaggioErrore(error, fallback));
  if (data?.error) throw new Error(String(data.error));
  return data as T;
}

type EsitoControllo = { nuove: number; errori: number; restanti: number };

/** Controlla la casella; se restano email da leggere ripete (max 5 giri). */
export function useControllaPosta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const tot: EsitoControllo = { nuove: 0, errori: 0, restanti: 0 };
      for (let giro = 0; giro < 5; giro++) {
        const r = await chiama<EsitoControllo>({ action: "controlla" }, "Controllo della posta non riuscito. Riprova.");
        tot.nuove += r.nuove; tot.errori += r.errori; tot.restanti = r.restanti;
        qc.invalidateQueries({ queryKey: KEY });
        if (!r.restanti) break;
      }
      return tot;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useAggiornaPosta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...patch }: { id: string } & Partial<Pick<PostaLavoro, "stato" | "azienda_id" | "cliente_id" | "ordine_id" | "letta" | "esito" | "categoria">>) => {
      const { error } = await supabase.from("posta_lavoro").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useVerificaConfermaPosta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; ordine_id: string }) =>
      chiama<{ esito: string; perfetta: boolean }>({ action: "verifica_conferma", ...input }, "Confronto non riuscito. Riprova."),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: KEY });
      qc.invalidateQueries({ queryKey: ["ordini"] });
      qc.invalidateQueries({ queryKey: ["ordini_conferme"] });
    },
  });
}

export function useRielaboraPosta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => chiama<{ ok: true }>({ action: "rielabora", id }, "Nuova lettura non riuscita. Riprova."),
    onSettled: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

/** Scarica un allegato dall'archivio privato come File, per i flussi di importazione esistenti. */
export async function fileDaAllegato(a: Pick<PostaAllegato, "storage_path" | "nome_file" | "mime_type">): Promise<File> {
  if (!a.storage_path) throw new Error("Allegato non salvato");
  const { data, error } = await supabase.storage.from("posta-lavoro").download(a.storage_path);
  if (error || !data) throw new Error("Allegato non disponibile. Riprova.");
  return new File([data], a.nome_file, { type: a.mime_type || data.type || "application/octet-stream" });
}
