import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useNomiAgenzia } from "@/hooks/useAgency";
import { descrizioneImpegno } from "@/lib/impegni";
import type { Json } from "@/integrations/supabase/types";
import {
  descriviAzione,
  normalizzaAzioni,
  oggiLocale,
  rigaConcorrenza,
  rigaDaSalvare,
  stessaConcorrenza,
  type AzioneChat,
  type CampoCliente,
  type CatalogoOrdini,
  type ConcorrenzaChat,
} from "@/lib/chatCliente";
import { abbinaAzienda } from "@/lib/chatDossier";
import { caricaCatalogo } from "@/hooks/useDossierChat";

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
const VISTE_COLLEGATE = [["promemoria"], ["eventi"], ["client_notes"], ["client_visits"], ["competitor_products"]];

type SchedaConcorrenza = {
  id: string;
  nome: string;
  marca: string | null;
  formato: string | null;
  prezzo_acquisto: number | null;
  agente_concorrente: string | null;
  note: string | null;
  nostro_prodotto_id: string | null;
};
// competitor_products si legge senza tipi stretti, come in useCompetitorProducts.
const concorrenza = () => supabase.from("competitor_products" as never) as unknown as {
  select: (c: string) => { eq: (c: string, v: string) => { limit: (n: number) => Promise<{ data: SchedaConcorrenza[] | null; error: unknown }> } };
  insert: (r: unknown) => { select: (c: string) => { single: () => Promise<{ data: { id: string } | null; error: unknown }> } };
  update: (r: unknown) => { eq: (c: string, v: string) => Promise<{ error: unknown }> };
  delete: () => { eq: (c: string, v: string) => Promise<{ error: unknown }> };
};

/**
 * Prodotto della concorrenza detto in chat: nuova scheda in Concorrenza, oppure
 * aggiornamento di quella già esistente (stesso prodotto e marca) tenendo i
 * valori di prima per Annulla. La nostra alternativa si tiene solo se esiste.
 */
async function salvaConcorrenza(a: AzioneChat, clienteId: string, userId: string) {
  const dati = a.dati as ConcorrenzaChat;
  if (dati.nostro_prodotto_id) {
    const { data } = await supabase.from("prodotti").select("id").eq("id", dati.nostro_prodotto_id).is("deleted_at", null).maybeSingle();
    if (!data) dati.nostro_prodotto_id = null;
  }
  const riga = rigaConcorrenza(dati, clienteId);
  const { data: esistenti, error: errLettura } = await concorrenza().select("id, nome, marca, formato, prezzo_acquisto, agente_concorrente, note, nostro_prodotto_id").eq("cliente_id", clienteId).limit(500);
  if (errLettura) {
    a.stato = "errore";
    a.motivo = "Non salvato: riprova o inseriscilo in Visite → Concorrenza";
    return;
  }
  const uguale = (esistenti ?? []).find((e) => stessaConcorrenza(e, dati));
  const adesso = new Date().toISOString();
  if (uguale) {
    // Si aggiornano solo i campi detti ora e diversi da quelli salvati; stato e priorità restano.
    const campi = ["formato", "prezzo_acquisto", "agente_concorrente", "note", "nostro_prodotto_id"] as const;
    const patch: Record<string, unknown> = {};
    const precedente: Record<string, unknown> = {};
    for (const k of campi) {
      const nuovo = riga[k];
      const prima = uguale[k] ?? null;
      const stesso = k === "prezzo_acquisto" ? Number(nuovo) === Number(prima) : String(nuovo).trim().toLowerCase() === String(prima ?? "").trim().toLowerCase();
      if (nuovo == null || nuovo === "" || stesso) continue;
      patch[k] = nuovo;
      precedente[k] = prima;
    }
    if (!Object.keys(patch).length) {
      a.stato = "scartato";
      a.motivo = "Già presente in Concorrenza con gli stessi dati";
      a.dati = null;
      return;
    }
    const { error } = await concorrenza().update({ ...patch, last_updated_at: adesso }).eq("id", uguale.id);
    if (error) {
      a.stato = "errore";
      a.motivo = "Non aggiornato: riprova o modificalo in Visite → Concorrenza";
      return;
    }
    a.record_id = uguale.id;
    a.dati = { ...dati, precedente };
    return;
  }
  const { data: creato, error } = await concorrenza().insert({ ...riga, user_id: userId, last_updated_at: adesso }).select("id").single();
  if (error || !creato) {
    a.stato = "errore";
    a.motivo = "Non salvato: riprova o inseriscilo in Visite → Concorrenza";
    return;
  }
  a.record_id = creato.id;
}

export class ErroreChat extends Error {}

export function useChatAzioni(cliente: ClienteChat | null | undefined) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { mio } = useNomiAgenzia();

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
   * `dossier`: dati reali del cliente (src/lib/chatDossier.ts).
   * `ordini`: aziende e prodotti già acquistati, per gli ordini dettati in chat.
   */
  const rispondi = async (
    messaggio: string,
    storico: MessaggioChat[],
    dossier: string,
    ordini?: { aziende: { id: string; nome: string }[]; acquistati: Set<string> },
  ) => {
    if (!user?.id || !cliente) throw new ErroreChat("Sessione scaduta: accedi di nuovo.");
    const { data, error } = await supabase.functions.invoke("chat-cliente", {
      body: {
        cliente: { id: cliente.id, nome: cliente.nome },
        dossier,
        // Per una funzione non ancora aggiornata, che legge solo la scheda breve.
        scheda: dossier.slice(0, 6000),
        messaggio,
        storico: storico.slice(-16).map((m) => ({ ruolo: m.ruolo, testo: testoPerStorico(m) })),
      },
    });
    if (error || !data || typeof data.risposta !== "string") {
      throw new ErroreChat(await messaggioErroreFunzione(error, data));
    }
    const oggi = typeof data.oggi === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.oggi) ? data.oggi : oggiLocale();

    // Ordine dettato: catalogo dell'azienda detta (o di tutte, se non l'ha detta).
    let catalogo: CatalogoOrdini | null = null;
    const ordiniAI = Array.isArray(data.azioni) ? (data.azioni as { tipo?: unknown; azienda?: unknown }[]).filter((a) => a?.tipo === "ordine") : [];
    if (ordiniAI.length && ordini) {
      const ids = ordiniAI
        .map((a) => (typeof a.azienda === "string" ? abbinaAzienda(a.azienda, ordini.aziende)?.id : undefined))
        .filter((x): x is string => !!x);
      const tutteDette = ids.length === ordiniAI.length;
      try {
        catalogo = { aziende: ordini.aziende, prodotti: await caricaCatalogo(tutteDette ? [...new Set(ids)] : undefined), acquistati: ordini.acquistati };
      } catch {
        catalogo = null;
      }
    }
    const azioni = normalizzaAzioni(data.azioni, oggi, cliente, catalogo);

    for (const a of azioni) {
      if (a.stato !== "salvato" || !a.dati) continue;
      if (a.dati.tipo === "concorrenza") {
        await salvaConcorrenza(a, cliente.id, user.id);
        continue;
      }
      const dest = rigaDaSalvare(a.dati, cliente.id);
      if (!dest) continue;
      // L'agenda è dell'agenzia: l'appuntamento preso in chat è di chi scrive.
      const riga =
        dest.tabella === "eventi" && mio
          ? { ...dest.riga, descrizione: descrizioneImpegno([mio], dest.riga.descrizione ?? "") }
          : dest.riga;
      const { data: creato, error: errSalva } = await supabase
        .from(dest.tabella)
        .insert({ ...riga, user_id: user.id } as never)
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
    if (a.dati.tipo === "concorrenza" && a.stato === "salvato" && a.record_id) {
      // Scheda aggiornata: tornano i valori di prima; scheda nuova: si elimina.
      const { error } = a.dati.precedente
        ? await concorrenza().update({ ...a.dati.precedente, last_updated_at: new Date().toISOString() }).eq("id", a.record_id)
        : await concorrenza().delete().eq("id", a.record_id);
      if (error) throw new ErroreChat("Non annullato. Riprova.");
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

  /** Ordine della chat salvato dal modulo: la scheda in chat porta all'ordine. */
  const ordineSalvato = async (messaggio: MessaggioChat, indice: number, ordineId: string) => {
    await segna(messaggio, indice, { stato: "confermato", record_id: ordineId });
    await aggiorna();
  };

  return { scrivi, rispondi, annulla, conferma, ordineSalvato };
}

/**
 * Messaggio leggibile quando la funzione AI non risponde. Distingue la
 * funzione non pubblicata (deploy da chiedere a Lovable), la rete assente e
 * gli errori momentanei del server.
 */
async function messaggioErroreFunzione(error: unknown, data: unknown): Promise<string> {
  const proprio = (data as { error?: string } | null)?.error;
  if (proprio && !/[{}]/.test(proprio)) return proprio;
  const e = error as { name?: string; message?: string; context?: { status?: number; json?: () => Promise<unknown> } } | null;
  const stato = e?.context?.status;
  if (e?.context?.json) {
    try {
      const corpo = (await e.context.json()) as { error?: string } | null;
      if (corpo?.error && !/[{}]/.test(corpo.error)) return corpo.error;
    } catch {
      /* corpo non JSON */
    }
  }
  // 404 dal server = funzione mai pubblicata. Il pulsante Publish di Lovable
  // pubblica l'app, non le funzioni del server: vanno pubblicate a parte.
  if (stato === 404 || /not found/i.test(e?.message ?? "")) {
    return "L'assistente non è ancora attivo sul server: la funzione chat-cliente non è pubblicata. In Lovable scrivi «Fai il deploy della edge function chat-cliente», poi riprova.";
  }
  if (e?.name === "FunctionsFetchError" || /Failed to send a request/i.test(e?.message ?? "")) {
    return typeof navigator !== "undefined" && navigator.onLine === false
      ? "Sei senza connessione: riprova appena torna la rete."
      : "L'assistente non è raggiungibile in questo momento. Controlla la connessione e riprova.";
  }
  if (e?.name === "FunctionsRelayError") return "Il server dell'assistente non risponde. Riprova tra poco.";
  if (stato === 401) return "Sessione scaduta: esci e rientra, poi riprova.";
  return "L'assistente non ha risposto. Riprova tra poco.";
}

/** Il testo dell'assistente nello storico include cosa è stato salvato, così l'AI non lo ripete. */
function testoPerStorico(m: MessaggioChat): string {
  if (m.ruolo !== "assistente") return m.testo;
  const salvati = m.azioni
    .filter((a) => a.dati && (a.stato === "salvato" || a.stato === "confermato" || a.stato === "da_confermare"))
    .map((a) => `${a.tipo}: ${descriviAzione(a).titolo.slice(0, 80)}`);
  const annullati = m.azioni.filter((a) => a.stato === "annullato").map((a) => a.tipo);
  return [
    m.testo,
    salvati.length ? `[Salvato: ${salvati.join(", ")}]` : "",
    annullati.length ? `[Annullato dall'agente: ${annullati.join(", ")}]` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
