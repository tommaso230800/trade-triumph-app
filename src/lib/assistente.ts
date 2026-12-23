// Assistente AMG — regole lato app.
// Il modello PROPONE (promemoria, email, memoria, abbinamento); qui si decide
// se una proposta si può eseguire e la si esegue in modo idempotente:
//   - promemoria e memoria si creano con id = id della proposta: un doppio tocco
//     o un nuovo tentativo dopo un errore di rete non crea doppioni;
//   - l'email parte solo dalla funzione assistente-email, con un id di invio
//     salvato sulla proposta PRIMA di chiamare il server (stesso id = stesso
//     invio, mai due email);
//   - una proposta è "eseguita" solo se il server lo ha confermato.
import { supabase } from "@/integrations/supabase/client";
import { chiamaAgente } from "@/lib/agenteEmail";
import { istanteRoma, type DatiEmail, type Proposta, type StatoProposta } from "../../supabase/functions/_shared/assistenteProposte";
import type { ExtraMessaggio } from "../../supabase/functions/_shared/assistenteTipi";

export type { DatiEmail, Proposta, StatoProposta };
export type PropostaApp = Proposta & { azione_id?: string | null; errore?: string | null };

export type Fonte = { etichetta: string; link: string | null };

export type MessaggioAssistente = {
  id: string;
  conversazione_id: string;
  ruolo: "utente" | "assistente";
  testo: string;
  fonti: Fonte[];
  proposte: PropostaApp[];
  created_at: string;
  /** Viste, passi eseguiti, verifica degli importi, contesto (0062; vuoto sui messaggi più vecchi). */
  extra?: ExtraMessaggio | null;
  /** Solo in memoria: messaggio dell'utente non ancora confermato dal server. */
  inAttesa?: boolean;
  errore?: string | null;
};

export type ConversazioneAssistente = { id: string; titolo: string; updated_at: string };

// ─── Regole pure (testate) ─────────────────────────────────────────────────

const VERBO_INVIO = /\b(invia(la|lo|le|li|mela|cela)?|inviare|mand(a|ala|alo|ale|ali|are)|spedisci(la|lo|le|li)?|spedire|procedi(\s+(pure|con\s+l'?invio))?|vai\s+pure|parti)\b/i;
const NEGAZIONE = /\b(non|no|aspetta|attendi|ancora|prima|dopo|cambia|modifica|correggi|sistema|rivedi|rileggi|bozza|domani|stasera|più\s+tardi|fermati|annulla)\b/i;

/** Il messaggio dell'utente è un'approvazione esplicita a inviare (verbo presente, nessuna negazione o condizione)? */
export function eApprovazioneInvio(testo: string): boolean {
  const t = testo.trim().toLowerCase();
  if (!t || t.length > 120 || t.includes("?")) return false;
  return VERBO_INVIO.test(t) && !NEGAZIONE.test(t);
}

/**
 * Bozza che l'approvazione in chat può inviare: deve essere l'ULTIMA bozza
 * email mostrata, ancora "proposta" (o "errore" da riprovare), la stessa
 * indicata dal modello. Restituisce il motivo se non si può.
 */
export function bozzaApprovabile(messaggi: MessaggioAssistente[], propostaId: string): { ok: true; messaggio: MessaggioAssistente; proposta: Extract<PropostaApp, { tipo: "email" }> } | { ok: false; motivo: string } {
  let ultima: { messaggio: MessaggioAssistente; proposta: Extract<PropostaApp, { tipo: "email" }> } | null = null;
  for (const m of messaggi) for (const p of m.proposte ?? []) if (p.tipo === "email" && p.stato !== "sostituita") ultima = { messaggio: m, proposta: p };
  if (!ultima) return { ok: false, motivo: "Non trovo una bozza da inviare." };
  if (ultima.proposta.id !== propostaId) return { ok: false, motivo: "La bozza indicata non è l'ultima mostrata: usa il pulsante Invia sulla bozza giusta." };
  if (ultima.proposta.stato === "eseguita") return { ok: false, motivo: "Questa email risulta già inviata." };
  if (ultima.proposta.stato === "incerta") return { ok: false, motivo: "L'invio precedente ha un esito da verificare: controlla Posta inviata prima di riprovare." };
  if (ultima.proposta.stato === "in_corso") return { ok: false, motivo: "Invio già in corso." };
  if (ultima.proposta.stato === "annullata") return { ok: false, motivo: "Questa bozza è stata annullata." };
  return { ok: true, ...ultima };
}

/**
 * Id dell'invio: lo stesso finché il tentativo precedente non è fallito con
 * certezza ("errore"): così doppio tocco e rete instabile non duplicano.
 */
export function idInvio(p: PropostaApp, nuovo: () => string = () => crypto.randomUUID()): string {
  if (p.azione_id && p.stato !== "errore") return p.azione_id;
  return nuovo();
}

/** Indirizzi scritti a mano nella bozza ("a@b.it, c@d.it"). */
export function indirizziDaTesto(v: string): string[] {
  return [...new Set(v.split(/[,;\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean))];
}

export const ETICHETTA_STATO: Record<StatoProposta, string> = {
  proposta: "Da confermare",
  in_corso: "In corso…",
  eseguita: "Fatto",
  errore: "Non riuscito",
  incerta: "Esito da verificare",
  annullata: "Annullato",
  sostituita: "Sostituita",
};

// ─── Accesso ai dati ───────────────────────────────────────────────────────

// Le tabelle dell'assistente (0059) non sono ancora nei tipi generati.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as { from: (t: string) => any; rpc: (f: string, a?: unknown) => any };

async function utente(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user?.id;
  if (!id) throw new Error("Sessione scaduta: accedi di nuovo.");
  return id;
}

/** Aggiorna una proposta dentro il messaggio (lettura e riscrittura dell'elenco). */
export async function aggiornaProposta(messaggioId: string, propostaId: string, patch: Partial<PropostaApp>): Promise<PropostaApp[]> {
  const { data, error } = await db.from("assistente_messaggi").select("proposte").eq("id", messaggioId).single();
  if (error || !data) throw new Error("Messaggio non trovato.");
  const proposte = ((data.proposte ?? []) as PropostaApp[]).map((p) => (p.id === propostaId ? ({ ...p, ...patch } as PropostaApp) : p));
  const { error: e2 } = await db.from("assistente_messaggi").update({ proposte }).eq("id", messaggioId);
  if (e2) throw new Error("Impossibile aggiornare la proposta.");
  return proposte;
}

type Azione = { id: string; stato: string; esito: Record<string, unknown> | null; errore: string | null };

/** Registra l'azione (id = chiave di idempotenza). Se esiste già la restituisce. */
async function registraAzione(id: string, tipo: string, conversazioneId: string | null, dati: unknown, automatica = false): Promise<{ azione: Azione; nuova: boolean }> {
  const userId = await utente();
  const { data, error } = await db.from("assistente_azioni").insert({ id, user_id: userId, conversazione_id: conversazioneId, tipo, stato: "in_esecuzione", dati, ...(automatica ? { automatica } : {}) }).select("id, stato, esito, errore").single();
  if (!error && data) return { azione: data, nuova: true };
  if (error?.code === "23505") {
    const { data: gia } = await db.from("assistente_azioni").select("id, stato, esito, errore").eq("id", id).single();
    if (gia) return { azione: gia, nuova: false };
  }
  if (error?.code === "42501") throw new Error("Operazione non autorizzata: controlla i permessi in Impostazioni → Assistente.");
  throw new Error("Impossibile registrare l'operazione. Riprova.");
}

const chiudiAzione = (id: string, stato: "eseguita" | "errore", esito: Record<string, unknown>, errore: string | null = null) =>
  db.from("assistente_azioni").update({ stato, esito, errore, ...(stato === "eseguita" ? { eseguita_at: new Date().toISOString() } : {}) }).eq("id", id);

export type EsitoEsecuzione = { stato: StatoProposta; messaggio: string; esito?: Record<string, unknown> | null; azione_id?: string };

const inCorso = new Set<string>();

/** Esegue una proposta confermata dall'utente. Mai due esecuzioni contemporanee della stessa proposta. */
export async function eseguiProposta(m: MessaggioAssistente, p: PropostaApp, modifiche?: Partial<DatiEmail>, automatica = false): Promise<EsitoEsecuzione> {
  if (inCorso.has(p.id)) return { stato: "in_corso", messaggio: "Operazione già in corso." };
  inCorso.add(p.id);
  try {
    let r: EsitoEsecuzione;
    if (p.tipo === "promemoria") r = await eseguiPromemoria(m, p, automatica);
    else if (p.tipo === "memoria") r = await eseguiMemoria(m, p);
    else if (p.tipo === "abbina_conferma") r = await eseguiAbbina(m, p);
    else if (p.tipo === "email") r = await inviaEmail(m, p, modifiche);
    else if (p.tipo === "nota" || p.tipo === "appuntamento" || p.tipo === "promemoria_fatto" || p.tipo === "dimentica") r = await eseguiSulServer(m, p, automatica);
    else return { stato: "errore", messaggio: "Operazione non eseguibile da qui." };
    await aggiornaProposta(m.id, p.id, { stato: r.stato, esito: r.esito ?? null, errore: r.stato === "eseguita" ? null : r.messaggio, ...(r.azione_id ? { azione_id: r.azione_id } : {}) }).catch(() => undefined);
    return r;
  } finally {
    inCorso.delete(p.id);
  }
}

const FATTO: Record<string, string> = { nota: "Nota salvata.", appuntamento: "Appuntamento in agenda.", promemoria_fatto: "Promemoria segnato come fatto.", dimentica: "Memoria cancellata." };

/** Note, appuntamenti, promemoria fatti e memorie da dimenticare: scrittura e registro nella stessa transazione del database. */
async function eseguiSulServer(m: MessaggioAssistente, p: PropostaApp, automatica: boolean): Promise<EsitoEsecuzione> {
  const { data, error } = await db.rpc("assistente_esegui", { p_id: p.id, p_conversazione: m.conversazione_id, p_tipo: p.tipo, p_dati: p.dati, p_automatica: automatica });
  if (error) {
    if (error.code === "42501") return { stato: "errore", messaggio: "Operazione non autorizzata: controlla i permessi in Impostazioni → Assistente." };
    return { stato: "errore", messaggio: error.code === "PGRST202" ? "Manca l'aggiornamento del database (0062)." : "Operazione non riuscita. Riprova: non verrà creato un doppione." };
  }
  if (data?.stato === "eseguita") return { stato: "eseguita", messaggio: FATTO[p.tipo], esito: data.esito };
  return { stato: "errore", messaggio: data?.errore ?? "Operazione non riuscita." };
}

/** L'ordine preparato in chat è stato salvato dal modulo Nuovo ordine: si registra l'esito reale. */
export async function segnaOrdineCreato(m: MessaggioAssistente, p: Extract<PropostaApp, { tipo: "ordine" }>, ordine: { id: string; codice: string | null }) {
  const esito = { ordine_id: ordine.id, codice: ordine.codice, link: `/ordini?ordine=${ordine.id}` };
  await registraAzione(p.id, "ordine", m.conversazione_id, p.dati).then(({ azione }) => (azione.stato === "eseguita" ? undefined : chiudiAzione(p.id, "eseguita", esito))).catch(() => undefined);
  await aggiornaProposta(m.id, p.id, { stato: "eseguita", esito, errore: null });
}

async function eseguiPromemoria(m: MessaggioAssistente, p: Extract<PropostaApp, { tipo: "promemoria" }>, automatica: boolean): Promise<EsitoEsecuzione> {
  const d = p.dati;
  const quando = istanteRoma(d.data, d.ora);
  if (Date.parse(quando) < Date.now() - 60_000) return { stato: "errore", messaggio: "Data e ora già passate: chiedi un nuovo promemoria." };
  const { azione, nuova } = await registraAzione(p.id, "promemoria", m.conversazione_id, d, automatica);
  if (!nuova && azione.stato === "eseguita") return { stato: "eseguita", messaggio: "Promemoria già creato.", esito: azione.esito };
  const userId = await utente();
  const { error } = await supabase.from("ai_promemoria").insert({ id: p.id, user_id: userId, titolo: d.titolo, descrizione: d.descrizione, data_promemoria: quando, priorita: d.priorita, cliente_id: d.cliente_id, azienda_id: d.azienda_id, stato: "da_fare" });
  if (error && error.code !== "23505") {
    await chiudiAzione(p.id, "errore", {}, error.message);
    return { stato: "errore", messaggio: "Promemoria non salvato. Riprova: non verrà creato un doppione." };
  }
  const { data: salvato } = await supabase.from("ai_promemoria").select("id, data_promemoria").eq("id", p.id).maybeSingle();
  if (!salvato) {
    await chiudiAzione(p.id, "errore", {}, "Promemoria non trovato dopo il salvataggio");
    return { stato: "errore", messaggio: "Promemoria non confermato dal server. Riprova." };
  }
  const esito = { promemoria_id: salvato.id, quando: salvato.data_promemoria };
  await chiudiAzione(p.id, "eseguita", esito);
  return { stato: "eseguita", messaggio: "Promemoria creato.", esito };
}

async function eseguiMemoria(m: MessaggioAssistente, p: Extract<PropostaApp, { tipo: "memoria" }>): Promise<EsitoEsecuzione> {
  const { azione, nuova } = await registraAzione(p.id, "memoria", m.conversazione_id, p.dati);
  if (!nuova && azione.stato === "eseguita") return { stato: "eseguita", messaggio: "Già ricordato.", esito: azione.esito };
  const userId = await utente();
  const { error } = await db.from("assistente_memoria").insert({
    id: p.id, user_id: userId, tipo: p.dati.tipo, testo: p.dati.testo,
    // Campi della 0062: presenti solo nelle proposte nuove.
    ...(p.dati.ambito ? { ambito: p.dati.ambito, origine: "chat", cliente_id: p.dati.cliente_id ?? null, azienda_id: p.dati.azienda_id ?? null, conversazione_id: m.conversazione_id } : {}),
  });
  if (error && error.code !== "23505") {
    await chiudiAzione(p.id, "errore", {}, error.message);
    return { stato: "errore", messaggio: "Non salvato. Riprova." };
  }
  await chiudiAzione(p.id, "eseguita", { memoria_id: p.id });
  return { stato: "eseguita", messaggio: "Lo ricorderò.", esito: { memoria_id: p.id } };
}

async function eseguiAbbina(m: MessaggioAssistente, p: Extract<PropostaApp, { tipo: "abbina_conferma" }>): Promise<EsitoEsecuzione> {
  const { azione, nuova } = await registraAzione(p.id, "abbina_conferma", m.conversazione_id, p.dati);
  if (!nuova && azione.stato === "eseguita") return { stato: "eseguita", messaggio: "Conferma già abbinata.", esito: azione.esito };
  try {
    // Stesso abbinamento manuale della pagina Mail (controlli e memoria delle correzioni nel servizio).
    const r = await chiamaAgente<{ id: string; stato?: string }>(`/mail/${p.dati.mail_id}/abbina`, { ordine_id: p.dati.ordine_id });
    const esito = { mail_id: r?.id ?? p.dati.mail_id, ordine_id: p.dati.ordine_id, stato_mail: r?.stato ?? null };
    await chiudiAzione(p.id, "eseguita", esito);
    return { stato: "eseguita", messaggio: "Conferma abbinata all'ordine.", esito };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Abbinamento non riuscito";
    await chiudiAzione(p.id, "errore", {}, msg);
    return { stato: "errore", messaggio: `${msg}. Puoi riprovare.` };
  }
}

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? "";
const CHIAVE = ((import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined) ?? "";

/** Chiamata a una funzione del server leggendo SEMPRE il corpo (anche con 4xx/5xx). */
export async function chiamaFunzione<T>(nome: string, corpo: unknown): Promise<{ status: number; dati: T | null }> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Sessione scaduta: accedi di nuovo.");
  const r = await fetch(`${SUPABASE_URL}/functions/v1/${nome}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, apikey: CHIAVE, "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
  });
  const testo = await r.text();
  let dati: T | null = null;
  try {
    dati = testo ? (JSON.parse(testo) as T) : null;
  } catch {
    dati = null;
  }
  return { status: r.status, dati };
}

type RispostaInvio = { azione?: Azione | null; error?: string; avviso?: string; duplicato?: boolean };

async function inviaEmail(m: MessaggioAssistente, p: Extract<PropostaApp, { tipo: "email" }>, modifiche?: Partial<DatiEmail>): Promise<EsitoEsecuzione> {
  if (p.stato === "eseguita") return { stato: "eseguita", messaggio: "Email già inviata.", esito: p.esito };
  const email: DatiEmail = { ...p.dati, ...(modifiche ?? {}) };
  const azioneId = idInvio(p);
  // L'id si salva prima della chiamata: se la rete cade, il nuovo tentativo riusa lo stesso invio.
  await aggiornaProposta(m.id, p.id, { azione_id: azioneId, stato: "in_corso", dati: email });
  let res: { status: number; dati: RispostaInvio | null };
  try {
    res = await chiamaFunzione<RispostaInvio>("assistente-email", { azione_id: azioneId, proposta_id: p.id, conversazione_id: m.conversazione_id, email });
  } catch {
    // Non sappiamo se il server ha ricevuto la richiesta: lo stesso id evita il doppio invio al nuovo tentativo.
    return { stato: "incerta", messaggio: "Connessione persa durante l'invio. Tocca «Controlla esito»: non partirà una seconda email.", azione_id: azioneId };
  }
  const az = res.dati?.azione ?? null;
  if (az?.stato === "eseguita") return { stato: "eseguita", messaggio: res.dati?.avviso ?? "Email inviata.", esito: az.esito, azione_id: azioneId };
  if (az?.stato === "incerta") return { stato: "incerta", messaggio: az.errore ?? "Esito non confermato: controlla Posta inviata.", azione_id: azioneId };
  if (az?.stato === "in_esecuzione") return { stato: "incerta", messaggio: "L'invio risulta ancora in corso sul server. Tocca «Controlla esito» tra poco.", azione_id: azioneId };
  if (res.status === 404 && !res.dati) return { stato: "errore", messaggio: "La funzione di invio non è pubblicata sul server (assistente-email).", azione_id: azioneId };
  return { stato: "errore", messaggio: res.dati?.error ?? az?.errore ?? "Invio non riuscito.", azione_id: azioneId };
}

/** Riprende un invio con esito incerto: rilancia lo STESSO id (il server restituisce l'esito registrato, non invia di nuovo). */
export async function controllaEsitoEmail(m: MessaggioAssistente, p: Extract<PropostaApp, { tipo: "email" }>): Promise<EsitoEsecuzione> {
  if (!p.azione_id) return { stato: "errore", messaggio: "Nessun invio da controllare." };
  const { data } = await db.from("assistente_azioni").select("id, stato, esito, errore").eq("id", p.azione_id).maybeSingle();
  let r: EsitoEsecuzione;
  if (!data) {
    // Il server non ha mai registrato l'invio: nessuna email è partita, si può riprovare con lo stesso id.
    r = await inviaEmail(m, { ...p, stato: "proposta" });
  } else if (data.stato === "eseguita") r = { stato: "eseguita", messaggio: "Email inviata.", esito: data.esito, azione_id: data.id };
  else if (data.stato === "errore") r = { stato: "errore", messaggio: data.errore ?? "Invio non riuscito.", azione_id: data.id };
  else r = { stato: "incerta", messaggio: data.errore ?? "Esito ancora da verificare: controlla Posta inviata in Gmail.", azione_id: data.id };
  await aggiornaProposta(m.id, p.id, { stato: r.stato, esito: r.esito ?? null, errore: r.stato === "eseguita" ? null : r.messaggio, azione_id: r.azione_id ?? p.azione_id }).catch(() => undefined);
  return r;
}

/** Annulla una proposta non eseguita (resta nella cronologia come annullata). */
export async function annullaProposta(m: MessaggioAssistente, p: PropostaApp) {
  if (p.stato === "eseguita" || p.stato === "in_corso" || p.stato === "incerta") throw new Error("Non si può annullare un'operazione già avviata.");
  return aggiornaProposta(m.id, p.id, { stato: "annullata" });
}

/** Messaggi di una conversazione (solo propri: RLS). */
export async function caricaMessaggi(conversazioneId: string): Promise<MessaggioAssistente[]> {
  const { data, error } = await db
    .from("assistente_messaggi")
    .select("*")
    .eq("conversazione_id", conversazioneId)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) throw new Error("Messaggi non disponibili.");
  return ((data ?? []) as MessaggioAssistente[]).map((m) => ({ ...m, fonti: m.fonti ?? [], proposte: m.proposte ?? [] }));
}

/** Evento per aprire l'Assistente da qualsiasi pagina con una domanda già scritta (es. dalla pagina Mail). */
export const EVENTO_CHIEDI_ASSISTENTE = "amg:chiedi-assistente";
export function chiediAssistente(testo: string) {
  const t = testo.trim();
  if (!t) return;
  window.dispatchEvent(new CustomEvent<{ testo: string }>(EVENTO_CHIEDI_ASSISTENTE, { detail: { testo: t } }));
}
