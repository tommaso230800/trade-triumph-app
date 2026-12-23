// Regole pure usate dall'Assistente AMG sopra le mail lette dal worker:
// testo indicizzato per la ricerca, etichette di tipo (le 15 classi richieste),
// "da rispondere", estratto attorno alla parola cercata e testo del riepilogo
// giornaliero. Nessun accesso al database: si provano con i test.
// Le etichette si aggiungono alla classificazione del bot SENZA cambiarla
// (classifica.ts decide categoria e azioni nel CRM e resta com'è).

import { senzaAccenti } from "./analisi/date.ts";
import type { Segnale } from "./analisi/classifica.ts";

export type Etichetta =
  | "ordine"
  | "conferma"
  | "proforma"
  | "fattura"
  | "sollecito"
  | "listino"
  | "canvass"
  | "proposta"
  | "variazione_prezzo"
  | "campionatura"
  | "consegna"
  | "appuntamento"
  | "promemoria"
  | "richiesta_cliente"
  | "informativa";

export const ETICHETTE: Record<Etichetta, string> = {
  ordine: "Ordine",
  conferma: "Conferma d'ordine",
  proforma: "Proforma",
  fattura: "Fattura",
  sollecito: "Sollecito di pagamento",
  listino: "Listino",
  canvass: "Canvass",
  proposta: "Proposta commerciale",
  variazione_prezzo: "Variazione di prezzo",
  campionatura: "Campionatura",
  consegna: "Consegna",
  appuntamento: "Appuntamento",
  promemoria: "Promemoria",
  richiesta_cliente: "Richiesta",
  informativa: "Informativa",
};

const norm = (s: string) => senzaAccenti(s.toLowerCase());

/** Testo su cui cercare: intestazioni, corpo e testo letto dagli allegati (massimo ~60.000 caratteri). */
export function testoRicerca(m: { oggetto: string; da: { nome: string | null; email: string }; a: string[]; cc: string[]; testo: string; allegati: { nome: string; testo: string }[] }): string {
  const parti = [
    m.oggetto,
    m.da.nome ?? "",
    m.da.email,
    m.a.join(" "),
    m.cc.join(" "),
    m.testo.slice(0, 30_000),
    ...m.allegati.map((a) => `${a.nome}\n${(a.testo ?? "").slice(0, 8_000)}`),
  ];
  return norm(parti.join("\n")).replace(/[ \t]+/g, " ").slice(0, 60_000);
}

/**
 * Tipo della comunicazione (anche più di uno). Parte dai segnali del bot e
 * aggiunge le classi che il bot non distingue (fattura, variazione di prezzo,
 * consegna, appuntamento, informativa).
 */
export function etichetteMail(input: { categoria: string | null; segnali: Segnale[]; oggetto: string; testo: string; allegati: string[]; scadenza: boolean }): Etichetta[] {
  const out = new Set<Etichetta>();
  const s = new Set(input.segnali);
  const ogg = norm(input.oggetto);
  const corpo = norm(input.testo.slice(0, 20_000));
  const nomi = norm(input.allegati.join(" "));
  const tutto = `${ogg}\n${corpo}\n${nomi}`;
  if (s.has("ordine")) out.add("ordine");
  if (s.has("conferma")) out.add("conferma");
  if (s.has("proforma")) out.add("proforma");
  if (s.has("sollecito")) out.add("sollecito");
  if (s.has("listino") || s.has("catalogo")) out.add("listino");
  if (s.has("canvass")) out.add("canvass");
  if (s.has("proposta")) out.add("proposta");
  if (s.has("campionatura")) out.add("campionatura");
  if (s.has("richiesta") || s.has("prezzo_disponibilita") || s.has("ritiro")) out.add("richiesta_cliente");
  if (!s.has("proforma") && /\bfattur[ae]\b|\binvoice\b|\bnota di credito\b|\bft\.? ?n/.test(`${ogg}\n${nomi}`)) out.add("fattura");
  if (/(variazion|aumento|adeguamento|aggiornamento|revisione|ritocco)\w* (dei |del |di )?(prezz|listin)|nuov[io] prezz|prezzi in vigore dal|aumento listino|price increase/.test(tutto)) out.add("variazione_prezzo");
  if (/\b(ddt|documento di trasporto|bolla|consegna prevista|data di consegna|in consegna|spedizion|spedit[oa]|tracking|corriere|merce in arrivo|consegneremo)\b/.test(tutto)) out.add("consegna");
  if (/\b(appuntamento|incontro|riunione|ci vediamo|fissare (un|una) (incontro|visita|call)|meeting|videochiamata|call alle)\b/.test(`${ogg}\n${corpo}`)) out.add("appuntamento");
  if (input.scadenza && !out.size) out.add("promemoria");
  if (!out.size && (input.categoria === "informativa" || input.categoria === "lavoro")) out.add("informativa");
  return [...out];
}

/** Richiede una risposta: c'è una domanda o una richiesta e non è un avviso automatico. */
export function richiedeRisposta(input: { segnali: Segnale[]; testo: string; mittente: string; caselle: string[]; automatica: boolean }): boolean {
  if (input.automatica) return false;
  if (input.caselle.includes(input.mittente.toLowerCase())) return false;
  if (/no-?reply|noreply|mailer-daemon|notifiche?@|notification/i.test(input.mittente)) return false;
  const s = new Set(input.segnali);
  if (s.has("richiesta") || s.has("prezzo_disponibilita") || s.has("sollecito") || s.has("campionatura") || s.has("ritiro")) return true;
  const corpo = input.testo.slice(0, 6_000);
  return /\?\s*(\n|$)/.test(corpo) && /\b(puoi|potresti|potete|mi (fai|fate|dici|dite) sapere|attendo|resto in attesa|fammi sapere|fatemi sapere|aspetto (tua|vostra|un) (risposta|riscontro))\b/i.test(senzaAccenti(corpo));
}

/** Righe attorno alla prima parola trovata (per mostrare perché la mail è uscita). */
export function estratto(testo: string, parole: string[], max = 220): string | null {
  if (!testo || !parole.length) return null;
  const n = norm(testo);
  let pos = -1;
  for (const p of parole) {
    const i = n.indexOf(norm(p));
    if (i >= 0 && (pos < 0 || i < pos)) pos = i;
  }
  if (pos < 0) return null;
  const da = Math.max(0, pos - Math.floor(max / 3));
  const pezzo = testo.slice(da, da + max).replace(/\s+/g, " ").trim();
  return `${da > 0 ? "…" : ""}${pezzo}${da + max < testo.length ? "…" : ""}`;
}

/** Parole della ricerca (minimo 2 caratteri, senza accenti). */
export function paroleDa(q: string | null | undefined): string[] {
  return norm(q ?? "")
    .split(/[^a-z0-9@._-]+/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 2)
    .slice(0, 8);
}

/** Data e ora correnti in Italia (Europe/Rome), anche con l'ora legale. */
export function oraRoma(d = new Date()): { data: string; ora: string } {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d);
  const v = (t: string) => f.find((p) => p.type === t)?.value ?? "";
  return { data: `${v("year")}-${v("month")}-${v("day")}`, ora: `${v("hour") === "24" ? "00" : v("hour")}:${v("minute")}` };
}

export type ConteggiRiepilogo = {
  importanti: number;
  daRispondere: number;
  confermeAbbinate: number;
  confermeDaAbbinare: number;
  ordiniConDifferenze: number;
  daVerificare: number;
};

/** Testo breve della notifica mattutina: solo numeri reali, nulla se non c'è niente da fare. */
export function testoRiepilogo(c: ConteggiRiepilogo): { titolo: string; testo: string } | null {
  const parti: string[] = [];
  const n = (v: number, s: string, p: string) => `${v} ${v === 1 ? s : p}`;
  if (c.daRispondere) parti.push(n(c.daRispondere, "email a cui rispondere", "email a cui rispondere"));
  if (c.importanti) parti.push(n(c.importanti, "email importante", "email importanti"));
  if (c.confermeDaAbbinare) parti.push(n(c.confermeDaAbbinare, "conferma da abbinare", "conferme da abbinare"));
  if (c.ordiniConDifferenze) parti.push(n(c.ordiniConDifferenze, "ordine con differenze", "ordini con differenze"));
  if (c.confermeAbbinate) parti.push(n(c.confermeAbbinate, "conferma abbinata da sola", "conferme abbinate da sole"));
  if (c.daVerificare) parti.push(n(c.daVerificare, "mail da verificare", "mail da verificare"));
  if (!parti.length) return null;
  return { titolo: "Assistente AMG · riepilogo di oggi", testo: `${parti.join(", ")}. Apri per promemoria, scadenze e clienti da richiamare.`.slice(0, 240) };
}

/** Conteggi del CRM calcolati dal database (assistente_quadro_dati, 0062). null = N/D. */
export type Quadro = Partial<Record<"ordini_nuovi" | "ordini_da_inviare" | "ordini_da_verificare" | "appuntamenti_oggi" | "promemoria_oggi" | "promemoria_scaduti" | "fatture_scadute" | "fatture_scadute_importo" | "clienti_fermi" | "riordini_in_ritardo", number | null>>;
export type TipoLavoro = "riepilogo" | "mail_senza_risposta" | "conferme" | "clienti_fermi";
export type EsitoLavoro = { titolo: string | null; testo: string; dettaglio: string; link: string };

const euro = (v: number) => `${Math.floor(Math.abs(v)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${Math.round((Math.abs(v) % 1) * 100).toString().padStart(2, "0")} €`;

/**
 * Testo di un'automazione: solo conteggi reali. titolo null = niente da dire,
 * nessuna notifica. Le voci escluse nelle impostazioni non compaiono.
 */
export function testoLavoro(tipo: TipoLavoro, mail: ConteggiRiepilogo, q: Quadro, escludi: string[] = []): EsitoLavoro {
  const n = (v: number | null | undefined, uno: string, tanti: string) => (v ? `${v} ${v === 1 ? uno : tanti}` : "");
  const chiudi = (titolo: string, sezioni: [string, string[]][], link: string): EsitoLavoro => {
    const piene = sezioni.map(([s, v]) => [s, v.filter(Boolean)] as const).filter(([, v]) => v.length);
    if (!piene.length) return { titolo: null, testo: "", dettaglio: "Niente da segnalare.", link };
    return { titolo, testo: piene.flatMap(([, v]) => v).join(", ").slice(0, 240), dettaglio: piene.map(([s, v]) => `${s}: ${v.join(", ")}`).join("\n"), link };
  };
  const conferme = [n(mail.confermeDaAbbinare, "conferma da abbinare", "conferme da abbinare"), n(mail.ordiniConDifferenze, "ordine con differenze", "ordini con differenze"), n(mail.daVerificare, "mail da verificare", "mail da verificare")];
  const clienti = [n(q.riordini_in_ritardo, "cliente in ritardo sul riordino", "clienti in ritardo sul riordino"), n(q.clienti_fermi, "cliente fermo da oltre 60 giorni", "clienti fermi da oltre 60 giorni")];
  if (tipo === "mail_senza_risposta") return chiudi("Mail senza risposta", [["Mail", [n(mail.daRispondere, "email aspetta una risposta", "email aspettano una risposta")]]], "/assistente?vista=attivita");
  if (tipo === "conferme") return chiudi("Conferme da verificare", [["Conferme", [...conferme, n(q.ordini_da_verificare, "ordine inviato senza conferma", "ordini inviati senza conferma")]]], "/assistente?vista=attivita");
  if (tipo === "clienti_fermi") return chiudi("Clienti da ricontattare", [["Clienti", clienti]], "/riordino");
  const voci: [string, string, string[]][] = [
    ["agenda", "Agenda", [n(q.appuntamenti_oggi, "appuntamento oggi", "appuntamenti oggi"), n(q.promemoria_oggi, "promemoria oggi", "promemoria oggi"), n(q.promemoria_scaduti, "promemoria scaduto", "promemoria scaduti")]],
    ["mail", "Mail", [n(mail.daRispondere, "email a cui rispondere", "email a cui rispondere"), n(mail.importanti, "email importante", "email importanti")]],
    ["conferme", "Conferme", [...conferme, n(mail.confermeAbbinate, "conferma abbinata", "conferme abbinate")]],
    ["ordini", "Ordini", [n(q.ordini_nuovi, "ordine nuovo", "ordini nuovi"), n(q.ordini_da_inviare, "ordine da inviare", "ordini da inviare"), n(q.ordini_da_verificare, "ordine senza conferma", "ordini senza conferma")]],
    ["scadenze", "Scadenze", [q.fatture_scadute ? `${n(q.fatture_scadute, "fattura scaduta", "fatture scadute")}${q.fatture_scadute_importo != null ? ` (${euro(q.fatture_scadute_importo)})` : ""}` : ""]],
    ["clienti", "Clienti", clienti],
  ];
  return chiudi("Riepilogo di oggi", voci.filter(([id]) => !escludi.includes(id)).map(([, s, v]) => [s, v]), "/assistente?vista=attivita");
}

/** Campi di ricerca salvati sul messaggio al momento dell'elaborazione (mai per posta personale o pubblicità). */
export function datiRicerca(
  msg: { oggetto: string; da: { nome: string | null; email: string }; a: string[]; cc: string[]; testo: string; intestazioni: Record<string, string>; allegati: { nome: string; testo: string }[] },
  an: { categoria: string; segnali: Segnale[]; scadenza: unknown; mittenteEffettivo: string | null; mittente: string },
  caselle: string[],
): { testo: string | null; etichette: string[]; daRispondere: boolean } {
  if (an.categoria === "personale" || an.categoria === "pubblicita") return { testo: null, etichette: [], daRispondere: false };
  const intest = Object.fromEntries(Object.entries(msg.intestazioni).map(([k, v]) => [k.toLowerCase(), String(v)]));
  const automatica = /auto-replied|auto-generated/i.test(intest["auto-submitted"] ?? "") || /bulk|list|junk/i.test(intest["precedence"] ?? "") || !!intest["x-autoreply"];
  return {
    testo: testoRicerca(msg),
    etichette: etichetteMail({ categoria: an.categoria, segnali: an.segnali, oggetto: msg.oggetto, testo: msg.testo, allegati: msg.allegati.map((a) => a.nome), scadenza: !!an.scadenza }),
    daRispondere: richiedeRisposta({ segnali: an.segnali, testo: msg.testo, mittente: msg.da.email, caselle, automatica }),
  };
}
