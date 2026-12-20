// Assistente AMG — regole pure condivise fra la funzione assistente-amg e i
// test dell'app: calendario in ora italiana, validazione delle azioni proposte
// dal modello, riassunto delle proposte per la cronologia.
// Il modello PROPONE soltanto: qui si scartano proposte malformate o
// impossibili (date passate, indirizzi non validi, id inesistenti nel
// formato). Le stesse regole si ripetono al momento dell'esecuzione.

export type TipoProposta = "promemoria" | "email" | "memoria" | "abbina_conferma" | "conferma_invio";
export type StatoProposta = "proposta" | "in_corso" | "eseguita" | "errore" | "incerta" | "annullata" | "sostituita";

export type DatiPromemoria = { titolo: string; descrizione: string | null; data: string; ora: string; priorita: "alta" | "media" | "bassa"; cliente_id: string | null; azienda_id: string | null };
export type DatiEmail = { modo: "nuova" | "risposta" | "inoltro"; mail_id: string | null; casella: "personale" | "agenzia"; a: string[]; cc: string[]; oggetto: string; corpo: string; allegati: number[]; sostituisce: string | null };
export type DatiMemoria = { tipo: "preferenza" | "stile_email" | "correzione" | "fatto"; testo: string };
export type DatiAbbina = { mail_id: string; ordine_id: string };
export type DatiConfermaInvio = { proposta_id: string };

export type Proposta =
  | { id: string; tipo: "promemoria"; stato: StatoProposta; dati: DatiPromemoria; esito?: Record<string, unknown> | null }
  | { id: string; tipo: "email"; stato: StatoProposta; dati: DatiEmail; esito?: Record<string, unknown> | null }
  | { id: string; tipo: "memoria"; stato: StatoProposta; dati: DatiMemoria; esito?: Record<string, unknown> | null }
  | { id: string; tipo: "abbina_conferma"; stato: StatoProposta; dati: DatiAbbina; esito?: Record<string, unknown> | null }
  | { id: string; tipo: "conferma_invio"; stato: StatoProposta; dati: DatiConfermaInvio; esito?: Record<string, unknown> | null };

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
export function normalizzaProposte(raw: unknown, opz: { oggi: string; ora: string; conMail: boolean }, nuovoId: () => string = () => crypto.randomUUID()): { proposte: Proposta[]; scartate: string[] } {
  const proposte: Proposta[] = [];
  const scartate: string[] = [];
  for (const p of (Array.isArray(raw) ? raw : []).slice(0, 6) as Record<string, unknown>[]) {
    const tipo = p?.tipo;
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
      proposte.push({ id: nuovoId(), tipo, stato: "proposta", dati: { tipo: mt, testo: t } });
    } else if (tipo === "abbina_conferma") {
      const mailId = typeof p.mail_id === "string" && /^\d{1,18}$/.test(p.mail_id.trim()) ? p.mail_id.trim() : null;
      const ordine = idOpz(p.ordine_id);
      if (!opz.conMail || !mailId || !ordine) { scartate.push("abbinamento conferma: servono mail e ordine"); continue; }
      proposte.push({ id: nuovoId(), tipo, stato: "proposta", dati: { mail_id: mailId, ordine_id: ordine } });
    } else if (tipo === "conferma_invio") {
      const pid = idOpz(p.proposta_id);
      if (!pid) { scartate.push("invio: non trovo la bozza da inviare"); continue; }
      proposte.push({ id: nuovoId(), tipo, stato: "proposta", dati: { proposta_id: pid } });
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
      default:
        return "";
    }
  });
  return `\n[Azioni proposte in questo messaggio]\n${righe.filter(Boolean).join("\n")}`;
}
