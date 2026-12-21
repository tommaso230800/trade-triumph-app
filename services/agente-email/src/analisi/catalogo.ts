// Dalle righe del documento alle righe d'ordine AMG: prodotto del catalogo
// della mandante, cartoni/pezzi e prezzo A PEZZO (come il modulo d'ordine).
// Se un prodotto corrisponde a due referenze, o non si capisce se il prezzo è
// al pezzo o al cartone, la riga resta "da verificare" con il motivo preciso.

import type { Prodotto } from "../tipi.ts";
import { treSconti, type RigaDoc } from "./documento.ts";
import { normalizza } from "./testo.ts";

export type RigaAmg = {
  prodotto_id: string;
  prodotto_nome: string;
  prodotto_codice: string | null;
  quantita_cartoni: number;
  quantita_pezzi: number;
  pezzi_per_cartone: number;
  prezzo_unitario: number;
  sc1: number;
  sc2: number;
  sc3: number;
  is_omaggio: boolean;
};

export type EsitoRiga = {
  doc: RigaDoc;
  riga: RigaAmg | null;
  /** Problemi concreti, uno per dato mancante/ambiguo. */
  problemi: string[];
  candidati: { id: string; nome: string; codice: string | null }[];
};

const STOP = new Set(["da", "di", "del", "della", "dei", "delle", "al", "allo", "alla", "ai", "agli", "alle", "in", "con", "e", "x", "per", "il", "la", "lo", "le", "gli", "i", "ct", "pz", "cartone", "cartoni", "conf", "confezione", "bottiglia", "bt"]);

/** Formati di bottiglia scritti senza unità ("0,75 SCACCO SPUMANTE"): litri. */
const LITRI_NUDI = /(^|\s)(0[,.](?:2|20|25|275|33|375|5|50|7|70|75)|1[,.]5)(?=\s|$)/g;
const UNITA_ML: Record<string, number> = { ml: 1, cl: 10, l: 1000, lt: 1000 };

function token(s: string): string[] {
  // "27,5 cl" → "27p5cl": il formato resta un'unica parola anche dopo la normalizzazione;
  // poi "0,75" / "75 cl" / "750 ml" diventano tutti "750ml".
  return normalizza(s.replace(LITRI_NUDI, "$1$2l").replace(/(\d+)[,.](\d+)\s*(cl|ml|lt|l|kg|gr|g)\b/gi, "$1p$2$3").replace(/(\d+)\s+(cl|ml|lt|kg|gr)\b/gi, "$1$2"))
    .split(" ")
    .filter((w) => w && !STOP.has(w))
    .map((w) => {
      const m = /^(\d+)(?:p(\d+))?(ml|cl|lt|l)$/.exec(w);
      return m ? `${Math.round(Number(`${m[1]}.${m[2] ?? 0}`) * UNITA_ML[m[3]])}ml` : w;
    });
}

const FORMATO = /^\d+(p\d+)?(cl|ml|l|lt|g|gr|kg)$/;

function codiceNorm(s: string | null | undefined) {
  return (s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^0+/, "");
}

/** Stessa parola, o quasi ("botanica"/"botanical", "tonica"/"toniche" no: solo una lettera in più alla fine). */
function ugualeParola(a: string, b: string): boolean {
  if (a === b) return true;
  const [corta, lunga] = a.length <= b.length ? [a, b] : [b, a];
  return corta.length >= 5 && lunga.length - corta.length === 1 && lunga.startsWith(corta) && !FORMATO.test(a) && !FORMATO.test(b);
}

/**
 * Somiglianza tra descrizione e prodotto: le parole rare nel catalogo pesano di
 * più ("Mediterranea" distingue, "Tonica" no). Senza pesi: tutte uguali.
 */
function similarita(a: string, b: string, peso: (w: string) => number = () => 1): number {
  let ta = new Set(token(a));
  let tb = new Set(token(b));
  if (!ta.size || !tb.size) return 0;
  // Formato scritto da una parte sola (es. "0,75" nel documento, catalogo senza formato): non conta.
  const haFormato = (s: Set<string>) => [...s].some((w) => FORMATO.test(w));
  if (haFormato(ta) !== haFormato(tb)) {
    const senza = (s: Set<string>) => new Set([...s].filter((w) => !FORMATO.test(w)));
    ta = senza(ta);
    tb = senza(tb);
    if (!ta.size || !tb.size) return 0;
  }
  let comuni = 0;
  for (const w of ta) if ([...tb].some((x) => ugualeParola(w, x))) comuni += peso(w);
  const totale = (s: Set<string>) => [...s].reduce((t, w) => t + peso(w), 0);
  const quota = comuni / Math.max(totale(ta), totale(tb));
  // Formati diversi (33cl vs 50cl, 1l vs 0.5l) separano due referenze della stessa linea.
  const formati = (s: Set<string>) => [...s].filter((w) => FORMATO.test(w));
  const fa = formati(ta);
  const fb = formati(tb);
  if (fa.length && fb.length && !fa.some((f) => fb.includes(f))) return 0.2 * quota;
  return quota;
}

/** Peso di una parola: log(1 + prodotti / prodotti che la contengono). */
function pesiCatalogo(catalogo: Prodotto[]): (w: string) => number {
  const df = new Map<string, number>();
  for (const p of catalogo) for (const w of new Set(token(`${p.nome} ${p.formato ?? ""}`))) df.set(w, (df.get(w) ?? 0) + 1);
  const n = Math.max(1, catalogo.length);
  return (w) => Math.log(1 + n / (df.get(w) ?? 1));
}

const CONFEZIONE = new Set(["vetro", "pet", "lattina", "latta", "can", "vap", "var", "vuoto", "brick", "tetra", "fusto", "keg", "bag", "box", "plastica", "magnum"]);
/** Varianti di linea (es. Antica Ricetta "ARS", "BIO", "ZERO"): se il documento non le scrive, il prodotto è ambiguo. */
const VARIANTE = new Set(["ars", "bio", "zero", "light", "classica", "classico", "dry"]);
const distintivo = (w: string) => FORMATO.test(w) || CONFEZIONE.has(w) || VARIANTE.has(w) || /^\d+$/.test(w);
const base = (s: string) => token(s).filter((w) => !distintivo(w)).sort().join(" ");

/**
 * Stessa linea in più formati ("Aranciata Rossa 27,5cl vetro" e "… 1l PET"): se
 * il documento non indica formato o confezione che ne isolino una sola, il
 * prodotto è ambiguo anche quando la somiglianza testuale ne preferisce una.
 */
function stessaLinea(doc: RigaDoc, scelto: Prodotto, catalogo: Prodotto[]): Prodotto[] {
  const b = base(`${scelto.nome} ${scelto.formato ?? ""}`);
  const indizi = token(doc.descrizione).filter(distintivo);
  return catalogo.filter((p) => {
    const nome = `${p.nome} ${p.formato ?? ""}`;
    if (base(nome) !== b) return false;
    const t = new Set(token(nome));
    return indizi.every((w) => t.has(w));
  });
}

export function trovaProdotto(doc: RigaDoc, catalogo: Prodotto[]): { prodotto: Prodotto | null; candidati: Prodotto[]; motivo: string | null } {
  const cod = codiceNorm(doc.codice);
  if (cod) {
    const perCodice = catalogo.filter((p) => codiceNorm(p.codice) === cod);
    if (perCodice.length === 1) return { prodotto: perCodice[0], candidati: perCodice, motivo: null };
    if (perCodice.length > 1) return { prodotto: null, candidati: perCodice, motivo: `Codice ${doc.codice} corrisponde a ${perCodice.length} referenze` };
  }
  const peso = pesiCatalogo(catalogo);
  const punteggi = catalogo
    .map((p) => ({ p, s: Math.max(similarita(doc.descrizione, p.nome, peso), similarita(doc.descrizione, `${p.nome} ${p.formato ?? ""}`, peso)) }))
    .filter((x) => x.s >= 0.5)
    .sort((a, b) => b.s - a.s);
  if (!punteggi.length) return { prodotto: null, candidati: [], motivo: `"${doc.descrizione}" non è nel catalogo della mandante` };
  if (punteggi.length > 1 && punteggi[1].s >= punteggi[0].s - 0.12) {
    return { prodotto: null, candidati: punteggi.slice(0, 4).map((x) => x.p), motivo: `"${doc.descrizione}" corrisponde a più referenze: ${punteggi.slice(0, 4).map((x) => x.p.nome.trim()).join(", ")}` };
  }
  const linea = stessaLinea(doc, punteggi[0].p, catalogo);
  if (linea.length > 1) {
    return { prodotto: null, candidati: linea.slice(0, 4), motivo: `"${doc.descrizione}" corrisponde a più referenze (formato o linea non indicati): ${linea.slice(0, 4).map((x) => x.nome.trim()).join(", ")}` };
  }
  return { prodotto: punteggi[0].p, candidati: [punteggi[0].p], motivo: null };
}

const vicino = (a: number, b: number, tol = 0.02) => Math.abs(a - b) <= Math.max(0.05, Math.abs(b) * tol);

/** Prezzo al pezzo: dall'intestazione, dall'importo di riga o dal listino. null = ambiguo. */
export function prezzoAlPezzo(doc: RigaDoc, ppc: number, listinoPezzo: number | null): { prezzo: number | null; motivo: string | null } {
  if (doc.omaggio) return { prezzo: 0, motivo: null };
  if (doc.prezzo == null) return { prezzo: null, motivo: "prezzo non indicato" };
  if (doc.unitaPrezzo === "pezzi") return { prezzo: doc.prezzo, motivo: null };
  if (doc.unitaPrezzo === "cartoni") return { prezzo: doc.prezzo / ppc, motivo: null };
  const fattoreSconto = doc.sconti.reduce((f, s) => f * (1 - s / 100), 1);
  if (doc.importo != null && doc.quantita != null && doc.unita) {
    const pezzi = doc.unita === "cartoni" ? doc.quantita * ppc : doc.quantita;
    const cartoni = doc.unita === "cartoni" ? doc.quantita : doc.quantita / ppc;
    const alPezzo = vicino(pezzi * doc.prezzo * fattoreSconto, doc.importo);
    const alCartone = vicino(cartoni * doc.prezzo * fattoreSconto, doc.importo);
    if (alPezzo && !alCartone) return { prezzo: doc.prezzo, motivo: null };
    if (alCartone && !alPezzo) return { prezzo: doc.prezzo / ppc, motivo: null };
  }
  if (listinoPezzo && listinoPezzo > 0) {
    const r = doc.prezzo / listinoPezzo;
    const comePezzo = r > 0.6 && r < 1.4;
    const comeCartone = r / ppc > 0.6 && r / ppc < 1.4;
    if (comePezzo && !comeCartone) return { prezzo: doc.prezzo, motivo: null };
    if (comeCartone && !comePezzo) return { prezzo: doc.prezzo / ppc, motivo: null };
  }
  return { prezzo: null, motivo: `prezzo ${doc.prezzo.toLocaleString("it-IT")} €: al pezzo o al cartone?` };
}

/**
 * Scelta "non è un prodotto" (bancale, contrassegno, spese di trasporto…): la riga
 * non diventa una riga d'ordine e non conta nel confronto con l'ordine.
 */
export const NON_PRODOTTO = "non_prodotto";

/** Righe che SEMBRANO voci accessorie: solo un suggerimento, decide Tommaso. */
export const sembraNonProdotto = (descrizione: string) =>
  /\b(bancal[ei]|pallet|epal|contrassegn|spes[ae]\s+(di\s+)?(trasporto|spedizione|incasso|bancari)|trasporto|spedizione|imballo|imballaggio|cauzione|commissione|diritti?\s+fiss)/i.test(descrizione);

/** Chiave di una riga per gli abbinamenti scelti a mano: il testo della mandante, normalizzato. */
export const testoRiga = (doc: Pick<RigaDoc, "descrizione">) => normalizza(doc.descrizione);

/**
 * Riga AMG da una riga del documento. `scelti` = abbinamenti fatti a mano da Tommaso
 * (testo → prodotto): prevalgono sulla ricerca automatica se il prodotto è nel catalogo.
 */
export function rigaAmg(doc: RigaDoc, catalogo: Prodotto[], scelti?: ReadonlyMap<string, string>): EsitoRiga {
  const problemi: string[] = [];
  const sceltoId = scelti?.get(testoRiga(doc));
  const sceltoP = sceltoId ? catalogo.find((p) => p.id === sceltoId) : undefined;
  const t = sceltoP ? { prodotto: sceltoP, candidati: [sceltoP], motivo: null } : trovaProdotto(doc, catalogo);
  const candidati = t.candidati.map((p) => ({ id: p.id, nome: p.nome, codice: p.codice }));
  if (!t.prodotto) return { doc, riga: null, problemi: [t.motivo ?? "prodotto non riconosciuto"], candidati };
  const p = t.prodotto;
  const ppc = p.pezzi_per_cartone > 0 ? p.pezzi_per_cartone : 1;
  if (doc.pezziPerCartone && p.pezzi_per_cartone > 0 && doc.pezziPerCartone !== p.pezzi_per_cartone) {
    problemi.push(`${p.nome}: cartone da ${doc.pezziPerCartone} nel documento, ${p.pezzi_per_cartone} in catalogo`);
  }
  if (doc.quantita == null || doc.quantita <= 0) problemi.push(`${p.nome}: quantità non leggibile`);
  if (!doc.unita) problemi.push(`${p.nome}: quantità senza unità (cartoni o pezzi?)`);
  const listino = p.prezzo_vendita ?? p.prezzo_listino ?? null;
  // Prezzo non scritto (es. ordine nel testo della mail): resta da inserire nella bozza. Il listino del
  // catalogo non si propone: non sempre è al pezzo, e un prezzo sbagliato sembrerebbe un dato vero.
  const prezzo = doc.prezzo == null && !doc.omaggio ? { prezzo: null, motivo: "prezzo non scritto, da inserire" } : prezzoAlPezzo(doc, ppc, listino);
  if (prezzo.motivo) problemi.push(`${p.nome}: ${prezzo.motivo}`);
  const q = doc.quantita ?? 0;
  let cartoni = 0;
  let pezzi = 0;
  if (doc.unita === "cartoni") cartoni = Math.round(q);
  else if (doc.unita === "pezzi") {
    cartoni = Math.floor(q / ppc);
    pezzi = Math.round(q - cartoni * ppc);
  }
  if (doc.unita === "cartoni" && !Number.isInteger(q)) problemi.push(`${p.nome}: ${q} cartoni non è un numero intero`);
  const [sc1, sc2, sc3] = treSconti(doc.sconti);
  return {
    doc,
    riga: {
      prodotto_id: p.id,
      prodotto_nome: p.nome,
      prodotto_codice: p.codice,
      quantita_cartoni: cartoni,
      quantita_pezzi: pezzi,
      pezzi_per_cartone: ppc,
      prezzo_unitario: prezzo.prezzo == null ? 0 : Math.round(prezzo.prezzo * 10000) / 10000,
      sc1: doc.omaggio ? 0 : sc1,
      sc2: doc.omaggio ? 0 : sc2,
      sc3: doc.omaggio ? 0 : sc3,
      is_omaggio: doc.omaggio,
    },
    problemi,
    candidati,
  };
}

/** Imponibile come nel modulo d'ordine: pezzi × prezzo × sconti a cascata. */
export function totaleRighe(righe: RigaAmg[]): number {
  return righe.reduce((s, r) => {
    if (r.is_omaggio) return s;
    const pezzi = r.quantita_pezzi + r.quantita_cartoni * r.pezzi_per_cartone;
    return s + pezzi * r.prezzo_unitario * (1 - r.sc1 / 100) * (1 - r.sc2 / 100) * (1 - r.sc3 / 100);
  }, 0);
}

/** Impronta delle righe (prodotto + quantità in pezzi): due ordini con lo stesso importo ma righe diverse restano distinti. */
export function improntaRighe(righe: RigaAmg[]): string {
  return righe
    .map((r) => `${r.prodotto_id}:${r.quantita_cartoni * r.pezzi_per_cartone + r.quantita_pezzi}:${r.is_omaggio ? "o" : "v"}`)
    .sort()
    .join("|");
}
