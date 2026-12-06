// Lettura di ordini, conferme e proforma da PDF/Excel/testo, senza AI.
// Le colonne si riconoscono dall'intestazione della tabella; ogni dato che
// non si può leggere con certezza resta null e diventa un "da verificare":
// nessun valore inventato per far tornare il totale.

import type { Cella } from "../tipi.ts";
import { leggiData, senzaAccenti } from "./date.ts";

export type Unita = "cartoni" | "pezzi";
export type RigaDoc = {
  codice: string | null;
  descrizione: string;
  quantita: number | null;
  unita: Unita | null;
  prezzo: number | null;
  unitaPrezzo: Unita | null;
  sconti: number[];
  importo: number | null;
  omaggio: boolean;
  pezziPerCartone: number | null;
};
export type TipoDoc = "ordine" | "conferma" | "proforma";
export type DocCommerciale = {
  tipo: TipoDoc | null;
  rettifica: boolean;
  numero: string | null;
  data: string | null;
  riferimentoAmg: string | null;
  riferimentoOrdine: string | null;
  consegna: string | null;
  /** Destinazione della merce, se scritta (chi riceve, che può non essere chi acquista). */
  destinazione: string | null;
  righe: RigaDoc[];
  imponibile: number | null;
};

/** Numero in formato italiano o internazionale: 1.234,56 · 12,5 · 12.50 · € 3 */
export function numero(s: string | null | undefined): number | null {
  if (s == null) return null;
  let t = String(s).replace(/[€\s]|eur/gi, "").replace(/%$/, "");
  if (!/^-?[\d.,]+$/.test(t)) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function sconti(s: string | null | undefined): number[] {
  if (!s) return [];
  return String(s)
    .split(/\+|\s+/)
    .map((x) => numero(x.replace("%", "")))
    .filter((x): x is number => x != null && x > 0 && x < 100);
}

type Colonna = "codice" | "descrizione" | "quantita" | "um" | "prezzo" | "sconto" | "importo" | "omaggio" | "ppc";
type Intestazione = { col: Colonna; x: number; fine: number; unita: Unita | null };

function tipoColonna(t: string): { col: Colonna; unita: Unita | null } | null {
  const s = senzaAccenti(t.toLowerCase()).replace(/\s+/g, " ").trim();
  if (/^(cod(ice)?|cod\. ?art|art(icolo)?\.? ?cod|sku|ean|rif\.? ?art)\b/.test(s) && !/descr/.test(s)) return { col: "codice", unita: null };
  if (/descr|prodotto|articolo|denominazione/.test(s)) return { col: "descrizione", unita: null };
  if (/^(pz|pezzi)\s*(x|per)\s*(ct|cart|collo)|conf\.?|confezione|pz\/ct|pezzi per/.test(s)) return { col: "ppc", unita: null };
  if (/prezzo|€|eur|listino|netto unit|\bprice\b/.test(s) && !/totale|importo/.test(s)) {
    const u = /(cart|\bct\b|collo|colli|crt)/.test(s) ? "cartoni" : /(\bpz\b|pezz|bott|unita|lattina|unit\. ?pz)/.test(s) ? "pezzi" : null;
    return { col: "prezzo", unita: u };
  }
  if (/sconto|^sc\.?\b|sc\.? ?%|^sc\d/.test(s)) return { col: "sconto", unita: null };
  if (/importo|totale|valore|imponibile riga|\bamount\b/.test(s)) return { col: "importo", unita: null };
  if (/omaggio|^om\.?$|sconto merce|gratuit/.test(s)) return { col: "omaggio", unita: null };
  if (/^u\.? ?m\.?$|unita di misura/.test(s)) return { col: "um", unita: null };
  if (/^(cartoni|ct|colli|crt|cart\.)\b/.test(s)) return { col: "quantita", unita: "cartoni" };
  if (/^(pezzi|pz|bottiglie|bt|lattine)\b/.test(s)) return { col: "quantita", unita: "pezzi" };
  if (/q\.? ?ta|quantita|quantity|\bqty\b|^qta|^q\.?$|ordinat|confermat|n\. ?colli/.test(s)) {
    const u = /(cart|\bct\b|colli)/.test(s) ? "cartoni" : /(pz|pezz)/.test(s) ? "pezzi" : null;
    return { col: "quantita", unita: u };
  }
  return null;
}

function trovaIntestazione(righe: Cella[][]): { indice: number; colonne: Intestazione[] } | null {
  for (let i = 0; i < righe.length; i++) {
    const colonne: Intestazione[] = [];
    for (const c of righe[i]) {
      const t = tipoColonna(c.testo);
      if (t && !colonne.some((k) => k.col === t.col)) colonne.push({ ...t, x: c.x, fine: c.fine });
    }
    const ha = (k: Colonna) => colonne.some((c) => c.col === k);
    if ((ha("descrizione") || ha("codice")) && ha("quantita") && colonne.length >= 3) return { indice: i, colonne };
  }
  return null;
}

/** Colonna di una cella: quella con sovrapposizione maggiore, altrimenti la più vicina. */
function colonnaDi(c: Cella, colonne: Intestazione[]): Intestazione | null {
  let migliore: Intestazione | null = null;
  let punteggio = -Infinity;
  for (const k of colonne) {
    const sovrapposizione = Math.min(c.fine, k.fine) - Math.max(c.x, k.x);
    const distanza = -Math.min(Math.abs(c.x - k.x), Math.abs(c.fine - k.fine));
    const p = sovrapposizione > 0 ? 1000 + sovrapposizione : distanza;
    if (p > punteggio) {
      punteggio = p;
      migliore = k;
    }
  }
  return migliore;
}

const FINE_TABELLA = /^(totale|imponibile|iva\b|totale documento|totale merce|netto a pagare|condizioni|note\b|pagamento|scadenz)/i;

function unitaDaTesto(s: string): Unita | null {
  const t = senzaAccenti(s.toLowerCase());
  if (/\b(ct|cart|cartoni|cartone|colli|collo|crt|sc|scatola|scatole)\b/.test(t)) return "cartoni";
  if (/\b(pz|pezzi|pezzo|bt|bott|bottiglie|lattine|nr)\b/.test(t)) return "pezzi";
  return null;
}

export function ppcDaDescrizione(s: string): number | null {
  const t = senzaAccenti(s.toLowerCase());
  const m = /\b(?:ct|cartone|cart\.?|conf\.?|confezione)\s*(?:da)?\s*(\d{1,3})\b|\b(\d{1,3})\s*(?:pz|pezzi|bt|bott)\b|\bx\s?(\d{1,3})\b(?!\s*(?:cl|ml|lt|l|gr|g|kg)\b)/.exec(t);
  const n = m ? Number(m[1] ?? m[2] ?? m[3]) : NaN;
  return n >= 2 && n <= 200 ? n : null;
}

function rigaDaCelle(celle: Cella[], colonne: Intestazione[]): RigaDoc | null {
  const v: Partial<Record<Colonna, string>> = {};
  for (const c of celle) {
    const k = colonnaDi(c, colonne);
    if (!k) continue;
    v[k.col] = v[k.col] ? `${v[k.col]} ${c.testo}` : c.testo;
  }
  let descrizione = (v.descrizione ?? "").trim();
  let codice = v.codice?.trim() || null;
  // "P0861608/ SK 1000ml brik ACE": codice articolo scritto davanti alla descrizione, separato da "/".
  const mCodice = codice ? null : /^([A-Z0-9]*\d{5,}[A-Z0-9]*)\s*\/\s+(\S.*)$/i.exec(descrizione);
  if (mCodice) {
    codice = mCodice[1];
    descrizione = mCodice[2].trim();
  }
  if (!descrizione && !codice) return null;
  const qCol = colonne.find((k) => k.col === "quantita");
  const pCol = colonne.find((k) => k.col === "prezzo");
  const qTesto = v.quantita ?? "";
  const quantita = numero(qTesto.replace(/[a-z.]+$/i, "").trim());
  if (quantita == null && !v.importo) return null;
  const um = unitaDaTesto(v.um ?? "") ?? unitaDaTesto(qTesto.replace(/[\d.,\s]/g, ""));
  const unita = qCol?.unita ?? um;
  const prezzo = numero(v.prezzo ?? null);
  // Prezzo: unità dichiarata dall'intestazione, altrimenti quella della colonna U.M.
  const unitaPrezzo = pCol?.unita ?? (v.um ? um : null);
  const testoRiga = senzaAccenti(`${descrizione} ${v.omaggio ?? ""}`.toLowerCase());
  const omaggio = /\bomaggi|sconto merce|\bgratuit|\bfree\b/.test(testoRiga) || /^(x|si|s|1|om)$/i.test((v.omaggio ?? "").trim());
  return {
    codice,
    descrizione: descrizione || codice || "",
    quantita,
    unita,
    prezzo: omaggio && prezzo == null ? 0 : prezzo,
    unitaPrezzo,
    sconti: sconti(v.sconto),
    importo: numero(v.importo ?? null),
    omaggio,
    pezziPerCartone: numero(v.ppc ?? null) ?? ppcDaDescrizione(descrizione),
  };
}

/** Unisce più linee di testo in una riga logica: celle sovrapposte in x diventano una cella (testo dall'alto in basso). */
function unisci(linee: Cella[][]): Cella[] {
  const celle = linee.flat().map((c) => ({ ...c }));
  const gruppi: Cella[][] = [];
  for (const c of celle) {
    const g = gruppi.find((gg) => gg.some((k) => Math.min(k.fine, c.fine) - Math.max(k.x, c.x) > 0));
    if (g) g.push(c);
    else gruppi.push([c]);
  }
  return gruppi
    .map((g) => {
      g.sort((a, b) => (b.y ?? 0) - (a.y ?? 0) || a.x - b.x);
      const testo = g.reduce((t, c) => (t ? (/[-/]$/.test(t) ? t + c.testo : `${t} ${c.testo}`) : c.testo), "");
      return { x: Math.min(...g.map((c) => c.x)), fine: Math.max(...g.map((c) => c.fine)), testo, y: g[0].y };
    })
    .sort((a, b) => a.x - b.x);
}

function altezzaRiga(righe: Cella[][]): number {
  const ys = righe.map((r) => r[0]?.y).filter((y): y is number => y != null);
  const gap = ys.slice(1).map((y, i) => ys[i] - y).filter((g) => g > 0.5 && g < 60).sort((a, b) => a - b);
  return gap.length ? gap[Math.floor(gap.length / 2)] : 12;
}

// ── Tabelle senza intestazione leggibile ────────────────────────────────────
// Moduli prestampati (es. conferme d'ordine con i titoli delle colonne in un
// font non estraibile): le righe si riconoscono dalla forma
// "160 X 6 | CT. | SCACCO SPUMANTE BRUT | 906SCACCO 1,7500 | 960 | 1.680,00 | 2- | 1.638,00 | 22".
// Una riga vale solo se quantità × prezzo torna con un importo scritto: niente
// righe ricavate da indirizzi, totali o testo illeggibile.
const RE_QTA = /^(\d{1,5})(?:\s*[x×]\s*(\d{1,3}))?$/i;
const RE_UM = /^(ct|crt|cart|cartoni|colli|pz|pezzi|bt|bott|nr)\.?$/i;
const RE_DECIMALE = /^\d{1,3}(?:\.\d{3})*,\d{2,4}$/;
const RE_SCONTO = /^(\d{1,2}(?:[.,]\d{1,2})?)(?:-|%)$/;

function rigaDallaForma(celle: Cella[]): { riga: RigaDoc; descr: Cella } | null {
  if (celle.length < 3) return null;
  const q = RE_QTA.exec(celle[0].testo.trim());
  if (!q) return null;
  let i = 1;
  const um = RE_UM.test(celle[i]?.testo.trim() ?? "") ? celle[i++].testo.trim() : null;
  const descr = celle[i];
  if (!descr || !/[a-z]{3,}/i.test(descr.testo) || FINE_TABELLA.test(descr.testo)) return null;
  const token = celle.slice(i + 1).flatMap((c) => c.testo.trim().split(/\s+/));
  const decimali = token.filter((t) => RE_DECIMALE.test(t)).map((t) => numero(t)!);
  if (decimali.length < 2) return null;
  const codice = token.find((t) => /[a-z]/i.test(t) && /\d/.test(t) && t.length >= 3) ?? null;
  const scontoScritto = token.map((t) => RE_SCONTO.exec(t)).find(Boolean);
  const quantita = Number(q[1]);
  const ppc = q[2] ? Number(q[2]) : null;
  const unita: Unita | null = ppc || (um && unitaDaTesto(um) === "cartoni") ? "cartoni" : um ? unitaDaTesto(um) : null;
  const [prezzo, ...importi] = decimali;
  const pezzi = unita === "cartoni" && ppc ? quantita * ppc : unita === "pezzi" ? quantita : null;
  const lordo = importi[0];
  const netto = importi.length > 1 ? importi[importi.length - 1] : null;
  let unitaPrezzo: Unita | null = null;
  if (pezzi != null && vicinoImporto(pezzi * prezzo, lordo)) unitaPrezzo = "pezzi";
  else if (unita === "cartoni" && vicinoImporto(quantita * prezzo, lordo)) unitaPrezzo = "cartoni";
  if (!unitaPrezzo) return null;
  // Sconto: quello scritto se torna con l'importo netto, altrimenti quello che risulta dai due importi.
  let scontiRiga: number[] = [];
  if (netto != null && netto < lordo) {
    const s = scontoScritto ? numero(scontoScritto[1]) : null;
    scontiRiga = s != null && vicinoImporto(lordo * (1 - s / 100), netto) ? [s] : [Math.round((1 - netto / lordo) * 10000) / 100];
  }
  return {
    descr,
    riga: { codice, descrizione: descr.testo.trim(), quantita, unita, prezzo, unitaPrezzo, sconti: scontiRiga, importo: netto ?? lordo, omaggio: false, pezziPerCartone: ppc ?? ppcDaDescrizione(descr.testo) },
  };
}

function vicinoImporto(a: number, b: number) {
  return Math.abs(a - b) <= Math.max(0.05, Math.abs(b) * 0.005);
}

function righeSenzaIntestazione(righe: Cella[][]): RigaDoc[] {
  const out: RigaDoc[] = [];
  for (let i = 0; i < righe.length; i++) {
    const r = rigaDallaForma(righe[i]);
    if (!r) continue;
    // Descrizione andata a capo ("BORGOFULVIA SPUMANTE" + "BRUT"): linea solo testo sotto la descrizione.
    const segue = righe[i + 1];
    if (segue?.length === 1 && /^[a-z][a-z .'-]{1,40}$/i.test(segue[0].testo.trim()) && !FINE_TABELLA.test(segue[0].testo)
      && Math.min(segue[0].fine, r.descr.fine) - Math.max(segue[0].x, r.descr.x) > 0 && !rigaDallaForma(segue)) {
      r.riga.descrizione = `${r.riga.descrizione} ${segue[0].testo.trim()}`;
      i++;
    }
    out.push(r.riga);
  }
  return out;
}

// ── Righe con sconti e IVA su linee proprie ─────────────────────────────────
// Alcune conferme (es. SAP) scrivono sotto ogni articolo una linea per sconto
// ("Sconto Contratto | 20,00- % | 74,59-") e una per l'IVA ("IVA 22% Vendite |
// V5 | 22,00 % | 31,88"). Gli sconti vanno all'articolo sopra, l'IVA si ignora:
// nessuna delle due è un articolo né la fine della tabella.
const RE_PERCENTUALE = /^(-)?\s*(\d{1,3}(?:[.,]\d{1,4})?)\s*(-)?\s*%$/;
const RE_SEPARATORE = /^[_=\-–.\s]{10,}$/;

/** Sconto (in %) di una linea "sconto" sotto l'articolo, "imposta" per la linea IVA, null se non è nessuna delle due. */
function sottoRiga(celle: Cella[]): number | "imposta" | null {
  const etichetta = senzaAccenti(celle[0].testo.toLowerCase()).trim();
  for (const c of celle.slice(1)) {
    const m = RE_PERCENTUALE.exec(c.testo.trim());
    if (!m) continue;
    const valore = numero(m[2]);
    const meno = !!(m[1] || m[3]);
    if (valore == null) return null;
    if (!meno && /^(iva|vat|imposta|aliquota)\b/.test(etichetta)) return "imposta";
    if (meno || /^(sconto|sc\b|sc\.|discount|abbuono|promo)/.test(etichetta)) return valore;
    return null;
  }
  return null;
}

/**
 * "Prezzo" che in realtà è il valore lordo della riga (quantità × prezzo unitario):
 * con gli sconti torna con l'importo netto SENZA moltiplicare per la quantità.
 * Il prezzo unitario è allora quel valore diviso per la quantità, nella stessa unità.
 * Se i conti non tornano esattamente, il prezzo resta com'è scritto.
 */
function prezzoDaValoreRiga(r: RigaDoc): RigaDoc {
  if (r.omaggio || r.prezzo == null || r.importo == null || r.quantita == null || r.quantita <= 1 || r.importo <= 0) return r;
  const f = r.sconti.reduce((x, s) => x * (1 - s / 100), 1);
  if (!vicinoImporto(r.prezzo * f, r.importo) || vicinoImporto(r.prezzo * r.quantita * f, r.importo)) return r;
  return { ...r, prezzo: Math.round((r.prezzo / r.quantita) * 10000) / 10000, unitaPrezzo: r.unita ?? r.unitaPrezzo };
}

/** Sconti delle linee sotto l'articolo: 100% = omaggio. */
function conSconti(r: RigaDoc | null, extra: number[] | undefined): RigaDoc | null {
  if (!r) return null;
  if (!extra?.length) return prezzoDaValoreRiga(r);
  const omaggio = r.omaggio || extra.some((s) => s >= 100);
  return prezzoDaValoreRiga({ ...r, omaggio, sconti: [...r.sconti, ...extra.filter((s) => s > 0 && s < 100)] });
}

/** Linea di sole etichette di colonna (es. la traduzione dei titoli sotto l'intestazione). */
function soloEtichette(celle: Cella[]): boolean {
  return celle.length >= 2 && celle.every((c) => !/\d/.test(c.testo) && tipoColonna(c.testo) != null);
}

const firma = (l: Cella[]) => l.map((c) => senzaAccenti(c.testo.toLowerCase()).replace(/\d/g, "#").replace(/\s+/g, " ").trim()).join("|");

/**
 * Massimo 3 sconti come nel modulo d'ordine: dal terzo in poi si combinano a
 * cascata in uno solo (4% e 3% → 6,88%), che dà lo stesso prezzo netto.
 */
export function treSconti(s: number[]): [number, number, number] {
  const [a = 0, b = 0, ...resto] = s;
  const c = resto.length > 1 ? Math.round((1 - resto.reduce((f, x) => f * (1 - x / 100), 1)) * 1_000_000) / 10_000 : (resto[0] ?? 0);
  return [a, b, c];
}

export function leggiRighe(righe: Cella[][]): RigaDoc[] {
  const conY = righe.some((r) => r.some((c) => c.y != null));
  const h = conY ? 1 : 0;
  const alt = altezzaRiga(righe);
  const vicine = (a: Cella[], b: Cella[]) => h > 0 && a[0]?.y != null && b[0]?.y != null && Math.abs(a[0].y! - b[0].y!) <= alt * 1.8;
  // Intestazione: anche su 2-3 linee (titoli di colonna che vanno a capo).
  let intest: { indice: number; fine: number; colonne: Intestazione[] } | null = null;
  for (let i = 0; i < righe.length && !intest; i++) {
    let migliore: { fine: number; colonne: Intestazione[] } | null = null;
    for (let span = 1; span <= 3 && i + span <= righe.length; span++) {
      if (span > 1 && !vicine(righe[i + span - 2], righe[i + span - 1])) break;
      const t = trovaIntestazione([span === 1 ? righe[i] : unisci(righe.slice(i, i + span))]);
      if (t && (!migliore || t.colonne.length > migliore.colonne.length)) migliore = { fine: i + span - 1, colonne: t.colonne };
    }
    if (migliore) intest = { indice: i, ...migliore };
  }
  if (!intest) return righeSenzaIntestazione(righe);
  const colonne = intest.colonne;
  const qCol = colonne.find((k) => k.col === "quantita")!;
  const haQuantita = (l: Cella[]) => l.some((c) => colonnaDi(c, colonne) === qCol && !c.testo.includes("%") && numero(c.testo.replace(/[a-z.]+$/i, "").trim()) != null);
  // Documento su più pagine: intestazione di pagina e titoli di colonna si ripetono, non sono righe.
  const ripetute = new Set(righe.slice(0, intest.fine + 1).map(firma));
  const zona: Cella[][] = [];
  const scontiDi = new Map<Cella[], number[]>();
  let ultima: Cella[] | null = null;
  for (let i = intest.fine + 1; i < righe.length; i++) {
    const celle = righe[i];
    if (!celle.length) continue;
    if (ripetute.has(firma(celle)) || soloEtichette(celle)) continue;
    const articolo = haQuantita(celle);
    if (!articolo) {
      const sotto = sottoRiga(celle);
      if (sotto === "imposta") continue;
      if (sotto != null) {
        if (ultima) scontiDi.get(ultima)!.push(sotto);
        continue;
      }
      if (ultima && RE_SEPARATORE.test(celle.map((c) => c.testo).join(""))) break;
    }
    if (FINE_TABELLA.test(celle[0].testo)) break;
    if (trovaIntestazione([celle])) continue;
    zona.push(celle);
    if (articolo) {
      ultima = celle;
      scontiDi.set(celle, []);
    }
  }
  const ancore = zona.filter(haQuantita);
  if (!conY) return zona.map((l) => conSconti(rigaDaCelle(l, colonne), scontiDi.get(l))).filter((r): r is RigaDoc => r != null);
  // Ogni linea senza quantità (codice o descrizione andati a capo) va con la riga più vicina.
  const gruppi = new Map<Cella[], Cella[][]>(ancore.map((a) => [a, [a]]));
  for (const l of zona) {
    if (gruppi.has(l)) continue;
    let vicina: Cella[] | null = null;
    let d = Infinity;
    for (const a of ancore) {
      const dd = Math.abs((a[0].y ?? 0) - (l[0].y ?? 0));
      if (dd < d) {
        d = dd;
        vicina = a;
      }
    }
    if (vicina && d <= alt * 1.8) gruppi.get(vicina)!.push(l);
  }
  return ancore.map((a) => conSconti(rigaDaCelle(unisci(gruppi.get(a)!), colonne), scontiDi.get(a))).filter((r): r is RigaDoc => r != null);
}

// Il numero deve contenere almeno una cifra: "Order No/Date" non è un numero.
const RE_NUMERO = /(conferma\s+d[' ]?ordine|conferma\s+ordine|order\s+confirmation|pro-?\s?forma|ordine(?:\s+d[' ]?acquisto)?|order)\s*(?:numero|num\.?|nr\.?|n°|no\.?|n\.|n\b|#)\s*[:.]?\s*((?=[A-Z0-9/\-.]*\d)[A-Z0-9][A-Z0-9/\-.]{0,24})/i;
// "Numero/Data Ns. Ordine 625345/03.12.2026": numero e data del documento della mandante.
const RE_NOSTRO = /(?:numero|num\.?|nr\.?|n°|n\.)\s*(?:\/\s*data\s+)?ns\.?\s*(?:ordine|conferma|rif\.?)\s*[:.]?\s*((?=[A-Z0-9\-]*\d)[A-Z0-9][A-Z0-9\-]{0,24})(?:\s*\/\s*(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}))?/i;

export function leggiDocumento(testo: string, righe: Cella[][], riferimentoData?: string): DocCommerciale {
  const t = senzaAccenti(testo);
  const tl = t.toLowerCase();
  let tipo: TipoDoc | null = null;
  if (/conferma\s+d[' ]?ordine|conferma\s+ordine|order\s+confirmation|confermiamo (il |l[' ])?(vs\.? |vostro )?ordine/.test(tl)) tipo = "conferma";
  else if (/pro-?\s?forma/.test(tl)) tipo = "proforma";
  else if (/\bordine\b|\border\b|\bordinativo\b/.test(tl)) tipo = "ordine";
  const mNum = RE_NUMERO.exec(t);
  const mNs = RE_NOSTRO.exec(t);
  const mAmg = /\bORD-\d{4}-\d{3,6}\b/i.exec(t);
  const mRif = /(?:vs\.?|vostro|v\/s|rif\.?|riferimento|rif\. vs\.?)\s*(?:ordine|ord\.?)\s*(?:n\.?|nr\.?|n°|del)?\s*[:.]?\s*([A-Z0-9][A-Z0-9/\-.]{0,24})/i.exec(t);
  const mData = /data(?:\s+(?:ordine|documento|conferma|doc\.?|emissione))?\s*[:.]?\s*(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})/i.exec(t);
  const mCons = /consegna(?:\s+(?:prevista|richiesta|il|entro))?\s*[:.]?\s*(?:il\s+)?(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}\s+\w+(?:\s+\d{4})?)/i.exec(t);
  const mDest = /(?:destinazione(?:\s+merce|\s+diversa)?|luogo di consegna|indirizzo di consegna|consegnare (?:a|presso)|merce da consegnare a)\s*[:.]?\s*([^\n]{5,90})/i.exec(t);
  const mImp = /(?:totale imponibile|imponibile|totale merce|totale ordine|totale netto|totale documento|importo al netto(?: di [a-z ]{1,30}?)?)\s*[:€]?\s*(?:eur|€)?\s*([\d.,]+)/i.exec(t);
  return {
    tipo,
    rettifica: /rettific|sostituisce|annulla e sostituisce|versione corretta|correzione|revisione\s*\d/.test(tl),
    numero: mNum ? mNum[2].replace(/[.\-/]$/, "") : mNs ? mNs[1].replace(/[.\-]$/, "") : null,
    data: mNs?.[2] ? leggiData(mNs[2], riferimentoData) : mData ? leggiData(mData[1], riferimentoData) : null,
    riferimentoAmg: mAmg ? mAmg[0].toUpperCase() : null,
    riferimentoOrdine: mRif ? mRif[1].replace(/[.\-/]$/, "") : null,
    consegna: mCons ? leggiData(mCons[1], riferimentoData) : null,
    destinazione: mDest ? mDest[1].replace(/\s+/g, " ").trim().slice(0, 90) : null,
    righe: leggiRighe(righe),
    imponibile: mImp ? numero(mImp[1]) : null,
  };
}

const UNITA_ELENCO = "cartoni|cartone|ct|crt|colli|collo|confezioni|confezione|conf|casse|cassa|vassoi|vassoio|pezzi|pezzo|pz|bottiglie|bottiglia|bt|lattine|lattina";
const RIGA_QUANTITA_PRIMA = new RegExp(`^\\s*(?:[-*•·]\\s*)?(\\d{1,4}(?:[.,]\\d+)?)\\s*(${UNITA_ELENCO})\\.?\\s+(?:(?:di|da|del|della|dei|delle|x)\\s+)?(.{3,90}?)[\\s.;,]*$`, "i");
const RIGA_QUANTITA_DOPO = new RegExp(`^\\s*(?:[-*•·]\\s*)?([^\\d:]{3,90}?)\\s*(?::|-|–|x)\\s*(\\d{1,4}(?:[.,]\\d+)?)\\s*(${UNITA_ELENCO})\\.?[\\s.;,]*$`, "i");

function unitaElenco(u: string): Unita {
  return /^(pezz|pz|bott|bt|lattin)/i.test(u) ? "pezzi" : "cartoni";
}

/**
 * Ordine scritto a elenco nel testo della mail ("5 confezioni di Tonica
 * Mediterranea", "Aranciata rossa: 3 cartoni"). Solo righe con quantità e
 * unità esplicite; il prezzo non scritto resta null (lo decide il listino).
 */
export function righeDaElenco(testo: string): RigaDoc[] {
  const out: RigaDoc[] = [];
  for (const linea of testo.split("\n")) {
    if (/^\s*>/.test(linea)) continue;
    const a = RIGA_QUANTITA_PRIMA.exec(linea);
    const b = a ? null : RIGA_QUANTITA_DOPO.exec(linea);
    const [q, u, descr] = a ? [a[1], a[2], a[3]] : b ? [b[2], b[3], b[1]] : [null, null, null];
    if (!q || !u || !descr) continue;
    const descrizione = descr.trim();
    // Frasi, non prodotti: "2 giorni lavorativi", "27 confezioni entro venerdì".
    if (descrizione.split(/\s+/).length > 8 || /\b(entro|giorni|settiman|consegna|spedizion|ordine|totale)\b/i.test(descrizione)) continue;
    out.push({
      codice: null,
      descrizione,
      quantita: numero(q),
      unita: unitaElenco(u),
      prezzo: null,
      unitaPrezzo: null,
      sconti: [],
      importo: null,
      omaggio: false,
      pezziPerCartone: ppcDaDescrizione(descrizione),
    });
  }
  return out;
}
