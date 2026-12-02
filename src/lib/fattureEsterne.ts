/**
 * Fatture storiche fornite dalle aziende (tabella `fatture_esterne`).
 *
 * Regole:
 * - Ogni fattura conta nel giorno e nel mese della DATA DI EMISSIONE, anche
 *   se la scadenza cade nell'anno dopo. Non è la data dell'ordine
 *   commerciale (non disponibile): nelle viste è sempre "fattura storica".
 * - Importi in centesimi interi: nessun errore di arrotondamento nelle somme.
 *   Gli importi sono già quelli da contare: gli sconti scritti nelle
 *   condizioni di pagamento NON si applicano di nuovo.
 * - Chiave univoca: azienda + tipo documento + numero. Ricaricare lo stesso
 *   elenco aggiorna le stesse righe: i conteggi restano identici.
 * - Mese solare: dal giorno 1 incluso al giorno 1 del mese dopo escluso, su
 *   date di calendario (stringhe AAAA-MM-GG, nessun fuso orario).
 */

import { normalizzaNome } from "@/lib/statisticheEsterne";

export type FatturaEsterna = {
  id: string;
  azienda_id: string;
  cliente_id: string;
  import_id?: string | null;
  tipo_documento: string;
  codice_documento?: string | null;
  numero: string;
  data_documento: string; // AAAA-MM-GG
  importo: number | string;
  scadenza?: string | null;
  pagamento?: string | null;
  stato?: string | null;
  nome_cliente_documento?: string | null;
  /** Ordine creato da questa fattura (se c'è, nei totali conta l'ordine). */
  ordine_id?: string | null;
};

export type ImportFatture = {
  id: string;
  azienda_id: string;
  periodo_dal: string;
  periodo_al: string;
  sostituisce_ordini: boolean;
  fonte?: string | null;
};

/* ───────────── Importi e date ───────────── */

/** Importo in centesimi interi da testo italiano o numero ("15.522,53" → 1552253). */
export function centesimi(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * 100) : null;
  if (typeof v !== "string") return null;
  let s = v.replace(/[€\s]/g, "").replace(/^\+/, "");
  if (!s) return null;
  const neg = s.startsWith("-");
  if (neg) s = s.slice(1);
  let intera: string;
  let dec = "";
  if (s.includes(",") && s.includes(".")) {
    // Entrambi i separatori: l'ultimo è quello dei decimali ("1.234,56" o "1,234.56").
    const ultimo = s.lastIndexOf(",") > s.lastIndexOf(".") ? "," : ".";
    const migliaia = ultimo === "," ? "." : ",";
    const [a, b = "", ...resto] = s.split(ultimo);
    if (resto.length) return null;
    if (!new RegExp(`^\\d{1,3}(\\${migliaia}\\d{3})*$`).test(a)) return null;
    intera = a.split(migliaia).join("");
    dec = b;
  } else if (s.includes(",")) {
    const [a, b = ""] = s.split(",");
    if (s.split(",").length > 2) return null;
    intera = a.replace(/\./g, "");
    dec = b;
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    intera = s.replace(/\./g, "");
  } else {
    const parti = s.split(".");
    if (parti.length > 2) return null;
    intera = parti[0];
    dec = parti[1] ?? "";
  }
  if (!/^\d+$/.test(intera || "0") || !/^\d*$/.test(dec) || dec.length > 2) return null;
  const c = Number(intera || "0") * 100 + Number((dec + "00").slice(0, 2));
  return neg ? -c : c;
}

export const euroDaCentesimi = (c: number) => c / 100;

/** "12.450,80 €" da centesimi, formato italiano. */
export const formatCentesimi = (c: number) => {
  // Raggruppamento a mano: Intl "it-IT" non mette il punto sotto i 10.000 (2359,52).
  const assoluto = Math.abs(Math.round(c));
  const intera = String(Math.trunc(assoluto / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${c < 0 ? "-" : ""}${intera},${String(assoluto % 100).padStart(2, "0")} €`;
};

/** Data di calendario AAAA-MM-GG da "gg/mm/aaaa", "gg-mm-aaaa", "gg.mm.aaaa" o ISO. */
export function dataCalendario(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  let y: number, m: number, d: number;
  let r = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (r) {
    y = +r[1]; m = +r[2]; d = +r[3];
  } else {
    r = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s);
    if (!r) return null;
    d = +r[1]; m = +r[2]; y = r[3].length === 2 ? 2000 + +r[3] : +r[3];
  }
  if (m < 1 || m > 12 || d < 1) return null;
  const giorni = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  if (d > giorni) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Primo giorno del mese (incluso) e primo giorno del mese dopo (escluso). */
export function meseSolare(anno: number, mese: number): { dal: string; alEscluso: string } {
  const dal = `${anno}-${String(mese).padStart(2, "0")}-01`;
  const alEscluso = mese === 12 ? `${anno + 1}-01-01` : `${anno}-${String(mese + 1).padStart(2, "0")}-01`;
  return { dal, alEscluso };
}

export const inMeseSolare = (data: string, anno: number, mese: number) => {
  const { dal, alEscluso } = meseSolare(anno, mese);
  return data >= dal && data < alEscluso;
};

/** "gg/mm/aaaa" da data di calendario. */
export const dataIt = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");

/* ───────────── Lettura della tabella ───────────── */

export type RigaLetta = {
  riga: number;
  data: string | null;
  numero: string;
  cliente: string;
  importoCent: number | null;
  scadenza: string | null;
  pagamento: string | null;
  errori: string[];
};

const COLONNE: Record<keyof Pick<RigaLetta, "data" | "numero" | "cliente" | "importoCent" | "scadenza" | "pagamento">, RegExp> = {
  data: /^data( (fattura|documento|emissione|doc))?$/,
  numero: /^(n(umero)?\.?( (fattura|documento|doc))?|n\. ?fattura|nr\.?( fattura)?)$/,
  cliente: /^(cliente|ragione sociale|intestatario)$/,
  importoCent: /^(importo|totale|imponibile)( eur| euro| €)?$/,
  scadenza: /^(scadenza|data scadenza)$/,
  pagamento: /^(pagamento|condizioni( di)? pagamento|modalita( di)? pagamento)$/,
};

const pulisciIntestazione = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[*_`]/g, "").replace(/\s+/g, " ").trim();

function dividi(linea: string, sep: string): string[] {
  let celle = linea.split(sep).map((c) => c.trim());
  if (sep === "|") {
    if (celle[0] === "") celle = celle.slice(1);
    if (celle[celle.length - 1] === "") celle = celle.slice(0, -1);
  }
  return celle;
}

/**
 * Legge una tabella di fatture incollata (Markdown, Excel/TSV, CSV con ";")
 * o righe già divise in celle (da Excel). Riconosce le colonne dal nome
 * nell'intestazione; senza intestazione usa l'ordine
 * Data · Numero · Cliente · Importo · Scadenza · Pagamento.
 */
export function leggiTabellaFatture(input: string | string[][]): RigaLetta[] {
  let righe: string[][];
  if (typeof input === "string") {
    const linee = input.split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.trim());
    const campione = linee.slice(0, 5).join("\n");
    const sep = campione.includes("|") ? "|" : campione.includes("\t") ? "\t" : campione.includes(";") ? ";" : ",";
    righe = linee
      .filter((l) => !/^\s*\|?\s*:?-{2,}/.test(l)) // separatore Markdown |---|
      .map((l) => dividi(l, sep));
  } else {
    righe = input.map((r) => r.map((c) => String(c ?? "").trim())).filter((r) => r.some((c) => c));
  }
  if (righe.length === 0) return [];

  // Intestazione: prima riga in cui si riconoscono almeno data, cliente e importo.
  let mappa: Partial<Record<keyof typeof COLONNE, number>> = {};
  let inizio = 0;
  for (let i = 0; i < Math.min(righe.length, 10); i++) {
    const m: Partial<Record<keyof typeof COLONNE, number>> = {};
    righe[i].forEach((c, idx) => {
      const h = pulisciIntestazione(c);
      (Object.keys(COLONNE) as (keyof typeof COLONNE)[]).forEach((k) => {
        if (m[k] === undefined && COLONNE[k].test(h)) m[k] = idx;
      });
    });
    if (m.data !== undefined && m.cliente !== undefined && m.importoCent !== undefined) {
      mappa = m;
      inizio = i + 1;
      break;
    }
  }
  if (inizio === 0) mappa = { data: 0, numero: 1, cliente: 2, importoCent: 3, scadenza: 4, pagamento: 5 };

  const out: RigaLetta[] = [];
  for (let i = inizio; i < righe.length; i++) {
    const r = righe[i];
    const cella = (k: keyof typeof COLONNE) => (mappa[k] !== undefined ? (r[mappa[k]!] ?? "").trim() : "");
    const grezzaData = cella("data");
    const numero = cella("numero").replace(/\s+/g, "");
    const cliente = cella("cliente").replace(/\s+/g, " ");
    const grezzoImporto = cella("importoCent");
    if (!grezzaData && !numero && !cliente && !grezzoImporto) continue;
    // Righe di totale o riepilogo: non sono fatture.
    if (!numero && /^(totale|subtotale|tot\.)/i.test(`${cliente} ${grezzaData}`.trim())) continue;
    const errori: string[] = [];
    const data = dataCalendario(grezzaData);
    if (!data) errori.push(grezzaData ? `Data non valida «${grezzaData}»` : "Data mancante");
    if (!numero) errori.push("Numero fattura mancante");
    if (!cliente) errori.push("Cliente mancante");
    const importoCent = centesimi(grezzoImporto);
    if (importoCent == null) errori.push(grezzoImporto ? `Importo non valido «${grezzoImporto}»` : "Importo mancante");
    const grezzaScad = cella("scadenza");
    const scadenza = grezzaScad ? dataCalendario(grezzaScad) : null;
    if (grezzaScad && !scadenza) errori.push(`Scadenza non valida «${grezzaScad}»`);
    out.push({ riga: i + 1, data, numero, cliente, importoCent, scadenza, pagamento: cella("pagamento") || null, errori });
  }
  return out;
}

/** Numeri ripetuti nello stesso elenco (stessa chiave: verrebbero fusi). */
export function numeriDuplicati(righe: Pick<RigaLetta, "numero">[]): Set<string> {
  const visti = new Set<string>();
  const doppi = new Set<string>();
  righe.forEach((r) => {
    if (!r.numero) return;
    if (visti.has(r.numero)) doppi.add(r.numero);
    visti.add(r.numero);
  });
  return doppi;
}

/* ───────────── Abbinamento clienti ───────────── */

export type ClienteAnagrafica = { id: string; nome: string; citta?: string | null; partita_iva?: string | null };
export type CandidatoCliente = { cliente: ClienteAnagrafica; punteggio: number };
export type EsitoCliente = {
  esito: "esatto" | "probabile" | "ambiguo" | "nessuno";
  cliente: ClienteAnagrafica | null;
  candidati: CandidatoCliente[];
};

const token = (s: string) => normalizzaNome(s).split(" ").filter((t) => t.length > 1);

/** Somiglianza tra nomi: parole uguali o una troncata dell'altra
 *  ("ORL" ↔ "ORLANDO", "MASSIM" ↔ "MASSIMO"); "La Stazione SNC" è
 *  contenuto in "LA STAZIONE SNC DI FARNETANI M". */
export function somiglianzaNomi(a: string, b: string): number {
  const ta = token(a);
  const tb = token(b);
  if (ta.length === 0 || tb.length === 0) return 0;
  const corrisponde = (x: string, y: string) => x === y || (x.length >= 3 && y.startsWith(x)) || (y.length >= 3 && x.startsWith(y));
  const usati = new Set<number>();
  let comuni = 0;
  for (const x of ta) {
    const j = tb.findIndex((y, idx) => !usati.has(idx) && corrisponde(x, y));
    if (j >= 0) {
      usati.add(j);
      comuni++;
    }
  }
  const sovrapposizione = comuni / Math.max(ta.length, tb.length);
  const contenimento = Math.min(ta.length, tb.length) >= 2 ? (comuni / Math.min(ta.length, tb.length)) * 0.9 : 0;
  return Math.max(sovrapposizione, contenimento);
}

/**
 * Abbina il nome della fattura all'anagrafica. `preferiti` sono i clienti che
 * hanno già statistiche con questa azienda: a parità di nome sono i più
 * probabili. Se due anagrafiche sono quasi pari il risultato è "ambiguo" e
 * la scelta resta all'utente.
 */
export function abbinaAnagrafica(nome: string, clienti: ClienteAnagrafica[], preferiti: Set<string> = new Set()): EsitoCliente {
  const n = normalizzaNome(nome);
  const candidati = clienti
    .map((c) => {
      const base = normalizzaNome(c.nome) === n ? 1 : somiglianzaNomi(nome, c.nome);
      return { cliente: c, punteggio: Math.min(1.2, base + (preferiti.has(c.id) && base >= 0.5 ? 0.15 : 0)) };
    })
    .filter((x) => x.punteggio >= 0.5)
    .sort((a, b) => b.punteggio - a.punteggio)
    .slice(0, 5);
  const esatti = clienti.filter((c) => normalizzaNome(c.nome) === n);
  if (esatti.length === 1) return { esito: "esatto", cliente: esatti[0], candidati };
  if (esatti.length > 1) {
    // Omonimi: decide l'anagrafica che ha già statistiche con l'azienda, se è una sola.
    const pref = esatti.filter((c) => preferiti.has(c.id));
    return pref.length === 1 ? { esito: "esatto", cliente: pref[0], candidati } : { esito: "ambiguo", cliente: null, candidati };
  }
  if (candidati.length === 0) return { esito: "nessuno", cliente: null, candidati };
  const [primo, secondo] = candidati;
  if (secondo && primo.punteggio - secondo.punteggio < 0.1) return { esito: "ambiguo", cliente: null, candidati };
  if (primo.punteggio >= 0.6) return { esito: "probabile", cliente: primo.cliente, candidati };
  return { esito: "ambiguo", cliente: null, candidati };
}

/* ───────────── Riepilogo per mese ───────────── */

export type FatturaVista = Pick<FatturaEsterna, "id" | "cliente_id" | "numero" | "data_documento" | "scadenza" | "pagamento" | "codice_documento" | "tipo_documento" | "stato"> & {
  importoCent: number;
};

export type ClienteMese = { cliente_id: string; fatture: FatturaVista[]; totaleCent: number; giorni: string[] };
export type Mese = { anno: number; mese: number; clienti: ClienteMese[]; fatture: number; totaleCent: number };

/** Riepilogo dell'anno, mese per mese (mese solare), con dettaglio per cliente. */
export function riepilogoAnnuale(fatture: FatturaEsterna[], anno: number): { mesi: Mese[]; clienti: number; fatture: number; totaleCent: number } {
  const mesi: Mese[] = [];
  const clientiAnno = new Set<string>();
  let nAnno = 0;
  let totAnno = 0;
  for (let m = 1; m <= 12; m++) {
    const delMese = fatture
      .filter((f) => inMeseSolare(f.data_documento, anno, m))
      .map((f) => ({ ...f, importoCent: centesimi(f.importo) ?? 0 }))
      .sort((a, b) => a.data_documento.localeCompare(b.data_documento) || a.numero.localeCompare(b.numero));
    const perCliente = new Map<string, ClienteMese>();
    for (const f of delMese) {
      const c = perCliente.get(f.cliente_id) ?? { cliente_id: f.cliente_id, fatture: [], totaleCent: 0, giorni: [] };
      c.fatture.push(f);
      c.totaleCent += f.importoCent;
      c.giorni.push(f.data_documento.slice(8, 10));
      perCliente.set(f.cliente_id, c);
      clientiAnno.add(f.cliente_id);
    }
    const totaleCent = delMese.reduce((t, f) => t + f.importoCent, 0);
    nAnno += delMese.length;
    totAnno += totaleCent;
    mesi.push({ anno, mese: m, clienti: [...perCliente.values()], fatture: delMese.length, totaleCent });
  }
  return { mesi, clienti: clientiAnno.size, fatture: nAnno, totaleCent: totAnno };
}

/* ───────────── Riconciliazione con i progressivi ───────────── */

export type ProgressivoBase = {
  id: string;
  cliente_id: string;
  azienda_id: string;
  periodo_dal: string;
  periodo_al: string;
  fatturato: number | string;
  stato?: string | null;
};

export type EsitoRiconciliazione = {
  cliente_id: string;
  /** Progressivi attivi dello stesso periodo, il più recente per ultimo. */
  progressivi: ProgressivoBase[];
  progressivoCent: number | null;
  fattureCent: number;
  /** fatture − progressivo (centesimi). */
  differenzaCent: number | null;
  esito: "uguale" | "differenza" | "perimetro" | "nuovo";
  nota: string | null;
};

/**
 * Confronta, cliente per cliente, l'ultimo progressivo attivo dell'azienda
 * con le fatture dello stesso periodo. "perimetro" = il periodo del
 * progressivo non copre tutte le fatture dell'elenco (o va oltre la loro
 * ultima data con documenti estranei possibili).
 */
export function riconcilia(
  aziendaId: string,
  perimetro: { dal: string; al: string },
  fatturePerCliente: Map<string, { data: string; importoCent: number }[]>,
  progressivi: ProgressivoBase[],
): EsitoRiconciliazione[] {
  const out: EsitoRiconciliazione[] = [];
  const attivi = progressivi.filter((p) => p.azienda_id === aziendaId && (p.stato ?? "attiva") === "attiva" && p.periodo_dal <= perimetro.al && p.periodo_al >= perimetro.dal);
  const clienti = new Set([...fatturePerCliente.keys(), ...attivi.map((p) => p.cliente_id)]);
  for (const cliente_id of clienti) {
    const fatture = fatturePerCliente.get(cliente_id) ?? [];
    const mieiProg = attivi.filter((p) => p.cliente_id === cliente_id).sort((a, b) => a.periodo_al.localeCompare(b.periodo_al));
    const ultimo = mieiProg[mieiProg.length - 1];
    if (!ultimo) {
      out.push({ cliente_id, progressivi: [], progressivoCent: null, fattureCent: fatture.reduce((t, f) => t + f.importoCent, 0), differenzaCent: null, esito: "nuovo", nota: "Nessun progressivo caricato: le fatture si aggiungono." });
      continue;
    }
    const stessoPeriodo = mieiProg.filter((p) => p.periodo_dal === ultimo.periodo_dal);
    const nelPeriodo = fatture.filter((f) => f.data >= ultimo.periodo_dal && f.data <= ultimo.periodo_al);
    const fuori = fatture.length - nelPeriodo.length;
    const fattureCent = nelPeriodo.reduce((t, f) => t + f.importoCent, 0);
    const progressivoCent = centesimi(ultimo.fatturato) ?? 0;
    const differenzaCent = fattureCent - progressivoCent;
    let esito: EsitoRiconciliazione["esito"] = differenzaCent === 0 ? "uguale" : "differenza";
    const note: string[] = [];
    if (fuori > 0) {
      esito = "perimetro";
      note.push(`${fuori} fatture fuori dal periodo del progressivo (${dataIt(ultimo.periodo_dal)} → ${dataIt(ultimo.periodo_al)}).`);
    }
    if (ultimo.periodo_al > perimetro.al) note.push(`Il progressivo arriva al ${dataIt(ultimo.periodo_al)}, oltre l'ultima fattura dell'elenco (${dataIt(perimetro.al)}).`);
    if (differenzaCent !== 0) note.push(`Differenza fatture − progressivo: ${formatCentesimi(differenzaCent)}.`);
    out.push({ cliente_id, progressivi: stessoPeriodo, progressivoCent, fattureCent, differenzaCent, esito, nota: note.join(" ") || null });
  }
  return out.sort((a, b) => (a.esito === "uguale" ? 1 : 0) - (b.esito === "uguale" ? 1 : 0));
}

/** Ordini dell'app dello stesso cliente+azienda dentro il perimetro. */
export function ordiniSovrapposti<O extends { id: string; cliente_id: string | null; azienda_id: string | null; data_ordine: string | null; status?: string | null }>(
  ordini: O[],
  aziendaId: string,
  clienti: Set<string>,
  perimetro: { dal: string; al: string },
): O[] {
  return ordini.filter((o) => {
    if (o.azienda_id !== aziendaId || !o.cliente_id || !clienti.has(o.cliente_id) || !o.data_ordine) return false;
    if (["annullato", "stand_by"].includes((o.status ?? "").toLowerCase())) return false;
    const d = o.data_ordine.slice(0, 10);
    return d >= perimetro.dal && d <= perimetro.al;
  });
}
