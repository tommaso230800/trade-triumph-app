import { normCodiceProdotto } from "@/lib/codiceProdotto";
import type { RigaProdottoZuegg } from "@/data/prodottiZuegg2026";

/**
 * Import dei prodotti Zuegg dal file verificato, senza doppioni.
 *
 * Ogni riga del file è classificata così:
 * - A, già presente: il codice normalizzato esiste già tra i prodotti Zuegg
 *   attivi (o nella rubrica corrispondenze `prodotti_alias`). Non si tocca.
 * - B, da abbinare: un prodotto Zuegg attivo SENZA codice ha lo stesso nome
 *   (o quasi: stesse parole in qualsiasi ordine, al massimo una lettera di
 *   differenza in una parola lunga; numeri, formati, T6 e marchio sempre
 *   identici). Al prodotto esistente si aggiunge il codice e i campi vuoti.
 * - C, nuovo: nessuna corrispondenza. Si inserisce.
 * Gli abbinamenti non univoci (una riga con più prodotti possibili, o un
 * prodotto possibile per più righe) non si importano: vanno decisi a mano.
 */

/** Pezzi per cartone indicati dall'agente il 03/12/2026, per formato. */
export const PEZZI_PER_FORMATO: Record<string, number> = {
  "200ml": 24,
  "1000ml": 6,
  "3x200ml": 3,
  "24x200ml": 24,
};

export type ProdottoEsistente = {
  id: string;
  nome: string;
  codice: string | null;
  formato: string | null;
  brand_id: string | null;
  pezzi_per_cartone: number | null;
  prezzo_listino: number | null;
  deleted_at: string | null;
};

export type AliasProdotto = { prodotto_id: string; codice_fornitore: string | null };
export type Brand = { id: string; name: string; azienda_id: string | null };

/** Chiave del gruppo per i pezzi non ancora noti (categoria e formato). */
export const gruppoPezzi = (r: RigaProdottoZuegg) => `${r.categoria} · ${r.formato}`;

/** Pezzi per cartone della riga: dal formato, o da quanto inserito dall'agente; altrimenti null. */
export function pezziRiga(r: RigaProdottoZuegg, extra: Record<string, number> = {}): number | null {
  const n = PEZZI_PER_FORMATO[r.formato] ?? extra[gruppoPezzi(r)];
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Listino a pezzo = prezzo cartone / pezzi, a 4 decimali (come gli altri import). */
export const prezzoPezzo = (prezzoCartone: number, pezzi: number) =>
  Math.round((Math.round(prezzoCartone * 100) * 100) / pezzi) / 10000; // in centesimi: niente errori di arrotondamento

const normName = (s?: string | null) =>
  (s || "").toString().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/(\d)\s+(ml|cl|lt|l|gr|g|kg)\b/g, "$1$2")
    .replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();

const ALIAS_MARCHIO: Record<string, string> = { zuegg: "zu", skipper: "sk" };

/** Parole del nome, in ordine, con i marchi in forma breve (Zuegg = ZU, Skipper = SK). */
const paroleNome = (s: string) =>
  normName(s).split(" ").filter(Boolean).map((t) => ALIAS_MARCHIO[t] ?? t).sort();

function distanzaMaxUno(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const restoA = a.slice(i), restoB = b.slice(i);
  return restoA.slice(1) === restoB.slice(1) || restoA.slice(1) === restoB || restoA === restoB.slice(1);
}

/** Nome uguale o quasi: stesse parole, al più una lettera diversa in UNA parola lunga senza cifre. */
export function nomiQuasiUguali(a: string, b: string): boolean {
  const pa = paroleNome(a), pb = paroleNome(b);
  if (!pa.length || pa.length !== pb.length) return false;
  if (pa.join(" ") === pb.join(" ")) return true;
  const soloA = pa.filter((t) => !pb.includes(t));
  const soloB = pb.filter((t) => !pa.includes(t));
  if (soloA.length !== 1 || soloB.length !== 1) return false;
  const [x, y] = [soloA[0], soloB[0]];
  if (/\d/.test(x) || /\d/.test(y) || x.length < 5 || y.length < 5) return false;
  return distanzaMaxUno(x, y);
}

export type RigaA = { riga: RigaProdottoZuegg; prodotto: ProdottoEsistente | null; via: "codice" | "alias" };
export type RigaB = { riga: RigaProdottoZuegg; prodotto: ProdottoEsistente; aggiorna: Record<string, string | number> };
export type RigaC = { riga: RigaProdottoZuegg; pezzi: number | null; prezzo: number | null };
export type RigaDaDecidere = { riga: RigaProdottoZuegg; candidati: ProdottoEsistente[] };

export type ReportImport = {
  A: RigaA[];
  B: RigaB[];
  /** Nuove con pezzi per cartone noti: si possono importare. */
  C: RigaC[];
  /** Nuove senza pezzi per cartone: restano fuori finché l'agente non li indica. */
  senzaPezzi: RigaC[];
  daDecidere: RigaDaDecidere[];
  /** Righe il cui codice è anche su un prodotto Zuegg nel cestino (solo informazione). */
  nelCestino: { riga: RigaProdottoZuegg; prodotto: ProdottoEsistente }[];
  /** Doppioni già presenti tra i prodotti Zuegg attivi. */
  doppioniCodice: ProdottoEsistente[][];
  doppioniNome: ProdottoEsistente[][];
};

function gruppiDoppi(prodotti: ProdottoEsistente[], chiave: (p: ProdottoEsistente) => string) {
  const m = new Map<string, ProdottoEsistente[]>();
  for (const p of prodotti) {
    const k = chiave(p);
    if (!k) continue;
    m.set(k, [...(m.get(k) ?? []), p]);
  }
  return [...m.values()].filter((g) => g.length > 1);
}

/** Brand esistente con il nome del marchio: prima quello dell'azienda, poi quelli generici. Mai creato. */
export function brandPerMarchio(brands: Brand[], marchio: string, aziendaId: string): string | null {
  const stessi = brands.filter((b) => normName(b.name) === normName(marchio));
  return (stessi.find((b) => b.azienda_id === aziendaId) ?? stessi.find((b) => !b.azienda_id))?.id ?? null;
}

const vuoto = (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");

export function classificaRighe(
  righe: RigaProdottoZuegg[],
  prodotti: ProdottoEsistente[],
  alias: AliasProdotto[],
  opzioni: { aziendaId: string; brands?: Brand[]; pezziExtra?: Record<string, number> },
): ReportImport {
  const { aziendaId, brands = [], pezziExtra = {} } = opzioni;
  const attivi = prodotti.filter((p) => !p.deleted_at);
  const cestino = prodotti.filter((p) => !!p.deleted_at);
  const perCodice = new Map<string, ProdottoEsistente>();
  for (const p of attivi) {
    const k = normCodiceProdotto(p.codice);
    if (k && !perCodice.has(k)) perCodice.set(k, p);
  }
  const perAlias = new Map<string, ProdottoEsistente | null>();
  for (const a of alias) {
    const k = normCodiceProdotto(a.codice_fornitore);
    if (k && !perAlias.has(k)) perAlias.set(k, attivi.find((p) => p.id === a.prodotto_id) ?? null);
  }
  const senzaCodice = attivi.filter((p) => !normCodiceProdotto(p.codice));

  const report: ReportImport = { A: [], B: [], C: [], senzaPezzi: [], daDecidere: [], nelCestino: [], doppioniCodice: [], doppioniNome: [] };
  const candidatiPerRiga = new Map<RigaProdottoZuegg, ProdottoEsistente[]>();

  for (const r of righe) {
    const k = normCodiceProdotto(r.codice);
    const inCestino = cestino.find((p) => normCodiceProdotto(p.codice) === k);
    if (inCestino) report.nelCestino.push({ riga: r, prodotto: inCestino });
    if (perCodice.has(k)) { report.A.push({ riga: r, prodotto: perCodice.get(k)!, via: "codice" }); continue; }
    if (perAlias.has(k)) { report.A.push({ riga: r, prodotto: perAlias.get(k)!, via: "alias" }); continue; }
    candidatiPerRiga.set(r, senzaCodice.filter((p) => nomiQuasiUguali(p.nome, r.nome)));
  }

  // Un prodotto può essere abbinato a una sola riga e viceversa.
  const righePerProdotto = new Map<string, number>();
  for (const c of candidatiPerRiga.values()) for (const p of c) righePerProdotto.set(p.id, (righePerProdotto.get(p.id) ?? 0) + 1);

  for (const [r, candidati] of candidatiPerRiga) {
    const pezzi = pezziRiga(r, pezziExtra);
    if (candidati.length === 0) {
      const c: RigaC = { riga: r, pezzi, prezzo: pezzi ? prezzoPezzo(r.prezzoCartone, pezzi) : null };
      (pezzi ? report.C : report.senzaPezzi).push(c);
    } else if (candidati.length === 1 && righePerProdotto.get(candidati[0].id) === 1) {
      const p = candidati[0];
      const aggiorna: Record<string, string | number> = { codice: r.codice };
      if (vuoto(p.formato)) aggiorna.formato = r.formato;
      const brandId = brandPerMarchio(brands, r.marchio, aziendaId);
      if (vuoto(p.brand_id) && brandId) aggiorna.brand_id = brandId;
      // Listino vuoto: si compila solo se i pezzi del prodotto coincidono con quelli noti.
      if (!Number(p.prezzo_listino) && pezzi && p.pezzi_per_cartone === pezzi) aggiorna.prezzo_listino = prezzoPezzo(r.prezzoCartone, pezzi);
      report.B.push({ riga: r, prodotto: p, aggiorna });
    } else {
      report.daDecidere.push({ riga: r, candidati });
    }
  }

  report.doppioniCodice = gruppiDoppi(attivi, (p) => normCodiceProdotto(p.codice));
  report.doppioniNome = gruppiDoppi(attivi, (p) => normName(p.nome));
  return report;
}

export type NuovoProdotto = {
  codice: string;
  nome: string;
  formato: string;
  pezzi_per_cartone: number;
  prezzo_listino: number;
  brand_id: string | null;
};

/** Prodotti da inserire (solo righe C con pezzi noti). */
export function nuoviProdotti(report: ReportImport, brands: Brand[], aziendaId: string): NuovoProdotto[] {
  return report.C.map(({ riga, pezzi, prezzo }) => ({
    codice: riga.codice,
    nome: riga.nome,
    formato: riga.formato,
    pezzi_per_cartone: pezzi!,
    prezzo_listino: prezzo!,
    brand_id: brandPerMarchio(brands, riga.marchio, aziendaId),
  }));
}
