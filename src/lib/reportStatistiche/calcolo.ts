/**
 * Report Statistiche — calcolo (funzioni pure, nessun accesso al database).
 *
 * Stessa regola delle funzioni SQL `product_sales_stats` e
 * `product_sales_coverage` (migrazioni 0021/0022) usate dalla pagina
 * Statistiche, riscritta riga per riga così da poter scendere al dettaglio
 * cliente × prodotto × mese che le funzioni SQL non restituiscono:
 *
 * - ordini inclusi: fuori cestino, esclusi "annullato" e "stand_by";
 * - data: data_ordine, altrimenti data_conferma, altrimenti created_at;
 * - valore netto riga = quantità in pezzi × prezzo storico della riga × sconti a cascata;
 * - il totale dell'ordine è ripartito sulle righe in proporzione al netto
 *   (gli omaggi valgono 0 e sono contati a parte);
 * - pezzi = cartoni × pezzi per cartone della riga (o del catalogo per le righe
 *   vecchie) + pezzi sfusi.
 *
 * Il generatore confronta poi i totali per prodotto con quelli restituiti dalla
 * funzione SQL della pagina: se non coincidono il PDF non è dichiarato completo.
 */

import { comparisonRange, matchesSearch, type DateRange } from "@/lib/productStats";
import { formatNumber } from "@/lib/format";

// ─── Dati grezzi (come arrivano dal database) ────────────────────────────────

export interface OrdineRaw {
  id: string;
  cliente_id: string | null;
  azienda_id: string | null;
  data_ordine: string | null;
  data_conferma: string | null;
  created_at: string | null;
  totale: number | string | null;
  status: string | null;
}

export interface RigaRaw {
  id: string;
  ordine_id: string;
  prodotto_id: string | null;
  quantita_cartoni: number | null;
  quantita_pezzi: number | null;
  pezzi_per_cartone: number | null;
  prezzo_unitario: number | string | null;
  sc1: number | string | null;
  sc2: number | string | null;
  sc3: number | string | null;
  is_omaggio: boolean | null;
}

export interface ProdottoInfo {
  id: string;
  nome: string | null;
  codice: string | null;
  formato: string | null;
  azienda_id: string | null;
  brand_id: string | null;
  pezzi_per_cartone: number | null;
  deleted_at: string | null;
}

export interface ClienteInfo { id: string; nome: string | null; citta: string | null; provincia: string | null; deleted_at: string | null }
export interface AziendaInfo { id: string; nome: string; logo_url: string | null; deleted_at: string | null }
export interface BrandInfo { id: string; name: string }

/** "1 cliente", "3 clienti" (numero formattato all'italiana). */
export const plurale = (n: number, uno: string, molti: string) => `${formatNumber(n)} ${n === 1 ? uno : molti}`;

export const STATI_ESCLUSI_REPORT = ["annullato", "stand_by"];

const num = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** Data contabile dell'ordine (come COALESCE(data_ordine, data_conferma, created_at::date)). */
export function dataContabile(o: Pick<OrdineRaw, "data_ordine" | "data_conferma" | "created_at">): string | null {
  const d = o.data_ordine || o.data_conferma || (o.created_at ? o.created_at.slice(0, 10) : null);
  return d ? d.slice(0, 10) : null;
}

export const ordineIncluso = (o: Pick<OrdineRaw, "status">) => !STATI_ESCLUSI_REPORT.includes(String(o.status ?? ""));

// ─── Ripartizione del totale ordine sulle righe ──────────────────────────────

export interface RigaRipartita {
  riga_id: string;
  prodotto_id: string;
  omaggio: boolean;
  valore: number;
  cartoni: number;
  sfusi: number;
  pezzi: number;
  omaggioCartoni: number;
  omaggioPezzi: number;
  /** Cartoni venduti senza pezzi per cartone: i pezzi della riga sono incompleti. */
  senzaConfezione: boolean;
  /** Prezzo unitario storico (al pezzo) e sconti salvati nella riga. */
  prezzoNettoPezzo: number;
}

export function ripartisciOrdine(totaleOrdine: number, righe: RigaRaw[], prodotti: Map<string, ProdottoInfo>): { righe: RigaRipartita[]; attribuito: number; conDettaglio: boolean } {
  const totale = num(totaleOrdine);
  const base = righe.map((r) => {
    const p = r.prodotto_id ? prodotti.get(r.prodotto_id) : undefined;
    const grezzo = r.pezzi_per_cartone ?? p?.pezzi_per_cartone ?? null;
    const ppc = grezzo ? num(grezzo) || null : null; // NULLIF(..., 0)
    const cart = num(r.quantita_cartoni);
    const sfusi = num(r.quantita_pezzi);
    const sconto = (1 - num(r.sc1) / 100) * (1 - num(r.sc2) / 100) * (1 - num(r.sc3) / 100);
    const prezzo = num(r.prezzo_unitario);
    const netto = (sfusi + cart * (ppc ?? 1)) * prezzo * sconto;
    return { r, ppc, cart, sfusi, netto, prezzoNetto: prezzo * sconto, omaggio: !!r.is_omaggio };
  });
  const tot = base.reduce((s, b) => s + (b.omaggio ? 0 : b.netto), 0);
  // Ordine con dettaglio: almeno una riga prodotto non omaggio con valore > 0 (come product_sales_coverage).
  const conDettaglio = base.some((b) => b.r.prodotto_id && !b.omaggio && b.netto > 0);
  const out: RigaRipartita[] = [];
  let attribuito = 0;
  for (const b of base) {
    if (!b.r.prodotto_id) continue;
    const valore = b.omaggio || tot <= 0 || totale <= 0 ? 0 : (b.netto / tot) * totale;
    attribuito += valore;
    out.push({
      riga_id: b.r.id,
      prodotto_id: b.r.prodotto_id,
      omaggio: b.omaggio,
      valore,
      cartoni: b.omaggio ? 0 : b.cart,
      sfusi: b.omaggio ? 0 : b.sfusi,
      pezzi: b.omaggio ? 0 : b.sfusi + b.cart * (b.ppc ?? 0),
      omaggioCartoni: b.omaggio ? b.cart : 0,
      omaggioPezzi: b.omaggio ? b.sfusi + b.cart * (b.ppc ?? 0) : 0,
      senzaConfezione: b.cart > 0 && b.ppc == null,
      prezzoNettoPezzo: b.prezzoNetto,
    });
  }
  return { righe: out, attribuito, conDettaglio };
}

// ─── Fatti: una voce per riga d'ordine ripartita ─────────────────────────────

export type Periodo = "curr" | "prev";

export interface Fatto extends RigaRipartita {
  periodo: Periodo;
  ordine_id: string;
  data: string;
  /** Mese relativo all'inizio del periodo (0 = primo mese). */
  mese: number;
  azienda_id: string;
  cliente_id: string;
}

/** Valore di ordini senza dettaglio prodotto: resta del cliente, non dei prodotti. */
export interface NonAttribuito { periodo: Periodo; ordine_id: string; cliente_id: string; azienda_id: string; valore: number; data: string }

export const SENZA_AZIENDA = "__senza_azienda";
export const SENZA_CLIENTE = "__senza_cliente";

export const meseRelativo = (data: string, inizio: string) =>
  (Number(data.slice(0, 4)) - Number(inizio.slice(0, 4))) * 12 + (Number(data.slice(5, 7)) - Number(inizio.slice(5, 7)));

export interface FiltriReport {
  periodo: DateRange;
  /** null = nessun confronto. */
  annoConfronto: number | null;
  aziendaId: string | null;
  clienteId: string | null;
  prodottoId: string | null;
  /** Ricerca testuale della pagina (nome o codice prodotto). */
  ricerca: string;
}

export function periodoConfronto(f: Pick<FiltriReport, "periodo" | "annoConfronto">): DateRange | null {
  return f.annoConfronto == null ? null : comparisonRange(f.periodo, f.annoConfronto);
}

export interface InputCalcolo {
  filtri: FiltriReport;
  ordini: OrdineRaw[];
  righe: RigaRaw[];
  prodotti: Map<string, ProdottoInfo>;
}

export interface Copertura { ordini: number; valoreOrdini: number; ordiniConRighe: number; valoreConRighe: number; ordiniSenzaRighe: number; valoreSenzaRighe: number }

const coperturaVuota = (): Copertura => ({ ordini: 0, valoreOrdini: 0, ordiniConRighe: 0, valoreConRighe: 0, ordiniSenzaRighe: 0, valoreSenzaRighe: 0 });

export interface RisultatoFatti {
  fatti: Fatto[];
  nonAttribuiti: NonAttribuito[];
  copertura: Record<Periodo, Copertura>;
}

/** Trasforma ordini e righe in fatti dei due periodi, applicando tutti i filtri della pagina. */
export function costruisciFatti(input: InputCalcolo): RisultatoFatti {
  const { filtri, prodotti } = input;
  const prev = periodoConfronto(filtri);
  const righePerOrdine = new Map<string, RigaRaw[]>();
  for (const r of input.righe) {
    const l = righePerOrdine.get(r.ordine_id);
    if (l) l.push(r);
    else righePerOrdine.set(r.ordine_id, [r]);
  }
  const filtroProdotto = (pid: string) => {
    if (filtri.prodottoId && pid !== filtri.prodottoId) return false;
    if (filtri.ricerca.trim()) {
      const p = prodotti.get(pid);
      return matchesSearch({ nome: p?.nome ?? null, codice: p?.codice ?? null }, filtri.ricerca);
    }
    return true;
  };
  const filtraSoloProdotti = !!filtri.prodottoId || !!filtri.ricerca.trim();
  const fatti: Fatto[] = [];
  const nonAttribuiti: NonAttribuito[] = [];
  const copertura: Record<Periodo, Copertura> = { curr: coperturaVuota(), prev: coperturaVuota() };
  const visti = new Set<string>();
  for (const o of input.ordini) {
    if (visti.has(o.id)) continue;
    visti.add(o.id);
    if (!ordineIncluso(o)) continue;
    const data = dataContabile(o);
    if (!data) continue;
    if (filtri.aziendaId && o.azienda_id !== filtri.aziendaId) continue;
    if (filtri.clienteId && o.cliente_id !== filtri.clienteId) continue;
    let periodo: Periodo | null = null;
    let inizio = filtri.periodo.from;
    if (data >= filtri.periodo.from && data <= filtri.periodo.to) periodo = "curr";
    else if (prev && data >= prev.from && data <= prev.to) { periodo = "prev"; inizio = prev.from; }
    if (!periodo) continue;
    const totale = num(o.totale);
    const rip = ripartisciOrdine(totale, righePerOrdine.get(o.id) ?? [], prodotti);
    const c = copertura[periodo];
    c.ordini++; c.valoreOrdini += totale;
    if (rip.conDettaglio) { c.ordiniConRighe++; c.valoreConRighe += totale; } else { c.ordiniSenzaRighe++; c.valoreSenzaRighe += totale; }
    const mese = meseRelativo(data, inizio);
    const cliente_id = o.cliente_id ?? SENZA_CLIENTE;
    for (const r of rip.righe) {
      if (!filtroProdotto(r.prodotto_id)) continue;
      const azienda_id = prodotti.get(r.prodotto_id)?.azienda_id ?? o.azienda_id ?? SENZA_AZIENDA;
      fatti.push({ ...r, periodo, ordine_id: o.id, data, mese, azienda_id, cliente_id });
    }
    const residuo = totale - rip.attribuito;
    if (!filtraSoloProdotti && residuo > 0.005) {
      nonAttribuiti.push({ periodo, ordine_id: o.id, cliente_id, azienda_id: o.azienda_id ?? SENZA_AZIENDA, valore: residuo, data });
    }
  }
  return { fatti, nonAttribuiti, copertura };
}

// ─── Misure aggregate ────────────────────────────────────────────────────────

export interface Misure {
  valore: number;
  cartoni: number;
  sfusi: number;
  pezzi: number;
  omaggioCartoni: number;
  omaggioPezzi: number;
  righe: number;
  righeSenzaConfezione: number;
  ordini: number;
  /** Data dell'ultimo ordine con questa voce. */
  ultimaData: string | null;
}

export const misureVuote = (): Misure => ({ valore: 0, cartoni: 0, sfusi: 0, pezzi: 0, omaggioCartoni: 0, omaggioPezzi: 0, righe: 0, righeSenzaConfezione: 0, ordini: 0, ultimaData: null });

class Accumulo {
  m = misureVuote();
  private ordini = new Set<string>();
  aggiungi(f: Fatto) {
    const m = this.m;
    m.valore += f.valore; m.cartoni += f.cartoni; m.sfusi += f.sfusi; m.pezzi += f.pezzi;
    m.omaggioCartoni += f.omaggioCartoni; m.omaggioPezzi += f.omaggioPezzi;
    m.righe++;
    if (f.senzaConfezione && !f.omaggio) m.righeSenzaConfezione++;
    this.ordini.add(f.ordine_id);
    m.ordini = this.ordini.size;
    if (!m.ultimaData || f.data > m.ultimaData) m.ultimaData = f.data;
  }
}

export interface Coppia { curr: Misure; prev: Misure }

/** Raggruppa i fatti per chiave, separando periodo corrente e confronto. */
export function aggrega(fatti: Fatto[], chiave: (f: Fatto) => string): Map<string, Coppia> {
  const acc = new Map<string, { curr: Accumulo; prev: Accumulo }>();
  for (const f of fatti) {
    const k = chiave(f);
    let a = acc.get(k);
    if (!a) { a = { curr: new Accumulo(), prev: new Accumulo() }; acc.set(k, a); }
    a[f.periodo].aggiungi(f);
  }
  const out = new Map<string, Coppia>();
  for (const [k, a] of acc) out.set(k, { curr: a.curr.m, prev: a.prev.m });
  return out;
}

export const totaleFatti = (fatti: Fatto[]): Coppia => aggrega(fatti, () => "t").get("t") ?? { curr: misureVuote(), prev: misureVuote() };

// ─── Variazioni e stati ──────────────────────────────────────────────────────

export type Variazione =
  | { tipo: "nd" } // confronto non disponibile
  | { tipo: "nessuno" } // zero in entrambi i periodi
  | { tipo: "nuovo"; diff: number }
  | { tipo: "perso"; diff: number; pct: -100 }
  | { tipo: "pct"; diff: number; pct: number };

export function variazione(curr: number, prev: number, confronto: boolean): Variazione {
  if (!confronto) return { tipo: "nd" };
  const c = num(curr), p = num(prev);
  const eps = 0.005;
  if (Math.abs(c) < eps && Math.abs(p) < eps) return { tipo: "nessuno" };
  if (Math.abs(p) < eps) return { tipo: "nuovo", diff: c };
  if (Math.abs(c) < eps) return { tipo: "perso", diff: -p, pct: -100 };
  return { tipo: "pct", diff: c - p, pct: ((c - p) / Math.abs(p)) * 100 };
}

/** Soglia sotto la quale una variazione è considerata stabile (in %). */
export const SOGLIA_STABILE = 5;

export type Stato = "NUOVO" | "IN CRESCITA" | "IN CALO" | "NON RIORDINATO" | "STABILE";

export function statoDa(v: Variazione): Stato | null {
  switch (v.tipo) {
    case "nuovo": return "NUOVO";
    case "perso": return "NON RIORDINATO";
    case "pct": return v.pct >= SOGLIA_STABILE ? "IN CRESCITA" : v.pct <= -SOGLIA_STABILE ? "IN CALO" : "STABILE";
    default: return null;
  }
}

// ─── Modello del report ──────────────────────────────────────────────────────

export interface RigaProdotto {
  id: string;
  nome: string;
  codice: string | null;
  formato: string | null;
  linea: string;
  azienda_id: string;
  attivo: boolean;
  curr: Misure;
  prev: Misure;
  clientiCurr: number;
  clientiPrev: number;
  stato: Stato | null;
  /** Prodotto del catalogo senza vendite in nessuno dei due periodi. */
  maiVenduto: boolean;
}

export interface RigaClienteProdotto extends Omit<RigaProdotto, "clientiCurr" | "clientiPrev"> {
  /** Aggiunto solo per mostrare il catalogo completo del cliente (nessuna vendita). */
  daCatalogo: boolean;
}

/** "attivo": ha ordini nel periodo ma non c'è un confronto per dire se cresce o cala. */
export type StatoCliente = "nuovo" | "riattivato" | "perso" | "in crescita" | "in calo" | "stabile" | "attivo" | "inattivo";

export interface RigaCliente {
  id: string;
  nome: string;
  citta: string | null;
  curr: Misure;
  prev: Misure;
  nonAttribuitoCurr: number;
  nonAttribuitoPrev: number;
  stato: StatoCliente;
  referenzeCurr: number;
  referenzePrev: number;
}

export interface BloccoCliente extends RigaCliente {
  prodotti: RigaClienteProdotto[];
}

export interface BloccoAzienda {
  id: string;
  nome: string;
  logo_url: string | null;
  curr: Misure;
  prev: Misure;
  nonAttribuitoCurr: number;
  nonAttribuitoPrev: number;
  prodotti: RigaProdotto[];
  maiVenduti: RigaProdotto[];
  clienti: BloccoCliente[];
  mesi: RigaMese[];
}

export interface RigaMese { indice: number; etichetta: string; anno: number; mese: number; curr: Misure; prev: Misure }

export type OrdinaProdotti = "valore" | "cartoni" | "variazione" | "nome" | "codice";
export type OrdinaClienti = "valore" | "variazione" | "nome";

export interface OpzioniModello {
  /** Catalogo dell'azienda: i prodotti mai venduti finiscono nella loro sezione. */
  includiMaiVenduti: boolean;
  /** Per ogni cliente, anche i prodotti del catalogo che non ha mai acquistato. */
  catalogoPerCliente: boolean;
  /** Clienti in anagrafica senza vendite nei due periodi (nella classifica). */
  anagraficaCompleta: boolean;
  ordinaProdotti: OrdinaProdotti;
  ordinaClienti: OrdinaClienti;
}

export const OPZIONI_PREDEFINITE: OpzioniModello = {
  includiMaiVenduti: true,
  catalogoPerCliente: false,
  anagraficaCompleta: false,
  ordinaProdotti: "valore",
  ordinaClienti: "valore",
};

export interface Anagrafiche {
  aziende: Map<string, AziendaInfo>;
  clienti: Map<string, ClienteInfo>;
  brands: Map<string, BrandInfo>;
  /** Catalogo attivo (deleted_at nullo) delle aziende nel perimetro. */
  catalogo: ProdottoInfo[];
  /** Primo ordine incluso di ogni cliente nel perimetro (per nuovi/riattivati). */
  primoOrdineCliente: Map<string, string>;
  /** Data del primo ordine registrato nel perimetro (per segnalare storico incompleto). */
  /** Primo ordine registrato nel CRM: inizio dello storico disponibile. */
  primoOrdine: string | null;
}

export interface Modello {
  filtri: FiltriReport;
  periodoPrev: DateRange | null;
  /** Il periodo di confronto ha dati con dettaglio prodotto. */
  confronto: boolean;
  totale: Coppia;
  copertura: Record<Periodo, Copertura>;
  nonAttribuitoCurr: number;
  nonAttribuitoPrev: number;
  mesi: RigaMese[];
  aziende: BloccoAzienda[];
  prodotti: RigaProdotto[];
  clienti: RigaCliente[];
  conteggiClienti: Record<StatoCliente, number> & { attivi: number; attiviPrev: number };
  quote: { top5: number; top10: number; clientiPer80: number };
  avvisi: string[];
  storicoIncompleto: string | null;
}

const MESI_BREVI = ["Gen", "Feb", "Mar", "Apr", "Mag", "Giu", "Lug", "Ago", "Set", "Ott", "Nov", "Dic"];

export function mesiDelPeriodo(p: DateRange): { indice: number; anno: number; mese: number; etichetta: string }[] {
  const n = meseRelativo(p.to, p.from);
  const y0 = Number(p.from.slice(0, 4)), m0 = Number(p.from.slice(5, 7));
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = m0 - 1 + i;
    const anno = y0 + Math.floor(t / 12), mese = (t % 12) + 1;
    out.push({ indice: i, anno, mese, etichetta: `${MESI_BREVI[mese - 1]}${n >= 12 ? ` ${String(anno).slice(2)}` : ""}` });
  }
  return out;
}

const confrontaNome = (a: string, b: string) => a.localeCompare(b, "it", { sensitivity: "base" });

function ordinaRigheProdotto<T extends Pick<RigaProdotto, "nome" | "codice" | "curr" | "prev">>(righe: T[], per: OrdinaProdotti): T[] {
  return [...righe].sort((a, b) => {
    let d = 0;
    if (per === "valore") d = b.curr.valore - a.curr.valore || b.prev.valore - a.prev.valore;
    else if (per === "cartoni") d = b.curr.cartoni - a.curr.cartoni || b.prev.cartoni - a.prev.cartoni;
    else if (per === "variazione") d = (b.curr.valore - b.prev.valore) - (a.curr.valore - a.prev.valore);
    else if (per === "codice") d = confrontaNome(a.codice ?? "~", b.codice ?? "~");
    return d || confrontaNome(a.nome, b.nome);
  });
}

function ordinaClienti<T extends Pick<RigaCliente, "nome" | "curr" | "prev">>(righe: T[], per: OrdinaClienti): T[] {
  return [...righe].sort((a, b) => {
    let d = 0;
    if (per === "valore") d = b.curr.valore - a.curr.valore || b.prev.valore - a.prev.valore;
    else if (per === "variazione") d = (b.curr.valore - b.prev.valore) - (a.curr.valore - a.prev.valore);
    return d || confrontaNome(a.nome, b.nome);
  });
}

export function statoCliente(curr: Misure, prev: Misure, confronto: boolean, primo: string | undefined, periodo: DateRange, periodoPrev: DateRange | null, inizioStorico?: string | null): StatoCliente {
  const attivo = curr.ordini > 0;
  const attivoPrima = prev.ordini > 0;
  // "Nuovo" solo se il CRM ha ordini precedenti al periodo: se lo storico parte
  // dentro il periodo, ogni cliente sembrerebbe nuovo senza esserlo.
  const storicoNoto = !inizioStorico || inizioStorico < periodo.from;
  if (attivo && storicoNoto && (!primo || primo >= periodo.from)) return "nuovo";
  if (!confronto || !periodoPrev) return attivo ? "attivo" : "inattivo";
  if (attivo && !attivoPrima) return "riattivato";
  if (!attivo && attivoPrima) return "perso";
  if (!attivo) return "inattivo";
  const s = statoDa(variazione(curr.valore, prev.valore, true));
  return s === "IN CRESCITA" ? "in crescita" : s === "IN CALO" ? "in calo" : "stabile";
}

const nomeProdotto = (p: ProdottoInfo | undefined) => p?.nome ?? "Prodotto non più in catalogo";
const nomeCliente = (c: ClienteInfo | undefined, id: string) => (id === SENZA_CLIENTE ? "Ordini senza cliente" : c?.nome ?? "Cliente non più in anagrafica");

/** Costruisce l'intero modello del report a partire dai fatti. */
export function costruisciModello(
  ris: RisultatoFatti,
  filtri: FiltriReport,
  prodotti: Map<string, ProdottoInfo>,
  ana: Anagrafiche,
  opz: OpzioniModello = OPZIONI_PREDEFINITE,
): Modello {
  const periodoPrev = periodoConfronto(filtri);
  const { fatti } = ris;
  // Come la pagina: il confronto esiste se il periodo precedente ha ordini con dettaglio prodotto.
  const confronto = !!periodoPrev && ris.copertura.prev.ordiniConRighe > 0;
  const linea = (pid: string) => {
    const b = prodotti.get(pid)?.brand_id;
    return (b && ana.brands.get(b)?.name) || "Senza linea";
  };

  const perProdotto = aggrega(fatti, (f) => f.prodotto_id);
  const clientiPerProdotto = new Map<string, { curr: Set<string>; prev: Set<string> }>();
  for (const f of fatti) {
    let s = clientiPerProdotto.get(f.prodotto_id);
    if (!s) { s = { curr: new Set(), prev: new Set() }; clientiPerProdotto.set(f.prodotto_id, s); }
    if (f.valore > 0 || f.cartoni > 0 || f.sfusi > 0) s[f.periodo].add(f.cliente_id);
  }
  const rigaProdotto = (pid: string, c: Coppia, maiVenduto = false): RigaProdotto => {
    const p = prodotti.get(pid);
    const cp = clientiPerProdotto.get(pid);
    return {
      id: pid, nome: nomeProdotto(p), codice: p?.codice ?? null, formato: p?.formato ?? null, linea: linea(pid),
      azienda_id: p?.azienda_id ?? SENZA_AZIENDA, attivo: !!p && !p.deleted_at, curr: c.curr, prev: c.prev,
      clientiCurr: cp?.curr.size ?? 0, clientiPrev: cp?.prev.size ?? 0,
      stato: maiVenduto ? null : statoDa(variazione(c.curr.valore, c.prev.valore, confronto)), maiVenduto,
    };
  };
  const prodottiRighe = [...perProdotto].map(([pid, c]) => rigaProdotto(pid, c));

  // Catalogo: prodotti del perimetro mai venduti nei due periodi.
  const maiVenduti: RigaProdotto[] = [];
  if (opz.includiMaiVenduti) {
    for (const p of ana.catalogo) {
      if (perProdotto.has(p.id)) continue;
      if (filtri.aziendaId && p.azienda_id !== filtri.aziendaId) continue;
      if (filtri.prodottoId && p.id !== filtri.prodottoId) continue;
      if (filtri.ricerca.trim() && !matchesSearch(p, filtri.ricerca)) continue;
      maiVenduti.push(rigaProdotto(p.id, { curr: misureVuote(), prev: misureVuote() }, true));
    }
  }

  // Non attribuito (ordini senza dettaglio prodotto) per cliente e per azienda.
  const naCliente = new Map<string, { curr: number; prev: number }>();
  const naAzienda = new Map<string, { curr: number; prev: number }>();
  const naAziendaCliente = new Map<string, { curr: number; prev: number }>();
  const add = (m: Map<string, { curr: number; prev: number }>, k: string, p: Periodo, v: number) => {
    const x = m.get(k) ?? { curr: 0, prev: 0 };
    x[p] += v;
    m.set(k, x);
  };
  for (const n of ris.nonAttribuiti) {
    add(naCliente, n.cliente_id, n.periodo, n.valore);
    add(naAzienda, n.azienda_id, n.periodo, n.valore);
    add(naAziendaCliente, `${n.azienda_id}|${n.cliente_id}`, n.periodo, n.valore);
  }

  // Clienti (classifica generale).
  const perCliente = aggrega(fatti, (f) => f.cliente_id);
  const referenze = (k: string, sel: (f: Fatto) => string) => {
    const m = new Map<string, { curr: Set<string>; prev: Set<string> }>();
    for (const f of fatti) {
      const key = sel(f);
      let s = m.get(key);
      if (!s) { s = { curr: new Set(), prev: new Set() }; m.set(key, s); }
      if (f.valore > 0 || f.cartoni > 0 || f.sfusi > 0) s[f.periodo].add(f.prodotto_id);
    }
    return m;
  };
  const refCliente = referenze("c", (f) => f.cliente_id);
  const idsClienti = new Set<string>([...perCliente.keys(), ...naCliente.keys()]);
  if (opz.anagraficaCompleta && !filtri.clienteId) for (const c of ana.clienti.values()) if (!c.deleted_at) idsClienti.add(c.id);
  const rigaCliente = (cid: string, c: Coppia, na: { curr: number; prev: number } | undefined, ref: { curr: Set<string>; prev: Set<string> } | undefined): RigaCliente => {
    const info = ana.clienti.get(cid);
    return {
      id: cid, nome: nomeCliente(info, cid), citta: info?.citta ?? null, curr: c.curr, prev: c.prev,
      nonAttribuitoCurr: na?.curr ?? 0, nonAttribuitoPrev: na?.prev ?? 0,
      stato: statoCliente(c.curr, c.prev, confronto, ana.primoOrdineCliente.get(cid), filtri.periodo, periodoPrev, ana.primoOrdine),
      referenzeCurr: ref?.curr.size ?? 0, referenzePrev: ref?.prev.size ?? 0,
    };
  };
  const vuoto = (): Coppia => ({ curr: misureVuote(), prev: misureVuote() });
  const clienti = ordinaClienti([...idsClienti].map((cid) => rigaCliente(cid, perCliente.get(cid) ?? vuoto(), naCliente.get(cid), refCliente.get(cid))), opz.ordinaClienti);

  const conteggi = { nuovo: 0, riattivato: 0, perso: 0, "in crescita": 0, "in calo": 0, stabile: 0, attivo: 0, inattivo: 0, attivi: 0, attiviPrev: 0 };
  for (const c of clienti) {
    conteggi[c.stato]++;
    if (c.curr.ordini > 0) conteggi.attivi++;
    if (c.prev.ordini > 0) conteggi.attiviPrev++;
  }
  const totale = totaleFatti(fatti);
  const perValore = [...clienti].sort((a, b) => b.curr.valore - a.curr.valore);
  const quota = (n: number) => (totale.curr.valore > 0 ? perValore.slice(0, n).reduce((s, c) => s + c.curr.valore, 0) / totale.curr.valore * 100 : 0);
  let cumul = 0, clientiPer80 = 0;
  for (const c of perValore) {
    if (totale.curr.valore <= 0 || cumul >= totale.curr.valore * 0.8 - 1e-9) break;
    cumul += c.curr.valore;
    clientiPer80++;
  }

  // Mesi.
  const perMese = aggrega(fatti, (f) => String(f.mese));
  const righeMese = (mm: Map<string, Coppia>): RigaMese[] =>
    mesiDelPeriodo(filtri.periodo).map((m) => ({ ...m, curr: mm.get(String(m.indice))?.curr ?? misureVuote(), prev: mm.get(String(m.indice))?.prev ?? misureVuote() }));

  // Aziende → prodotti, clienti → prodotti.
  const perAzienda = aggrega(fatti, (f) => f.azienda_id);
  const idsAziende = new Set<string>([...perAzienda.keys(), ...naAzienda.keys(), ...maiVenduti.map((p) => p.azienda_id)]);
  if (filtri.aziendaId) for (const k of [...idsAziende]) if (k !== filtri.aziendaId) idsAziende.delete(k);
  const perAziendaCliente = aggrega(fatti, (f) => `${f.azienda_id}|${f.cliente_id}`);
  const perAziendaClienteProdotto = aggrega(fatti, (f) => `${f.azienda_id}|${f.cliente_id}|${f.prodotto_id}`);
  const perAziendaMese = aggrega(fatti, (f) => `${f.azienda_id}|${f.mese}`);
  const refAziendaCliente = referenze("ac", (f) => `${f.azienda_id}|${f.cliente_id}`);
  const catalogoAzienda = new Map<string, ProdottoInfo[]>();
  for (const p of ana.catalogo) {
    if (!p.azienda_id) continue;
    if (filtri.prodottoId && p.id !== filtri.prodottoId) continue;
    if (filtri.ricerca.trim() && !matchesSearch(p, filtri.ricerca)) continue;
    const l = catalogoAzienda.get(p.azienda_id) ?? [];
    l.push(p);
    catalogoAzienda.set(p.azienda_id, l);
  }

  const aziende: BloccoAzienda[] = [...idsAziende].map((aid) => {
    const info = ana.aziende.get(aid);
    const c = perAzienda.get(aid) ?? vuoto();
    const prodottiAz = ordinaRigheProdotto(prodottiRighe.filter((p) => p.azienda_id === aid), opz.ordinaProdotti);
    const clientiIds = new Set<string>();
    for (const k of perAziendaCliente.keys()) if (k.startsWith(`${aid}|`)) clientiIds.add(k.slice(aid.length + 1));
    for (const k of naAziendaCliente.keys()) if (k.startsWith(`${aid}|`)) clientiIds.add(k.slice(aid.length + 1));
    const blocchi: BloccoCliente[] = [...clientiIds].map((cid) => {
      const base = rigaCliente(cid, perAziendaCliente.get(`${aid}|${cid}`) ?? vuoto(), naAziendaCliente.get(`${aid}|${cid}`), refAziendaCliente.get(`${aid}|${cid}`));
      const righe: RigaClienteProdotto[] = [];
      for (const [k, cp] of perAziendaClienteProdotto) {
        if (!k.startsWith(`${aid}|${cid}|`)) continue;
        const pid = k.slice(aid.length + cid.length + 2);
        const p = prodotti.get(pid);
        righe.push({
          id: pid, nome: nomeProdotto(p), codice: p?.codice ?? null, formato: p?.formato ?? null, linea: linea(pid), azienda_id: aid,
          attivo: !!p && !p.deleted_at, curr: cp.curr, prev: cp.prev, stato: statoDa(variazione(cp.curr.valore, cp.prev.valore, confronto)),
          maiVenduto: false, daCatalogo: false,
        });
      }
      if (opz.catalogoPerCliente) {
        const presenti = new Set(righe.map((r) => r.id));
        for (const p of catalogoAzienda.get(aid) ?? []) {
          if (presenti.has(p.id)) continue;
          righe.push({
            id: p.id, nome: nomeProdotto(p), codice: p.codice, formato: p.formato, linea: linea(p.id), azienda_id: aid, attivo: true,
            curr: misureVuote(), prev: misureVuote(), stato: null, maiVenduto: true, daCatalogo: true,
          });
        }
      }
      return { ...base, prodotti: ordinaRigheProdotto(righe, opz.ordinaProdotti) };
    });
    const mm = new Map<string, Coppia>();
    for (const [k, v] of perAziendaMese) if (k.startsWith(`${aid}|`)) mm.set(k.slice(aid.length + 1), v);
    const na = naAzienda.get(aid);
    return {
      id: aid, nome: info?.nome ?? (aid === SENZA_AZIENDA ? "Senza azienda" : "Azienda non più in anagrafica"), logo_url: info?.logo_url ?? null,
      curr: c.curr, prev: c.prev, nonAttribuitoCurr: na?.curr ?? 0, nonAttribuitoPrev: na?.prev ?? 0,
      prodotti: prodottiAz,
      maiVenduti: ordinaRigheProdotto(maiVenduti.filter((p) => p.azienda_id === aid), "nome"),
      clienti: ordinaClienti(blocchi, opz.ordinaClienti),
      mesi: righeMese(mm),
    };
  }).sort((a, b) => b.curr.valore - a.curr.valore || b.prev.valore - a.prev.valore || confrontaNome(a.nome, b.nome));

  const avvisi: string[] = [];
  const cop = ris.copertura;
  if (cop.curr.ordiniSenzaRighe > 0) avvisi.push(`${plurale(cop.curr.ordiniSenzaRighe, "ordine del periodo è registrato", "ordini del periodo sono registrati")} solo come totale (senza dettaglio prodotto): il loro valore resta al cliente ma non è attribuibile ai prodotti.`);
  if (periodoPrev && !confronto) avvisi.push("Il periodo di confronto non ha righe prodotto: le variazioni sono indicate come N/D, non come assenza di vendite.");
  if (confronto && cop.prev.valoreOrdini > 0 && cop.prev.valoreConRighe / cop.prev.valoreOrdini < 0.95)
    avvisi.push(`Storico di confronto parziale: solo il ${Math.round((cop.prev.valoreConRighe / cop.prev.valoreOrdini) * 100)}% del valore ordini del periodo precedente ha il dettaglio prodotto.`);
  const senzaConf = prodottiRighe.filter((p) => p.curr.righeSenzaConfezione + p.prev.righeSenzaConfezione > 0).length;
  if (senzaConf > 0) avvisi.push(`${plurale(senzaConf, "prodotto ha", "prodotti hanno")} righe senza pezzi per cartone: i loro pezzi sono incompleti.`);
  let storicoIncompleto: string | null = null;
  if (periodoPrev && ana.primoOrdine && ana.primoOrdine > periodoPrev.from) {
    storicoIncompleto = ana.primoOrdine;
    avvisi.push(`Storico incompleto: il primo ordine registrato è del ${ana.primoOrdine.split("-").reverse().join("/")}, dopo l'inizio del periodo di confronto. Le variazioni sottostimano il periodo precedente.`);
  }

  return {
    filtri, periodoPrev, confronto, totale, copertura: ris.copertura,
    nonAttribuitoCurr: [...naCliente.values()].reduce((s, v) => s + v.curr, 0),
    nonAttribuitoPrev: [...naCliente.values()].reduce((s, v) => s + v.prev, 0),
    mesi: righeMese(perMese),
    aziende,
    prodotti: ordinaRigheProdotto(prodottiRighe, opz.ordinaProdotti),
    clienti,
    conteggiClienti: conteggi,
    quote: { top5: quota(5), top10: quota(10), clientiPer80 },
    avvisi,
    storicoIncompleto,
  };
}

// ─── Controlli di quadratura e completezza ───────────────────────────────────

export interface Controllo { nome: string; atteso: string; ottenuto: string; ok: boolean }

const TOLL = 0.01;
const uguale = (a: number, b: number, t = TOLL) => Math.abs(a - b) <= t;
const euro = (v: number) => `${formatNumber(v, 2)} €`;

const sommaMisure = (l: { curr: Misure; prev: Misure }[], p: Periodo, k: keyof Omit<Misure, "ultimaData">) => l.reduce((s, x) => s + (x[p][k] as number), 0);

/** Quadrature: prodotti = cliente, clienti = azienda, aziende = totale, mesi = totale. */
export function controlliQuadratura(m: Modello): Controllo[] {
  const out: Controllo[] = [];
  const periodi: Periodo[] = m.periodoPrev ? ["curr", "prev"] : ["curr"];
  const lab = (p: Periodo) => (p === "curr" ? "periodo" : "confronto");
  for (const p of periodi) {
    for (const k of ["valore", "cartoni", "pezzi"] as const) {
      const tot = m.totale[p][k];
      const t = k === "valore" ? TOLL : 1e-6;
      const fmt = k === "valore" ? euro : (v: number) => formatNumber(v, Number.isInteger(Math.round(v * 1000) / 1000) ? 0 : 2);
      const sp = sommaMisure(m.prodotti, p, k);
      out.push({ nome: `Somma prodotti = totale (${k}, ${lab(p)})`, atteso: fmt(tot), ottenuto: fmt(sp), ok: uguale(sp, tot, t) });
      const sa = sommaMisure(m.aziende, p, k);
      out.push({ nome: `Somma aziende = totale (${k}, ${lab(p)})`, atteso: fmt(tot), ottenuto: fmt(sa), ok: uguale(sa, tot, t) });
      const sm = sommaMisure(m.mesi, p, k);
      out.push({ nome: `Somma mesi = totale (${k}, ${lab(p)})`, atteso: fmt(tot), ottenuto: fmt(sm), ok: uguale(sm, tot, t) });
    }
    let okAz = true, okCl = true, okProdAz = true, nCl = 0;
    for (const a of m.aziende) {
      const sc = sommaMisure(a.clienti, p, "valore");
      if (!uguale(sc, a[p].valore)) okAz = false;
      const spa = sommaMisure(a.prodotti, p, "valore");
      if (!uguale(spa, a[p].valore)) okProdAz = false;
      for (const c of a.clienti) {
        nCl++;
        const s = sommaMisure(c.prodotti, p, "valore");
        if (!uguale(s, c[p].valore)) okCl = false;
      }
    }
    out.push({ nome: `Somma clienti = totale azienda (${lab(p)})`, atteso: plurale(m.aziende.length, "azienda", "aziende"), ottenuto: okAz ? "tutte quadrano" : "differenze", ok: okAz });
    out.push({ nome: `Somma prodotti = totale azienda (${lab(p)})`, atteso: plurale(m.aziende.length, "azienda", "aziende"), ottenuto: okProdAz ? "tutte quadrano" : "differenze", ok: okProdAz });
    out.push({ nome: `Somma prodotti = totale cliente (${lab(p)})`, atteso: plurale(nCl, "cliente", "clienti"), ottenuto: okCl ? "tutti quadrano" : "differenze", ok: okCl });
    const naTot = p === "curr" ? m.nonAttribuitoCurr : m.nonAttribuitoPrev;
    const cop = m.copertura[p];
    const senzaFiltroProdotto = !m.filtri.prodottoId && !m.filtri.ricerca.trim();
    if (senzaFiltroProdotto) {
      const s = m.totale[p].valore + naTot;
      out.push({ nome: `Prodotti + ordini senza dettaglio = valore ordini (${lab(p)})`, atteso: euro(cop.valoreOrdini), ottenuto: euro(s), ok: uguale(s, cop.valoreOrdini, 0.05) });
    }
  }
  return out;
}

/** Riga restituita dalla funzione SQL della pagina (product_sales_stats). */
export interface RigaPagina { prodotto_id: string; fatturato: number; cartoni: number; pezzi: number }

/** Confronto prodotto per prodotto con i numeri della pagina Statistiche. */
export function controlloPagina(m: Modello, pagina: { curr: RigaPagina[]; prev: RigaPagina[] | null }): Controllo[] {
  const out: Controllo[] = [];
  const perId = new Map(m.prodotti.map((p) => [p.id, p]));
  const verifica = (righe: RigaPagina[], p: Periodo) => {
    let diff = 0;
    const esempi: string[] = [];
    const idsPagina = new Set<string>();
    for (const r of righe) {
      const venduto = Math.abs(r.fatturato) > 0.005 || r.cartoni !== 0 || r.pezzi !== 0;
      idsPagina.add(r.prodotto_id);
      const mia = perId.get(r.prodotto_id)?.[p];
      if (!mia) { if (venduto) { diff++; esempi.push(r.prodotto_id); } continue; }
      if (!uguale(mia.valore, r.fatturato) || !uguale(mia.cartoni, r.cartoni, 1e-6) || !uguale(mia.pezzi, r.pezzi, 1e-6)) { diff++; esempi.push(r.prodotto_id); }
    }
    for (const [id, riga] of perId) if (riga[p].righe > 0 && !idsPagina.has(id)) { diff++; esempi.push(id); }
    const totPagina = righe.reduce((s, r) => s + r.fatturato, 0);
    out.push({ nome: `Totale = pagina Statistiche (${p === "curr" ? "periodo" : "confronto"})`, atteso: euro(totPagina), ottenuto: euro(m.totale[p].valore), ok: uguale(totPagina, m.totale[p].valore) });
    out.push({ nome: `Prodotti identici alla pagina (${p === "curr" ? "periodo" : "confronto"})`, atteso: plurale(righe.length, "prodotto", "prodotti"), ottenuto: diff ? `${diff} diversi` : "identici", ok: diff === 0 });
  };
  verifica(pagina.curr, "curr");
  if (pagina.prev && m.periodoPrev) verifica(pagina.prev, "prev");
  return out;
}

/**
 * Completezza: ogni prodotto atteso (venduto in uno dei due periodi secondo la
 * pagina, più il catalogo se richiesto) deve comparire nelle tabelle esportate.
 */
export function controlloCompletezza(attesi: Set<string>, esportati: Set<string>): Controllo & { mancanti: string[]; extra: string[] } {
  const mancanti = [...attesi].filter((id) => !esportati.has(id));
  const extra = [...esportati].filter((id) => !attesi.has(id));
  return {
    nome: "Completezza prodotti (per id)",
    atteso: plurale(attesi.size, "prodotto", "prodotti"),
    ottenuto: `${esportati.size} esportati${mancanti.length ? `, ${mancanti.length} mancanti` : ""}${extra.length ? `, ${extra.length} in più` : ""}`,
    ok: mancanti.length === 0 && extra.length === 0,
    mancanti,
    extra,
  };
}
