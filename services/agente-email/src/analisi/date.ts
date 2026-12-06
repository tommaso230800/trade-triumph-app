// Date commerciali e scadenze, sempre nel fuso Europe/Rome.
// "domani", "venerdì", "la settimana prossima" si leggono rispetto al momento
// di ricezione della mail, non al momento in cui il worker la elabora.

export const FUSO = "Europe/Rome";

const fmtYmd = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" });
const fmtOffset = new Intl.DateTimeFormat("en-US", { timeZone: FUSO, timeZoneName: "shortOffset", hour: "2-digit" });

/** Giorno di calendario a Roma (YYYY-MM-DD) di un istante. */
export function ymdRoma(d: Date): string {
  return fmtYmd.format(d);
}

export function aggiungiGiorni(ymd: string, n: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** 1 = lunedì … 7 = domenica. */
export function giornoSettimana(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  const g = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return g === 0 ? 7 : g;
}

export function lunediDi(ymd: string): string {
  return aggiungiGiorni(ymd, 1 - giornoSettimana(ymd));
}

function offsetMinuti(istante: Date): number {
  const part = fmtOffset.formatToParts(istante).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(part);
  if (!m) return 0;
  const v = Number(m[2]) * 60 + Number(m[3] ?? 0);
  return m[1] === "-" ? -v : v;
}

/** Istante UTC corrispondente a giorno+ora di Roma (gestisce l'ora legale). */
export function istanteRoma(ymd: string, hhmm = "09:00"): Date {
  const [y, mo, d] = ymd.split("-").map(Number);
  const [h, mi] = hhmm.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let t = new Date(guess - offsetMinuti(new Date(guess)) * 60_000);
  // Seconda passata: vicino al cambio d'ora l'offset del risultato può differire.
  t = new Date(guess - offsetMinuti(t) * 60_000);
  return t;
}

const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const GIORNI: Record<string, number> = { lunedi: 1, martedi: 2, mercoledi: 3, giovedi: 4, venerdi: 5, sabato: 6, domenica: 7 };

export function senzaAccenti(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function valida(y: number, m: number, d: number): string | null {
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCMonth() !== m - 1) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Data scritta nel documento: 02/12/2026, 2-12-26, 2.12.2026, 2 dicembre 2026. */
export function leggiData(testo: string, riferimento?: string): string | null {
  const t = senzaAccenti(testo.toLowerCase());
  let m = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/.exec(t);
  if (m) {
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    return valida(y, Number(m[2]), Number(m[1]));
  }
  m = new RegExp(`\\b(\\d{1,2})\\s+(${MESI.join("|")})(?:\\s+(\\d{4}))?\\b`).exec(t);
  if (m) {
    const anno = m[3] ? Number(m[3]) : Number((riferimento ?? ymdRoma(new Date())).slice(0, 4));
    return valida(anno, MESI.indexOf(m[2]) + 1, Number(m[1]));
  }
  return null;
}

export type Scadenza =
  | { tipo: "giorno"; dal: string; al: string; ora: string | null; frase: string }
  | { tipo: "settimana"; dal: string; al: string; ora: null; frase: string }
  | { tipo: "nessuna" };

// Frasi che parlano di consegne o decorrenze: hanno un significato proprio e
// non sono la scadenza della richiesta.
const NON_SCADENZA = /\b(consegn\w*|decorr\w*|in vigore|validit\w*|valid[oi] dal|a partire dal|spedizion\w*|arrivo merce|data ordine|del \d{1,2}[/.-]\d{1,2})/;
// …salvo quando la frase chiede esplicitamente di fare qualcosa: "verificare l'indirizzo di
// consegna entro venerdì" è una richiesta con scadenza, non una data di consegna.
const RICHIESTA = /\b(vi chiediamo|vi preghiamo|si prega|ti chiedo|vi chiedo|(verific|controll|conferm|invi|mand|comunic|segnal)(are|arci|ate|aci)|rispondere|rispondete|fateci sapere|farci sapere)\b/;

function prossimoGiorno(oggi: string, giorno: number): string {
  const g = giornoSettimana(oggi);
  let diff = giorno - g;
  if (diff <= 0) diff += 7;
  return aggiungiGiorni(oggi, diff);
}

function oraIn(frase: string): string | null {
  const m = /\b(?:alle|ore|entro le)\s+(\d{1,2})(?:[:.](\d{2}))?\b/.exec(frase);
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2] ?? 0);
  if (h > 23 || mi > 59) return null;
  return `${pad(h)}:${pad(mi)}`;
}

/**
 * Scadenza di una richiesta nel testo. Considera solo frasi che contengono
 * un'espressione di tempo e non parlano di consegna/decorrenza.
 */
export function leggiScadenza(testo: string, ricevuta: Date): Scadenza {
  const oggi = ymdRoma(ricevuta);
  const frasi = senzaAccenti(testo.toLowerCase())
    .split(/(?<=[.!?\n])\s+|\n+/)
    .map((f) => f.trim())
    .filter(Boolean);
  for (const frase of frasi) {
    if (NON_SCADENZA.test(frase) && !RICHIESTA.test(frase)) continue;
    const ora = oraIn(frase);
    const giorno = (ymd: string): Scadenza => ({ tipo: "giorno", dal: ymd, al: ymd, ora, frase });
    if (/\b(la |nella |in )?settimana prossima\b|\bprossima settimana\b/.test(frase)) {
      const lun = aggiungiGiorni(lunediDi(oggi), 7);
      return { tipo: "settimana", dal: lun, al: aggiungiGiorni(lun, 6), ora: null, frase };
    }
    if (/\b(entro|in) (questa )?settimana\b|\bentro la settimana\b/.test(frase)) {
      const lun = lunediDi(oggi);
      return { tipo: "settimana", dal: oggi, al: aggiungiGiorni(lun, 6), ora: null, frase };
    }
    if (/\bentro fine settimana\b|\bfine settimana\b/.test(frase)) {
      const ven = aggiungiGiorni(lunediDi(oggi), 4);
      return giorno(ven < oggi ? oggi : ven);
    }
    if (/\bdopodomani\b/.test(frase)) return giorno(aggiungiGiorni(oggi, 2));
    if (/\bdomani\b/.test(frase)) return giorno(aggiungiGiorni(oggi, 1));
    if (/\b(oggi|in giornata|entro stasera|stasera)\b/.test(frase)) return giorno(oggi);
    if (/\bfine mese\b/.test(frase)) {
      const [y, m] = oggi.split("-").map(Number);
      return giorno(new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10));
    }
    const tra = /\b(?:tra|fra) (\d{1,2}|una|due|tre) (giorni|settimana|settimane)\b/.exec(frase);
    if (tra) {
      const n = { una: 1, due: 2, tre: 3 }[tra[1] as "una"] ?? Number(tra[1]);
      return giorno(aggiungiGiorni(oggi, tra[2].startsWith("sett") ? n * 7 : n));
    }
    const gs = new RegExp(`\\b(${Object.keys(GIORNI).join("|")})\\b`).exec(frase);
    if (gs) return giorno(prossimoGiorno(oggi, GIORNI[gs[1]]));
    if (/\bentro\b|\bper il\b|\bentro il\b|\bscade\b|\bscadenza\b/.test(frase)) {
      const d = leggiData(frase, oggi);
      if (d) return giorno(d);
      const solo = /\b(?:entro il|per il|il)\s+(\d{1,2})\b(?!\s*[/.-]|\s+(?:cartoni|pezzi|ct|pz|%))/.exec(frase);
      if (solo) {
        const [y, m] = oggi.split("-").map(Number);
        const dd = Number(solo[1]);
        let c = valida(y, m, dd);
        if (c && c < oggi) c = m === 12 ? valida(y + 1, 1, dd) : valida(y, m + 1, dd);
        if (c) return giorno(c);
      }
    }
  }
  return { tipo: "nessuna" };
}

export type PreferenzeRichiamo = { ora: string; anticipoGiorni: number };

/**
 * Momento del richiamo (notifica) distinto dalla scadenza dichiarata.
 * Settimana → lunedì della settimana all'ora preferita. Giorno → quel giorno
 * meno l'anticipo. Mai nel passato rispetto alla ricezione.
 */
export function momentoRichiamo(s: Scadenza, ricevuta: Date, pref: PreferenzeRichiamo): { istante: Date; senzaScadenza: boolean } {
  if (s.tipo === "nessuna") return { istante: ricevuta, senzaScadenza: true };
  const giorno = s.tipo === "settimana" ? s.dal : aggiungiGiorni(s.dal, -Math.max(0, pref.anticipoGiorni));
  const ora = s.tipo === "giorno" && s.ora && pref.anticipoGiorni === 0 ? s.ora : pref.ora;
  let t = istanteRoma(giorno, ora);
  if (t.getTime() <= ricevuta.getTime()) {
    // Scadenza oggi già superata come ora: richiamo subito dopo la ricezione (al quarto d'ora successivo).
    const q = 15 * 60_000;
    t = new Date(Math.ceil((ricevuta.getTime() + 60_000) / q) * q);
  }
  return { istante: t, senzaScadenza: false };
}

const fmtLungo = new Intl.DateTimeFormat("it-IT", { timeZone: "UTC", day: "numeric", month: "long" });
const fmtGiorno = new Intl.DateTimeFormat("it-IT", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });

export function etichettaScadenza(s: Scadenza): string {
  if (s.tipo === "nessuna") return "Senza scadenza";
  const d = new Date(`${s.dal}T00:00:00Z`);
  if (s.tipo === "settimana") return `Da fare nella settimana del ${fmtLungo.format(d)}`;
  return `Entro ${fmtGiorno.format(d)}${s.ora ? ` alle ${s.ora}` : ""}`;
}
