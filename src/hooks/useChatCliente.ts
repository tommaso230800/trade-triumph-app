import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { Json } from "@/integrations/supabase/types";
import {
  normalizzaAzioni,
  oggiLocale,
  rigaDaSalvare,
  type AzioneChat,
  type CampoCliente,
} from "@/lib/chatCliente";

/**
 * Messaggi della chat per cliente (tabella personale chat_cliente_messaggi,
 * migrazione 0053). Come i promemoria: filtro esplicito sull'utente collegato
 * e niente cache salvata sul dispositivo (App.tsx).
 */
export interface MessaggioChat {
  id: string;
  cliente_id: string;
  ruolo: "utente" | "assistente";
  testo: string;
  azioni: AzioneChat[];
  created_at: string;
}

const KEY = "chat_cliente";

const daRiga = (r: { id: string; cliente_id: string; ruolo: string; testo: string; azioni: Json; created_at: string }): MessaggioChat => ({
  id: r.id,
  cliente_id: r.cliente_id,
  ruolo: r.ruolo === "assistente" ? "assistente" : "utente",
  testo: r.testo,
  azioni: Array.isArray(r.azioni) ? (r.azioni as unknown as AzioneChat[]) : [],
  created_at: r.created_at,
});

export function useChatMessaggi(clienteId?: string) {
  const { user } = useAuth();
  return useQuery<MessaggioChat[]>({
    queryKey: [KEY, "messaggi", user?.id, clienteId],
    enabled: !!user?.id && !!clienteId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chat_cliente_messaggi")
        .select("id, cliente_id, ruolo, testo, azioni, created_at")
        .eq("user_id", user!.id)
        .eq("cliente_id", clienteId!)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []).map(daRiga).reverse();
    },
  });
}

export interface UltimoMessaggio extends MessaggioChat {
  cliente_nome: string;
  cliente_citta: string | null;
}

/** Ultimi messaggi di tutte le chat (per la lista Conversazioni). */
export function useUltimiMessaggi() {
  const { user } = useAuth();
  return useQuery<UltimoMessaggio[]>({
    queryKey: [KEY, "ultimi", user?.id],
    enabled: !!user?.id,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chat_cliente_messaggi")
        .select("id, cliente_id, ruolo, testo, azioni, created_at, clienti(nome, citta)")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(1000);
      if (error) throw error;
      return (data ?? []).map((r) => {
        const c = r.clienti as { nome: string; citta: string | null } | null;
        return { ...daRiga(r), cliente_nome: c?.nome ?? "Cliente", cliente_citta: c?.citta ?? null };
      });
    },
  });
}

type ClienteChat = { id: string; nome: string } & Partial<Record<CampoCliente, string | null>>;

/** Chiavi delle viste che mostrano ciò che la chat salva. */
const VISTE_COLLEGATE = [["promemoria"], ["eventi"], ["client_notes"], ["client_visits"]];

export class ErroreChat extends Error {}

export function useChatAzioni(cliente: ClienteChat | null | undefined) {
  const qc = useQueryClient();
  const { user } = useAuth();

  const aggiorna = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: [KEY] }),
      ...VISTE_COLLEGATE.map((k) => qc.invalidateQueries({ queryKey: k })),
    ]);
  };

  /** Salva il messaggio dell'agente. */
  const scrivi = async (testo: string) => {
    if (!user?.id || !cliente) throw new ErroreChat("Sessione scaduta: accedi di nuovo.");
    const { data, error } = await supabase
      .from("chat_cliente_messaggi")
      .insert({ user_id: user.id, cliente_id: cliente.id, ruolo: "utente", testo: testo.slice(0, 4000) })
      .select("id, cliente_id, ruolo, testo, azioni, created_at")
      .single();
    if (error) throw new ErroreChat("Messaggio non salvato. Controlla la connessione e riprova.");
    await qc.invalidateQueries({ queryKey: [KEY] });
    return daRiga(data);
  };

  /**
   * Chiede la risposta all'assistente, salva subito promemoria / appuntamenti /
   * note / visite e registra la risposta con l'elenco dei salvataggi.
   */
  const rispondi = async (messaggio: string, storico: MessaggioChat[], scheda: string) => {
    if (!user?.id || !cliente) throw new ErroreChat("Sessione scaduta: accedi di nuovo.");
    const { data, error } = await supabase.functions.invoke("chat-cliente", {
      body: {
        cliente: { id: cliente.id, nome: cliente.nome },
        scheda,
        messaggio,
        storico: storico.slice(-16).map((m) => ({ ruolo: m.ruolo, testo: testoPerStorico(m) })),
      },
    });
    if (error || !data || typeof data.risposta !== "string") {
      const msg = (data as { error?: string } | null)?.error;
      throw new ErroreChat(msg && !/[{}]/.test(msg) ? msg : "L'assistente non ha risposto. Riprova tra poco.");
    }
    const oggi = typeof data.oggi === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.oggi) ? data.oggi : oggiLocale();
    const azioni = normalizzaAzioni(data.azioni, oggi, cliente);

    for (const a of azioni) {
      if (a.stato !== "salvato" || !a.dati) continue;
      const dest = rigaDaSalvare(a.dati, cliente.id);
      if (!dest) continue;
      const { data: creato, error: errSalva } = await supabase
        .from(dest.tabella)
        .insert({ ...dest.riga, user_id: user.id } as never)
        .select("id")
        .single();
      if (errSalva || !creato) {
        a.stato = "errore";
        a.motivo = "Non salvato: riprova o inseriscilo a mano";
      } else {
        a.record_id = (creato as { id: string }).id;
      }
    }

    const { error: errRisposta } = await supabase.from("chat_cliente_messaggi").insert({
      user_id: user.id,
      cliente_id: cliente.id,
      ruolo: "assistente",
      testo: (data.risposta as string).slice(0, 8000) || "Fatto.",
      azioni: azioni as unknown as Json,
    });
    await aggiorna();
    if (errRisposta) throw new ErroreChat("Risposta non salvata. Riprova.");
    return azioni;
  };

  /** Aggiorna lo stato di un'azione dentro il messaggio. */
  const segna = async (messaggio: MessaggioChat, indice: number, patch: Partial<AzioneChat>) => {
    const azioni = messaggio.azioni.map((a, i) => (i === indice ? { ...a, ...patch } : a));
    const { error } = await supabase
      .from("chat_cliente_messaggi")
      .update({ azioni: azioni as unknown as Json })
      .eq("id", messaggio.id)
      .eq("user_id", user!.id);
    if (error) throw error;
  };

  /** Annulla un salvataggio: elimina la riga creata (o ripristina l'anagrafica). */
  const annulla = async (messaggio: MessaggioChat, indice: number) => {
    if (!user?.id || !cliente) throw new ErroreChat("Sessione scaduta: accedi di nuovo.");
    const a = messaggio.azioni[indice];
    if (!a?.dati) return;
    if (a.dati.tipo === "aggiorna_cliente") {
      if (a.stato === "confermato") {
        const { error } = await supabase.from("clienti").update({ [a.dati.campo]: a.dati.precedente }).eq("id", cliente.id);
        if (error) throw new ErroreChat("Anagrafica non ripristinata. Riprova.");
        await qc.invalidateQueries({ queryKey: ["clienti"] });
        await qc.invalidateQueries({ queryKey: ["cliente"] });
      }
      await segna(messaggio, indice, { stato: "annullato" });
      await aggiorna();
      return;
    }
    if (a.stato === "salvato" && a.record_id) {
      const dest = rigaDaSalvare(a.dati, cliente.id);
      if (dest) {
        let q = supabase.from(dest.tabella).delete().eq("id", a.record_id);
        if (dest.tabella === "ai_promemoria") q = q.eq("user_id", user.id);
        const { error } = await q;
        if (error) throw new ErroreChat("Non annullato. Riprova.");
      }
    }
    await segna(messaggio, indice, { stato: "annullato" });
    await aggiorna();
  };

  /** Conferma un aggiornamento dell'anagrafica proposto dall'assistente. */
  const conferma = async (messaggio: MessaggioChat, indice: number) => {
    if (!cliente) return;
    const a = messaggio.azioni[indice];
    if (!a?.dati || a.dati.tipo !== "aggiorna_cliente") return;
    // Il valore precedente si rilegge ora, così "Annulla" ripristina quello vero.
    const { data: attuale, error: errLettura } = await supabase.from("clienti").select(a.dati.campo).eq("id", cliente.id).single();
    if (errLettura) throw new ErroreChat("Anagrafica non letta. Riprova.");
    const precedente = ((attuale as Record<string, string | null> | null)?.[a.dati.campo] ?? null) as string | null;
    const { error } = await supabase.from("clienti").update({ [a.dati.campo]: a.dati.valore }).eq("id", cliente.id);
    if (error) throw new ErroreChat("Anagrafica non aggiornata. Riprova.");
    await segna(messaggio, indice, { stato: "confermato", dati: { ...a.dati, precedente } });
    await qc.invalidateQueries({ queryKey: ["clienti"] });
    await qc.invalidateQueries({ queryKey: ["cliente"] });
    await aggiorna();
  };

  return { scrivi, rispondi, annulla, conferma };
}

/** Il testo dell'assistente nello storico include cosa è stato salvato, così l'AI non lo ripete. */
function testoPerStorico(m: MessaggioChat): string {
  if (m.ruolo !== "assistente") return m.testo;
  const salvati = m.azioni
    .filter((a) => a.dati && (a.stato === "salvato" || a.stato === "confermato" || a.stato === "da_confermare"))
    .map((a) => `${a.tipo}${a.dati && "titolo" in a.dati && a.dati.titolo ? `: ${a.dati.titolo}` : ""}`);
  const annullati = m.azioni.filter((a) => a.stato === "annullato").map((a) => a.tipo);
  return [
    m.testo,
    salvati.length ? `[Salvato: ${salvati.join(", ")}]` : "",
    annullati.length ? `[Annullato dall'agente: ${annullati.join(", ")}]` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
