import { leggiTutto } from "@/lib/ordiniContabili";
import { getDataOwnerId } from "@/lib/dataOwner";
import { dataRoma } from "@/lib/oggi";
import { useCallback, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { AGENTE_EMAIL_URL, chiamaAgente } from "@/lib/agenteEmail";
import { chiediInStreaming, fermaAttivita, type AllegatoChat, type Passo } from "@/lib/dot";
import { caricaMessaggi, type ConversazioneAssistente, type MessaggioAssistente } from "@/lib/assistente";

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
      const { data, error } = await db.from("assistente_conversazioni").select("id, titolo, updated_at").order("updated_at", { ascending: false }).limit(50);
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

/** Ciò che il server sta facendo adesso: passi reali e testo già scritto. */
export type Corso = { processo: string | null; passi: Passo[]; testo: string; contesto: { tipo: string; nome: string; link: string } | null };
const FERMO: Corso = { processo: null, passi: [], testo: "", contesto: null };

/**
 * Invio di un messaggio. L'id della richiesta si sceglie una volta: "Riprova"
 * lo riusa, così il server restituisce la risposta già data invece di
 * rispondere (e contare) due volte.
 */
export function useChatAssistente(conversazioneId: string | null, onConversazione: (id: string) => void) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [inAttesa, setInAttesa] = useState<(MessaggioAssistente & { conversazione_server?: string }) | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [corso, setCorso] = useState<Corso>(FERMO);
  const occupato = useRef(false);
  const ctrl = useRef<AbortController | null>(null);
  const processo = useRef<string | null>(null);
  const fermato = useRef(false);
  // Allegati della richiesta in corso: servono di nuovo a "Riprova".
  const ultimi = useRef<{ allegati: AllegatoChat[]; pagina: string | null }>({ allegati: [], pagina: null });

  const invia = useCallback(
    async (testo: string, riprova?: MessaggioAssistente, opz?: { allegati?: AllegatoChat[]; pagina?: string | null }): Promise<MessaggioAssistente | null> => {
      const t = testo.trim();
      if (!t || occupato.current) return null;
      occupato.current = true;
      fermato.current = false;
      processo.current = null;
      setErrore(null);
      setCorso(FERMO);
      if (!riprova) ultimi.current = { allegati: opz?.allegati ?? [], pagina: opz?.pagina ?? null };
      const { allegati, pagina } = ultimi.current;
      const id = riprova?.id ?? crypto.randomUUID();
      const convServer = (riprova as { conversazione_server?: string } | undefined)?.conversazione_server;
      const locale: MessaggioAssistente & { conversazione_server?: string } = { id, conversazione_id: conversazioneId ?? "", conversazione_server: convServer, ruolo: "utente", testo: t, fonti: [], proposte: [], created_at: new Date().toISOString(), extra: { allegati: allegati.map((a) => ({ nome: a.nome, tipo: a.tipo })) }, inAttesa: true };
      setInAttesa(locale);
      ctrl.current = new AbortController();
      try {
        let res: Awaited<ReturnType<typeof chiediInStreaming>>;
        try {
          res = await chiediInStreaming({ messaggio: t, richiesta_id: id, conversazione_id: conversazioneId ?? convServer ?? null, pagina, allegati }, (e) => {
            if (e.t === "inizio") {
              processo.current = e.processo_id;
              locale.conversazione_server = e.conversazione_id;
              setCorso((c) => ({ ...c, processo: e.processo_id, contesto: e.contesto ?? null }));
              if (fermato.current) void fermaAttivita(e.processo_id);
            } else if (e.t === "passo") setCorso((c) => ({ ...c, passi: c.passi.some((p) => p.id === e.passo.id) ? c.passi.map((p) => (p.id === e.passo.id ? e.passo : p)) : [...c.passi, e.passo] }));
            else if (e.t === "testo") setCorso((c) => ({ ...c, testo: c.testo + e.d }));
            else if (e.t === "azzera") setCorso((c) => ({ ...c, testo: "" }));
          }, ctrl.current.signal);
        } catch {
          if (fermato.current) throw new Error("Interrotta. Nessuna risposta salvata.");
          throw new Error(typeof navigator !== "undefined" && navigator.onLine === false ? "Sei senza connessione: riprova appena torna la rete." : "Collegamento interrotto. Riprova: se la risposta è già pronta la recupero, senza ripetere il lavoro.");
        }
        if (res.status === 404 && !res.dati) throw new Error("L'assistente non è ancora pubblicato sul server (funzione assistente-amg).");
        if (res.status === 499) throw new Error("Interrotta. Nessuna risposta salvata.");
        const m = res.dati?.messaggio as unknown as Omit<MessaggioAssistente, "conversazione_id" | "ruolo"> | undefined;
        if (!m || !res.dati?.conversazione_id) throw new Error(res.dati?.error ?? "L'assistente non ha risposto. Riprova.");
        const conv = res.dati.conversazione_id;
        const risposta: MessaggioAssistente = { ...m, conversazione_id: conv, ruolo: "assistente", fonti: m.fonti ?? [], proposte: m.proposte ?? [] };
        if (conv !== conversazioneId) onConversazione(conv);
        await qc.invalidateQueries({ queryKey: [...KEY_ASSISTENTE, "messaggi", conv, user?.id] });
        if (conv !== conversazioneId) await qc.prefetchQuery({ queryKey: [...KEY_ASSISTENTE, "messaggi", conv, user?.id], queryFn: () => caricaMessaggi(conv) });
        for (const k of ["conversazioni", "attivita", "uso", "da-autorizzare"]) qc.invalidateQueries({ queryKey: [...KEY_ASSISTENTE, k] });
        setInAttesa(null);
        setCorso(FERMO);
        return risposta;
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Errore dell'assistente.";
        setErrore(msg);
        setInAttesa({ ...locale, inAttesa: false, errore: msg });
        setCorso((c) => ({ ...c, testo: "", passi: c.passi.filter((p) => p.stato !== "in_esecuzione") }));
        qc.invalidateQueries({ queryKey: [...KEY_ASSISTENTE, "attivita"] });
        return null;
      } finally {
        occupato.current = false;
        ctrl.current = null;
      }
    },
    [conversazioneId, onConversazione, qc, user?.id],
  );

  /** Ferma il lavoro sul server; se il server non risponde entro 4 secondi si chiude comunque il collegamento. */
  const ferma = useCallback(async () => {
    if (!occupato.current) return;
    fermato.current = true;
    const c = ctrl.current;
    if (processo.current) await fermaAttivita(processo.current);
    setTimeout(() => c?.abort(), 4000);
  }, []);

  const scarta = useCallback(() => {
    setInAttesa(null);
    setErrore(null);
    setCorso(FERMO);
  }, []);

  return { invia, ferma, inAttesa, errore, scarta, corso };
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
  const oggi = dataRoma(new Date());
  return useQuery<ScadenzaAperta[]>({
    queryKey: [...KEY_ASSISTENTE, "scadute", user?.id, oggi],
    enabled: attivo && !!user?.id,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      if (!user?.id) throw new Error("Sessione scaduta");
      const owner = await getDataOwnerId(user.id);
      return leggiTutto<ScadenzaAperta>((da, a) => supabase
        .from("scadenziario_fatture")
        .select("id, numero_fattura, data_scadenza, importo, cliente_nome, cliente_id, azienda_nome")
        .eq("user_id", owner)
        .eq("stato", "scaduta")
        .lt("data_scadenza", oggi)
        .order("data_scadenza").order("id").range(da, a));
    },
  });
}
