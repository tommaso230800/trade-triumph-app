import { useCallback, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { AGENTE_EMAIL_URL, chiamaAgente } from "@/lib/agenteEmail";
import { caricaMessaggi, chiamaFunzione, type ConversazioneAssistente, type MessaggioAssistente } from "@/lib/assistente";

// Assistente AMG: conversazioni e messaggi PERSONALI (RLS sulle righe proprie,
// migrazione 0059). Cache mai salvata sul dispositivo (App.tsx: chiave "assistente").

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as { from: (t: string) => any };

export const KEY_ASSISTENTE = ["assistente"] as const;

export function useConversazioniAssistente() {
  const { user } = useAuth();
  return useQuery<ConversazioneAssistente[]>({
    queryKey: [...KEY_ASSISTENTE, "conversazioni", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await db.from("assistente_conversazioni").select("id, titolo, updated_at").order("updated_at", { ascending: false }).limit(30);
      if (error) throw new Error(error.code === "42P01" ? "Assistente non ancora attivo: manca l'aggiornamento del database." : "Cronologia non disponibile.");
      return data ?? [];
    },
  });
}

export function useMessaggiAssistente(conversazioneId: string | null) {
  const { user } = useAuth();
  return useQuery<MessaggioAssistente[]>({
    queryKey: [...KEY_ASSISTENTE, "messaggi", conversazioneId, user?.id],
    enabled: !!user?.id && !!conversazioneId,
    queryFn: () => caricaMessaggi(conversazioneId!),
  });
}

type RispostaAssistente = { conversazione_id?: string; messaggio?: Omit<MessaggioAssistente, "conversazione_id" | "ruolo">; error?: string; ripetuta?: boolean };

/**
 * Invio di un messaggio. L'id della richiesta si sceglie una volta: "Riprova"
 * lo riusa, così il server restituisce la risposta già data invece di
 * rispondere (e contare) due volte.
 */
export function useChatAssistente(conversazioneId: string | null, onConversazione: (id: string) => void) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [inAttesa, setInAttesa] = useState<MessaggioAssistente | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const occupato = useRef(false);

  const invia = useCallback(
    async (testo: string, riprova?: MessaggioAssistente): Promise<MessaggioAssistente | null> => {
      const t = testo.trim();
      if (!t || occupato.current) return null;
      occupato.current = true;
      setErrore(null);
      const id = riprova?.id ?? crypto.randomUUID();
      const locale: MessaggioAssistente = { id, conversazione_id: conversazioneId ?? "", ruolo: "utente", testo: t, fonti: [], proposte: [], created_at: new Date().toISOString(), inAttesa: true };
      setInAttesa(locale);
      try {
        let res: { status: number; dati: RispostaAssistente | null };
        try {
          res = await chiamaFunzione<RispostaAssistente>("assistente-amg", { messaggio: t, richiesta_id: id, conversazione_id: conversazioneId });
        } catch {
          throw new Error(typeof navigator !== "undefined" && navigator.onLine === false ? "Sei senza connessione: riprova appena torna la rete." : "Assistente non raggiungibile. Riprova.");
        }
        if (res.status === 404 && !res.dati) throw new Error("L'assistente non è ancora pubblicato sul server (funzione assistente-amg).");
        if (!res.dati?.messaggio || !res.dati.conversazione_id) throw new Error(res.dati?.error ?? "L'assistente non ha risposto. Riprova.");
        const conv = res.dati.conversazione_id;
        const risposta: MessaggioAssistente = { ...res.dati.messaggio, conversazione_id: conv, ruolo: "assistente", fonti: res.dati.messaggio.fonti ?? [], proposte: res.dati.messaggio.proposte ?? [] };
        if (conv !== conversazioneId) onConversazione(conv);
        await qc.invalidateQueries({ queryKey: [...KEY_ASSISTENTE, "messaggi", conv, user?.id] });
        qc.invalidateQueries({ queryKey: [...KEY_ASSISTENTE, "conversazioni"] });
        setInAttesa(null);
        return risposta;
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Errore dell'assistente.";
        setErrore(msg);
        setInAttesa({ ...locale, inAttesa: false, errore: msg });
        return null;
      } finally {
        occupato.current = false;
      }
    },
    [conversazioneId, onConversazione, qc, user?.id],
  );

  const scarta = useCallback(() => {
    setInAttesa(null);
    setErrore(null);
  }, []);

  return { invia, inAttesa, errore, scarta };
}

// ─── Attività da completare ───────────────────────────────────────────────

export type VoceMail = { id: string; oggetto: string; mittente: string | null; ricevuta: string; cliente: string | null; mandante: string | null; motivo: string | null; ordine?: string | null };
export type RiepilogoMail = {
  conteggi: { importanti: number; daRispondere: number; confermeAbbinate: number; confermeDaAbbinare: number; ordiniConDifferenze: number; daVerificare: number };
  importanti: VoceMail[];
  da_rispondere: VoceMail[];
  conferme_abbinate: VoceMail[];
  conferme_da_abbinare: VoceMail[];
  ordini_con_differenze: VoceMail[];
  da_verificare: VoceMail[];
};

export function useRiepilogoMailAssistente(attivo: boolean) {
  const { user } = useAuth();
  return useQuery<RiepilogoMail>({
    queryKey: [...KEY_ASSISTENTE, "riepilogo-mail", user?.id],
    enabled: attivo && !!user?.id && !!AGENTE_EMAIL_URL,
    staleTime: 60_000,
    retry: 1,
    queryFn: () => chiamaAgente<RiepilogoMail>("/assistente/riepilogo"),
  });
}

export type ScadenzaAperta = { id: string; numero_fattura: string; data_scadenza: string; importo: number; cliente_nome: string; cliente_id: string | null; azienda_nome: string };

/** Fatture scadute e non pagate (scadenziario). */
export function useScaduteAssistente(attivo: boolean) {
  const { user } = useAuth();
  return useQuery<ScadenzaAperta[]>({
    queryKey: [...KEY_ASSISTENTE, "scadute", user?.id],
    enabled: attivo && !!user?.id,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const oggi = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
      const { data, error } = await supabase
        .from("scadenziario_fatture")
        .select("id, numero_fattura, data_scadenza, importo, cliente_nome, cliente_id, azienda_nome")
        .neq("stato", "pagata")
        .lt("data_scadenza", oggi)
        .order("data_scadenza")
        .limit(20);
      if (error) throw error;
      return (data ?? []) as ScadenzaAperta[];
    },
  });
}
