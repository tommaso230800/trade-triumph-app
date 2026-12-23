// Assistente AMG — regole pure condivise fra la funzione assistente-amg e i
// test dell'app: calendario in ora italiana, validazione delle azioni proposte
// dal modello, riassunto delle proposte per la cronologia.
// Il modello PROPONE soltanto: qui si scartano proposte malformate o
// impossibili (date passate, indirizzi non validi, id inesistenti nel
// formato). Le stesse regole si ripetono al momento dell'esecuzione.

import type { Permesso } from "./assistenteTipi.ts";

export type TipoProposta = "promemoria" | "email" | "memoria" | "abbina_conferma" | "conferma_invio" | "nota" | "appuntamento" | "promemoria_fatto" | "dimentica" | "ordine" | "cliente";
export type StatoProposta = "proposta" | "in_corso" | "eseguita" | "errore" | "incerta" | "annullata" | "sostituita";

export type DatiPromemoria = { titolo: string; descrizione: string | null; data: string; ora: string; priorita: "alta" | "media" | "bassa"; cliente_id: string | null; azienda_id: string | null };
export type DatiEmail = { modo: "nuova" | "risposta" | "inoltro"; mail_id: string | null; casella: "personale" | "agenzia"; a: string[]; cc: string[]; oggetto: string; corpo: string; allegati: number[]; sostituisce: string | null };
export type DatiMemoria = { tipo: "preferenza" | "stile_email" | "correzione" | "fatto"; testo: string; ambito?: "personale" | "commerciale"; cliente_id?: string | null; azienda_id?: string | null };
export type DatiNota = { cliente_id: string; cliente_nome?: string; testo: string; categoria: "general" | "payment" | "objections" | "preferences" };
export type DatiAppuntamento = { titolo: string; descrizione: string | null; data: string; ora: string | null; luogo: string | null; cliente_id: string | null; cliente_nome?: string };
export type DatiPromemoriaFatto = { promemoria_id: string; titolo: string };
export type DatiDimentica = { memoria_id: string; testo: string };
/** Ordine PREPARATO: si apre nel modulo Nuovo ordine, che applica prezzi e controlli. Mai salvato da qui. */
export type DatiOrdine = { cliente_id: string; cliente_nome?: string; azienda_id: string; azienda_nome?: string; note: string | null; righe: { prodotto_id: string; nome?: string; cartoni: number; pezzi: number; omaggio: boolean }[] };
/** Cliente PREPARATO: si apre nel modulo Nuovo cliente già compilato. */
export type DatiCliente = { nome: string; citta: string | null; indirizzo: string | null; telefono: string | null; email: string | null };
export type DatiAbbina = { mail_id: string; ordine_id: string };
export type DatiConfermaInvio = { proposta_id: string };

export type Proposta =
  | { id: string; tipo: "promemoria"; stato: StatoProposta; dati: DatiPromemoria; esito?: Record<string, unknown> | null }
  | { id: string; tipo: "email"; stato: StatoProposta; dati: DatiEmail; esito?: Record<string, unknown> | null }
  | { id: string; tipo: "memoria"; stato: StatoProposta; dati: DatiMemoria; esito?: Record<string, unknown> | null }
  | { id: string; tipo: "abbina_conferma"; stato: StatoProposta; dati: DatiAbbina; esito?: Record<string, unknown> | null }
  | { id: string; tipo: "conferma_invio"; stato: StatoProposta; dati: DatiConfermaInvio; esito?: Record<string, unknown> | null }
  | { id: string; tipo: "nota"; stato: StatoProposta; dati: DatiNota; esito?: Record<string, unknown> | null }
  | { id: string; tipo: "appuntamento"; stato: StatoProposta; dati: DatiAppuntamento; esito?: Record<string, unknown> | null }
  | { id: string; tipo: "promemoria_fatto"; stato: StatoProposta; dati: DatiPromemoriaFatto; esito?: Record<string, unknown> | null }
  | { id: string; tipo: "dimentica"; stato: StatoProposta; dati: DatiDimentica; esito?: Record<string, unknown> | null }
  | { id: string; tipo: "ordine"; stato: StatoProposta; dati: DatiOrdine; esito?: Record<string, unknown> | null }
  | { id: string; tipo: "cliente"; stato: StatoProposta; dati: DatiCliente; esito?: Record<string, unknown> | null };

/** Permesso richiesto da ogni azione (memoria: solo conferma dell'utente). */
export const PERMESSO_AZIONE: Partial<Record<TipoProposta, Permesso>> = {
  email: "creazione_bozze", conferma_invio: "invio_email", abbina_conferma: "abbinamento_conferme", promemoria: "promemoria", appuntamento: "promemoria",
  promemoria_fatto: "promemoria", nota: "note", ordine: "creazione_ordini", cliente: "creazione_clienti",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>(),;:"[\]]+@[^\s@<>(),;:"[\]]+\.[a-z]{2,}$/i;
const GIORNI = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];

export const emailValida = (v: unknown): v is string => typeof v === "string" && v.length <= 254 && EMAIL.test(v.trim());

/** Data e ora correnti in Italia e i prossimi 21 giorni con il nome del giorno. */
export function calendarioRoma(now = new Date()) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now);
  const v = (t: string) => f.find((p) => p.type === t)?.value ?? "";
  const oggi = `${v("year")}-${v("month")}-${v("day")}`;
  const ora = `${v("hour") === "24" ? "00" : v("hour")}:${v("minute")}`;
  const base = new Date(`${oggi}T12:00:00Z`);
  const giorni: string[] = [];
  for (let i = 0; i < 22; i++) {
    const d = new Date(base.getTime() + i * 86_400_000);
    giorni.push(`${d.toISOString().slice(0, 10)} ${GIORNI[d.getUTCDay()]}${i === 0 ? " (oggi)" : i === 1 ? " (domani)" : ""}`);
  }
  return { oggi, ora, giorno: GIORNI[base.getUTCDay()], giorni };
}

/** Istante UTC (ISO) di una data e ora italiane, con l'ora legale corretta. */
export function istanteRoma(data: string, ora: string): string {
  const [y, m, d] = data.split("-").map(Number);
  const [hh, mm] = ora.split(":").map(Number);
  // Primo tentativo come se fosse UTC, poi si corregge con lo scarto reale di Roma in quell'istante.
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const scarto = (t: number) => {
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(t));
    const g = (k: string) => Number(p.find((x) => x.type === k)?.value);
    return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour") === 24 ? 0 : g("hour"), g("minute")) - t;
  };
  let t = guess - scarto(guess);
  t = guess - scarto(t);
  return new Date(t).toISOString();
}

const testo = (v: unknown, max: number) => (typeof v === "string" ? v.split(String.fromCharCode(0)).join("").trim().slice(0, max) : "");
const unaRiga = (v: unknown, max: number) => testo(v, max).replace(/[\r\n]+/g, " ");
/** Quantità intera fra 0 e 100.000: tutto il resto vale 0 e scarta la riga. */
const intero = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 100_000 ? v : 0);
const idOpz = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : null);

function dataValida(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

function indirizzi(v: unknown, max = 20): { ok: string[]; ko: string[] } {
  const lista = Array.isArray(v) ? v : [];
  const ok: string[] = [];
  const ko: string[] = [];
  for (const x of lista.slice(0, max)) {
    const e = typeof x === "string" ? x.trim().toLowerCase() : "";
    if (emailValida(e)) {
      if (!ok.includes(e)) ok.push(e);
    } else if (e) ko.push(e);
  }
  return { ok, ko };
}

/** Valida e normalizza le proposte del modello; restituisce anche il motivo di quelle scartate. */
export function normalizzaProposte(raw: unknown, opz: { oggi: string; ora: string; conMail: boolean; consentita?: (tipo: TipoProposta) => boolean }, nuovoId: () => string = () => crypto.randomUUID()): { proposte: Proposta[]; scartate: string[] } {
  const proposte: Proposta[] = [];
  const scartate: string[] = [];
  for (const p of (Array.isArray(raw) ? raw : []).slice(0, 6) as Record<string, unknown>[]) {
    const tipo = p?.tipo;
    if (opz.consentita && typeof tipo === "string" && !opz.consentita(tipo as TipoProposta)) {
      scartate.push(`${tipo.replace(/_/g, " ")}: non autorizzato (Impostazioni → Assistente)`);
      continue;
    }
    if (tipo === "promemoria") {
      const titolo = unaRiga(p.titolo, 200);
      const data = testo(p.data, 10);
      const ora = /^([01]\d|2[0-3]):[0-5]\d$/.test(testo(p.ora, 5)) ? testo(p.ora, 5) : "09:00";
      if (titolo.length < 2) { scartate.push("promemoria senza titolo"); continue; }
      if (!dataValida(data)) { scartate.push(`promemoria "${titolo}": data non valida`); continue; }
      if (data < opz.oggi || (data === opz.oggi && ora < opz.ora)) { scartate.push(`promemoria "${titolo}": data o ora già passata`); continue; }
      const priorita = p.priorita === "alta" || p.priorita === "bassa" ? p.priorita : "media";
      proposte.push({ id: nuovoId(), tipo, stato: "proposta", dati: { titolo, descrizione: testo(p.descrizione, 1000) || null, data, ora, priorita, cliente_id: idOpz(p.cliente_id), azienda_id: idOpz(p.azienda_id) } });
    } else if (tipo === "email") {
      if (!opz.conMail && p.modo !== "nuova") { scartate.push("email: servizio mail non disponibile"); continue; }
      const modo = p.modo === "risposta" || p.modo === "inoltro" ? p.modo : "nuova";
      const mailId = typeof p.mail_id === "string" && /^\d{1,18}$/.test(p.mail_id.trim()) ? p.mail_id.trim() : null;
      if (modo !== "nuova" && !mailId) { scartate.push(`email (${modo}): manca la mail di partenza`); continue; }
      const a = indirizzi(p.a);
      const cc = indirizzi(p.cc);
      if (a.ko.length || cc.ko.length) { scartate.push(`email: indirizzi non validi (${[...a.ko, ...cc.ko].join(", ")})`); continue; }
      if (modo !== "risposta" && !a.ok.length) { scartate.push("email: manca il destinatario"); continue; }
      const corpo = testo(p.corpo, 20000);
      if (corpo.length < 2) { scartate.push("email: testo vuoto"); continue; }
      const oggetto = unaRiga(p.oggetto, 300);
      if (modo === "nuova" && !oggetto) { scartate.push("email: manca l'oggetto"); continue; }
      const allegati = (Array.isArray(p.allegati) ? p.allegati : []).map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x < 60).slice(0, 10);
      proposte.push({ id: nuovoId(), tipo, stato: "proposta", dati: { modo, mail_id: mailId, casella: p.casella === "agenzia" ? "agenzia" : "personale", a: a.ok, cc: cc.ok.filter((x) => !a.ok.includes(x)), oggetto, corpo, allegati: [...new Set(allegati)], sostituisce: idOpz(p.sostituisce) } });
    } else if (tipo === "memoria") {
      const t = unaRiga(p.testo, 500);
      if (t.length < 3) { scartate.push("memoria vuota"); continue; }
      const mt = ["preferenza", "stile_email", "correzione", "fatto"].includes(String(p.memoria_tipo)) ? (p.memoria_tipo as DatiMemoria["tipo"]) : "preferenza";
      proposte.push({ id: nuovoId(), tipo, stato: "proposta", dati: { tipo: mt, testo: t, ambito: p.ambito === "commerciale" ? "commerciale" : "personale", cliente_id: idOpz(p.cliente_id), azienda_id: idOpz(p.azienda_id) } });
    } else if (tipo === "abbina_conferma") {
      const mailId = typeof p.mail_id === "string" && /^\d{1,18}$/.test(p.mail_id.trim()) ? p.mail_id.trim() : null;
      const ordine = idOpz(p.ordine_id);
      if (!opz.conMail || !mailId || !ordine) { scartate.push("abbinamento conferma: servono mail e ordine"); continue; }
      proposte.push({ id: nuovoId(), tipo, stato: "proposta", dati: { mail_id: mailId, ordine_id: ordine } });
    } else if (tipo === "conferma_invio") {
      const pid = idOpz(p.proposta_id);
      if (!pid) { scartate.push("invio: non trovo la bozza da inviare"); continue; }
      proposte.push({ id: nuovoId(), tipo, stato: "proposta", dati: { proposta_id: pid } });
    } else if (tipo === "nota") {
      const t = testo(p.testo, 2000), cl = idOpz(p.cliente_id);
      if (!cl || t.length < 2) { scartate.push("nota: servono cliente e testo"); continue; }
      const cat = ["general", "payment", "objections", "preferences"].includes(String(p.categoria)) ? (p.categoria as DatiNota["categoria"]) : "general";
      proposte.push({ id: nuovoId(), tipo, stato: "proposta", dati: { cliente_id: cl, testo: t, categoria: cat } });
    } else if (tipo === "appuntamento") {
      const titolo = unaRiga(p.titolo, 200), data = testo(p.data, 10);
      const ora = /^([01]\d|2[0-3]):[0-5]\d$/.test(testo(p.ora, 5)) ? testo(p.ora, 5) : null;
      if (titolo.length < 2) { scartate.push("appuntamento senza titolo"); continue; }
      if (!dataValida(data) || data < opz.oggi || (data === opz.oggi && ora && ora < opz.ora)) { scartate.push(`appuntamento "${titolo}": data non valida o già passata`); continue; }
      proposte.push({ id: nuovoId(), tipo, stato: "proposta", dati: { titolo, descrizione: testo(p.descrizione, 1000) || null, data, ora, luogo: unaRiga(p.luogo, 200) || null, cliente_id: idOpz(p.cliente_id) } });
    } else if (tipo === "promemoria_fatto") {
      const pid = idOpz(p.promemoria_id);
      if (!pid) { scartate.push("promemoria fatto: manca il promemoria"); continue; }
      proposte.push({ id: nuovoId(), tipo, stato: "proposta", dati: { promemoria_id: pid, titolo: unaRiga(p.titolo, 200) } });
    } else if (tipo === "dimentica") {
      const mid = idOpz(p.memoria_id);
      if (!mid) { scartate.push("dimentica: non trovo la memoria"); continue; }
      proposte.push({ id: nuovoId(), tipo, stato: "proposta", dati: { memoria_id: mid, testo: unaRiga(p.testo, 500) } });
    } else if (tipo === "ordine") {
      const cl = idOpz(p.cliente_id), az = idOpz(p.azienda_id);
      const righe = (Array.isArray(p.righe) ? p.righe : []).slice(0, 60).map((r: Record<string, unknown>) => ({ prodotto_id: idOpz(r?.prodotto_id), cartoni: intero(r?.cartoni), pezzi: intero(r?.pezzi), omaggio: r?.omaggio === true }));
      if (!cl || !az) { scartate.push("ordine: servono cliente e azienda"); continue; }
      const buone = righe.filter((r): r is DatiOrdine["righe"][number] => !!r.prodotto_id && r.cartoni + r.pezzi > 0);
      if (!buone.length || buone.length < righe.length) { scartate.push("ordine: ogni riga deve avere un prodotto del catalogo e una quantità"); continue; }
      proposte.push({ id: nuovoId(), tipo, stato: "proposta", dati: { cliente_id: cl, azienda_id: az, note: testo(p.descrizione, 1000) || null, righe: buone } });
    } else if (tipo === "cliente") {
      const nome = unaRiga(p.titolo, 200);
      if (nome.length < 2) { scartate.push("nuovo cliente: manca il nome"); continue; }
      const email = testo(p.email, 254).toLowerCase();
      proposte.push({ id: nuovoId(), tipo, stato: "proposta", dati: { nome, citta: unaRiga(p.citta, 100) || null, indirizzo: unaRiga(p.luogo, 200) || null, telefono: unaRiga(p.telefono, 40) || null, email: emailValida(email) ? email : null } });
    }
  }
  return { proposte, scartate };
}

const STATI: Record<StatoProposta, string> = { proposta: "in attesa di conferma", in_corso: "in corso", eseguita: "ESEGUITA", errore: "non riuscita", incerta: "esito da verificare", annullata: "annullata", sostituita: "sostituita" };

/** Proposte di un messaggio precedente, in testo, perché il modello possa riferirsi a esse (id, contenuto, stato). */
export function testoProposta(lista: Proposta[]): string {
  if (!Array.isArray(lista) || !lista.length) return "";
  const righe = lista.map((p) => {
    const st = STATI[p.stato] ?? p.stato;
    switch (p.tipo) {
      case "email":
        return `- bozza email id ${p.id} [${st}] ${p.dati.modo}${p.dati.mail_id ? ` alla mail ${p.dati.mail_id}` : ""} · casella ${p.dati.casella} · a: ${p.dati.a.join(", ") || "(mittente originale)"}${p.dati.cc.length ? ` · cc: ${p.dati.cc.join(", ")}` : ""} · oggetto: ${p.dati.oggetto || "(Re: originale)"}\n  testo: ${p.dati.corpo.slice(0, 1200)}`;
      case "promemoria":
        return `- promemoria id ${p.id} [${st}] "${p.dati.titolo}" ${p.dati.data} ${p.dati.ora}`;
      case "memoria":
        return `- memoria id ${p.id} [${st}] ${p.dati.testo}`;
      case "abbina_conferma":
        return `- abbinamento id ${p.id} [${st}] mail ${p.dati.mail_id} → ordine ${p.dati.ordine_id}`;
      case "conferma_invio":
        return `- conferma invio della bozza ${p.dati.proposta_id} [${st}]`;
      case "nota":
        return `- nota id ${p.id} [${st}] per ${p.dati.cliente_nome ?? p.dati.cliente_id}: ${p.dati.testo.slice(0, 200)}`;
      case "appuntamento":
        return `- appuntamento id ${p.id} [${st}] "${p.dati.titolo}" ${p.dati.data}${p.dati.ora ? ` ${p.dati.ora}` : ""}`;
      case "promemoria_fatto":
        return `- promemoria da segnare fatto ${p.dati.promemoria_id} [${st}] ${p.dati.titolo}`;
      case "dimentica":
        return `- memoria da dimenticare [${st}] ${p.dati.testo}`;
      case "ordine":
        return `- ordine preparato id ${p.id} [${st}] ${p.dati.cliente_nome ?? p.dati.cliente_id} · ${p.dati.azienda_nome ?? p.dati.azienda_id}: ${p.dati.righe.map((r) => `${r.cartoni} ct${r.pezzi ? ` + ${r.pezzi} pz` : ""} ${r.nome ?? r.prodotto_id}`).join("; ")}`;
      case "cliente":
        return `- nuovo cliente preparato [${st}] ${p.dati.nome}`;
      default:
        return "";
    }
  });
  return `\n[Azioni proposte in questo messaggio]\n${righe.filter(Boolean).join("\n")}`;
}
