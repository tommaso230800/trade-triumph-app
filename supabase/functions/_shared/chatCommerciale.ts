/**
 * Logica pura degli strumenti commerciali della chat cliente (funzione
 * chat-cliente): prezzi netti, ricerca nel catalogo, aggregati di vendita,
 * promozioni valide. Niente accesso al database qui: le query stanno in
 * _shared/chatClienteStrumenti.ts, i test in src/lib/chatCommerciale.test.ts.
 *
 * Stesse regole dell'app:
 *  - prezzo netto = prezzo × (1 − sc1) × (1 − sc2) × (1 − sc3), sconti a cascata
 *  - sconti predefiniti: quelli del prodotto, altrimenti quelli dell'azienda
 *    (NuovoOrdineDialog → buildRiga)
 *  - fatturato = ordini.totale; esclusi cestino, annullati e stand-by
 *    (metricsEngine); per prodotto si ripartisce il totale ordine sulle righe
 *    in proporzione al netto riga, omaggi esclusi (allocateRevenueByRiga)
 *  - pezzi riga = cartoni × pezzi per cartone + pezzi sfusi (orderTotals)
 */

export const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

/** 12450.8 → "12.450,80" (stessa resa di src/lib/format.ts). */
export function numeroIt(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return "N/D";
  const factor = 10 ** decimals;
  const scaled = Math.round(Math.abs(value) * factor);
  const sign = value < 0 && scaled !== 0 ? "-" : "";
  const intPart = Math.floor(scaled / factor).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const dec = decimals > 0 ? "," + (scaled % factor).toString().padStart(decimals, "0") : "";
  return `${sign}${intPart}${dec}`;
}

export const euro = (n: number, decimals = 2) => `${numeroIt(n, decimals)} €`;
export const intero = (n: number) => numeroIt(n, 0);
export const pctTesto = (n: number) => `${numeroIt(n, Math.round(n * 10) % 10 === 0 ? 0 : 1)}%`;

/** "1 cliente", "3 clienti". */
export const conta = (n: number, singolare: string, plurale: string) => `${intero(n)} ${Math.round(n) === 1 ? singolare : plurale}`;

/** Nome con il formato, senza ripeterlo se il nome contiene già una misura (come chatDossier.nomeConFormato). */
export function nomeConFormato(nome: string | null | undefined, formato?: string | null): string {
  const n = (nome ?? "Prodotto").trim() || "Prodotto";
  const f = (formato ?? "").trim();
  if (!f || /\d\s*(ml|cl|l|lt|g|gr|kg)\b/i.test(n)) return n;
  return `${n} ${f}`;
}

/** Stati esclusi dagli aggregati economici (metricsEngine.STATI_ESCLUSI). */
export const STATI_ESCLUSI = ["annullato", "stand_by"] as const;
export const FILTRO_STATI_ESCLUSI = `(${STATI_ESCLUSI.join(",")})`;

export function nettoCascata(prezzo: number, sconti: number[]): number {
  return sconti.reduce((p, s) => p * (1 - (num(s) || 0) / 100), num(prezzo));
}

/** Sconto complessivo equivalente di una cascata (10+5 → 14,5). */
export function scontoEquivalente(sconti: number[]): number {
  return (1 - nettoCascata(1, sconti)) * 100;
}

/** "10+5%" oppure "" se non ci sono sconti. */
export function testoSconti(sconti: number[]): string {
  const validi = sconti.map(num).filter((s) => s > 0);
  return validi.length ? `${validi.map((s) => numeroIt(s, s % 1 === 0 ? 0 : 2)).join("+")}%` : "";
}

export type ProdottoListino = {
  id: string;
  nome: string;
  codice?: string | null;
  formato?: string | null;
  pezzi_per_cartone?: number | null;
  prezzo_listino?: number | string | null;
  prezzo_vendita?: number | string | null;
  prezzo_riferimento?: string | null;
  sc1_default?: number | string | null;
  sc2_default?: number | string | null;
  sc3_default?: number | string | null;
  accisa_pezzo?: number | string | null;
  iva?: number | string | null;
  azienda_id?: string | null;
  brands?: { name?: string | null } | null;
};

export type AziendaListino = {
  id: string;
  nome: string;
  provvigione_percentuale?: number | string | null;
  default_sc1?: number | string | null;
  default_sc2?: number | string | null;
  default_sc3?: number | string | null;
};

/** Sconti che il modulo ordine propone: del prodotto se > 0, altrimenti dell'azienda. */
export function scontiPredefiniti(p: ProdottoListino, a?: AziendaListino | null): number[] {
  const scegli = (prod: unknown, az: unknown) => (num(prod) > 0 ? num(prod) : num(az));
  return [scegli(p.sc1_default, a?.default_sc1), scegli(p.sc2_default, a?.default_sc2), scegli(p.sc3_default, a?.default_sc3)];
}

/** Il prezzo di listino è a pezzo, salvo che il listino dica altro (cartone, kg...). */
export function prezzoAlPezzo(p: Pick<ProdottoListino, "prezzo_riferimento">): boolean {
  const r = (p.prezzo_riferimento ?? "").trim().toLowerCase();
  return !r || ["pezzo", "pz", "bottiglia", "bt", "unità", "unita", "confezione"].includes(r);
}

/* ───────────────────────── Ricerca nel catalogo ───────────────────────── */

const PAROLE_VUOTE = new Set([
  "di", "da", "del", "della", "dei", "delle", "il", "lo", "la", "le", "gli", "un", "una", "uno", "per", "con", "e", "ed",
  "in", "a", "al", "alla", "x", "tipo", "prodotto", "prodotti", "articolo", "qualcosa", "simile", "nostro", "nostri",
]);

export const normalizza = (t: string) =>
  t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Parole da cercare (max 6). Le parole lunghe perdono la vocale finale, così
 * "spumante" trova anche "spumanti" e "nettari" trova "nettare".
 */
export function paroleRicerca(testo: string | null | undefined): string[] {
  const out: string[] = [];
  for (const w of normalizza(testo ?? "").split(" ")) {
    if (w.length < 2 || PAROLE_VUOTE.has(w)) continue;
    const radice = w.length >= 5 && /[aeiou]$/.test(w) ? w.slice(0, -1) : w;
    if (!out.includes(radice)) out.push(radice);
    if (out.length >= 6) break;
  }
  return out;
}

/** Quante parole compaiono nel testo del prodotto (nome, formato, codice, marca, azienda). */
export function punteggio(testoProdotto: string, parole: string[]): number {
  const t = ` ${normalizza(testoProdotto)} `;
  return parole.reduce((s, w) => s + (t.includes(w) ? 1 : 0), 0);
}

/** Azienda per nome (anche parziale: "zuegg" → "Zuegg S.p.A."). */
export function trovaAzienda<T extends { nome: string }>(testo: string | null | undefined, aziende: T[]): T | null {
  const q = normalizza(testo ?? "");
  if (!q) return null;
  const esatta = aziende.find((a) => normalizza(a.nome) === q);
  if (esatta) return esatta;
  const contiene = aziende.filter((a) => normalizza(a.nome).includes(q) || q.includes(normalizza(a.nome)));
  if (contiene.length === 1) return contiene[0];
  const parole = q.split(" ").filter((w) => w.length >= 3);
  const conPunti = aziende
    .map((a) => ({ a, p: parole.filter((w) => normalizza(a.nome).split(" ").some((x) => x.startsWith(w))).length }))
    .filter((x) => x.p > 0)
    .sort((x, y) => y.p - x.p);
  if (conPunti.length && (conPunti.length === 1 || conPunti[0].p > conPunti[1].p)) return conPunti[0].a;
  return contiene[0] ?? null;
}

/* ───────────────────────── Righe d'ordine e aggregati ───────────────────────── */

export type RigaVendita = {
  prodotto_id: string | null;
  quantita_cartoni?: number | string | null;
  quantita_pezzi?: number | string | null;
  pezzi_per_cartone?: number | string | null;
  prezzo_unitario?: number | string | null;
  sc1?: number | string | null;
  sc2?: number | string | null;
  sc3?: number | string | null;
  is_omaggio?: boolean | null;
  prodotti?: { nome?: string | null; formato?: string | null; pezzi_per_cartone?: number | string | null; azienda_id?: string | null } | null;
};

export type OrdineVendita = {
  id: string;
  cliente_id: string | null;
  azienda_id: string | null;
  totale: number | string | null;
  status?: string | null;
  data_ordine?: string | null;
  data_conferma?: string | null;
  created_at?: string | null;
  deleted_at?: string | null;
  clienti?: { nome?: string | null; citta?: string | null } | null;
  aziende?: { nome?: string | null } | null;
  ordini_righe?: RigaVendita[] | null;
};

export const dataOrdine = (o: Pick<OrdineVendita, "data_ordine" | "data_conferma" | "created_at">): string =>
  (o.data_ordine || o.data_conferma || o.created_at || "").slice(0, 10);

export const ordineContato = (o: Pick<OrdineVendita, "status" | "deleted_at">): boolean =>
  !o.deleted_at && !(STATI_ESCLUSI as readonly string[]).includes((o.status ?? "").toLowerCase());

/** Pezzi per cartone della riga (salvati sulla riga, altrimenti del prodotto). */
const ppcRiga = (r: RigaVendita) => num(r.pezzi_per_cartone) || num(r.prodotti?.pezzi_per_cartone);

/** Cartoni e pezzi totali di una riga. */
export function quantitaRiga(r: RigaVendita): { cartoni: number; pezzi: number } {
  const cartoni = Math.max(0, num(r.quantita_cartoni));
  const sfusi = Math.max(0, num(r.quantita_pezzi));
  const ppc = ppcRiga(r);
  return { cartoni, pezzi: cartoni * (ppc || 0) + sfusi };
}

/** Prezzo netto a pezzo della riga (dopo sconti a cascata). */
export const nettoRiga = (r: RigaVendita) => nettoCascata(num(r.prezzo_unitario), [num(r.sc1), num(r.sc2), num(r.sc3)]);

/** Quota del totale ordine per riga, in proporzione al netto riga (omaggi a 0). */
export function ripartisciTotale(o: OrdineVendita): number[] {
  const righe = o.ordini_righe ?? [];
  const pesi = righe.map((r) => {
    if (r.is_omaggio) return 0;
    const cartoni = Math.max(0, num(r.quantita_cartoni));
    const pezzi = Math.max(0, num(r.quantita_pezzi)) + cartoni * (ppcRiga(r) || 1);
    return pezzi * nettoRiga(r);
  });
  const somma = pesi.reduce((a, b) => a + b, 0);
  const totale = num(o.totale);
  if (somma <= 0 || totale <= 0) return righe.map(() => 0);
  return pesi.map((p) => (p / somma) * totale);
}

export type Aggregato = {
  chiave: string;
  nome: string;
  extra: string | null;
  fatturato: number;
  ordini: number;
  clienti: Set<string>;
  cartoni: number;
  pezzi: number;
  /** Somma netto × pezzi delle righe non omaggio, per il prezzo medio. */
  valoreNettoPezzi: number;
  pezziPagati: number;
  ultimo: string;
};

const nuovo = (chiave: string, nome: string, extra: string | null = null): Aggregato => ({
  chiave, nome, extra, fatturato: 0, ordini: 0, clienti: new Set(), cartoni: 0, pezzi: 0, valoreNettoPezzi: 0, pezziPagati: 0, ultimo: "",
});

export const nettoMedio = (a: Aggregato): number | null => (a.pezziPagati > 0 ? a.valoreNettoPezzi / a.pezziPagati : null);

/** Fatturato e numero ordini per azienda o per cliente (fatturato = ordini.totale). */
export function aggregaOrdini(ordini: OrdineVendita[], per: "azienda" | "cliente"): Aggregato[] {
  const mappa = new Map<string, Aggregato>();
  for (const o of ordini) {
    if (!ordineContato(o)) continue;
    const chiave = (per === "azienda" ? o.azienda_id : o.cliente_id) ?? "nd";
    const nome = per === "azienda" ? o.aziende?.nome ?? "Azienda N/D" : o.clienti?.nome ?? "Cliente N/D";
    const a = mappa.get(chiave) ?? nuovo(chiave, nome, per === "cliente" ? o.clienti?.citta ?? null : null);
    a.fatturato += num(o.totale);
    a.ordini += 1;
    if (o.cliente_id) a.clienti.add(o.cliente_id);
    const d = dataOrdine(o);
    if (d > a.ultimo) a.ultimo = d;
    for (const r of o.ordini_righe ?? []) {
      const q = quantitaRiga(r);
      if (!r.is_omaggio) a.cartoni += q.cartoni;
    }
    mappa.set(chiave, a);
  }
  return [...mappa.values()].sort((x, y) => y.fatturato - x.fatturato);
}

/** Per prodotto: quota di fatturato, cartoni, pezzi, clienti, prezzo netto medio. */
export function aggregaProdotti(ordini: OrdineVendita[], filtro?: (prodottoId: string) => boolean): Aggregato[] {
  const mappa = new Map<string, Aggregato>();
  for (const o of ordini) {
    if (!ordineContato(o)) continue;
    const quote = ripartisciTotale(o);
    const d = dataOrdine(o);
    const contati = new Set<string>();
    (o.ordini_righe ?? []).forEach((r, i) => {
      const pid = r.prodotto_id;
      if (!pid || (filtro && !filtro(pid))) return;
      const nome = nomeConFormato(r.prodotti?.nome, r.prodotti?.formato);
      const a = mappa.get(pid) ?? nuovo(pid, nome, o.aziende?.nome ?? null);
      const q = quantitaRiga(r);
      a.fatturato += quote[i] ?? 0;
      if (!contati.has(pid)) a.ordini += 1;
      contati.add(pid);
      if (!r.is_omaggio) {
        a.cartoni += q.cartoni;
        a.pezzi += q.pezzi;
        if (q.pezzi > 0 && num(r.prezzo_unitario) > 0) {
          a.valoreNettoPezzi += nettoRiga(r) * q.pezzi;
          a.pezziPagati += q.pezzi;
        }
      }
      if (o.cliente_id) a.clienti.add(o.cliente_id);
      if (d > a.ultimo) a.ultimo = d;
      mappa.set(pid, a);
    });
  }
  return [...mappa.values()].sort((x, y) => y.fatturato - x.fatturato || y.pezzi - x.pezzi);
}

/** Per cliente, solo le righe dei prodotti indicati (chi compra cosa, a che prezzo). */
export function aggregaClientiPerProdotti(ordini: OrdineVendita[], prodottoIds: Set<string>): Aggregato[] {
  const mappa = new Map<string, Aggregato>();
  for (const o of ordini) {
    if (!ordineContato(o) || !o.cliente_id) continue;
    const d = dataOrdine(o);
    let toccato = false;
    for (const r of o.ordini_righe ?? []) {
      if (!r.prodotto_id || !prodottoIds.has(r.prodotto_id) || r.is_omaggio) continue;
      const a = mappa.get(o.cliente_id) ?? nuovo(o.cliente_id, o.clienti?.nome ?? "Cliente N/D", o.clienti?.citta ?? null);
      const q = quantitaRiga(r);
      a.cartoni += q.cartoni;
      a.pezzi += q.pezzi;
      if (q.pezzi > 0 && num(r.prezzo_unitario) > 0) {
        a.valoreNettoPezzi += nettoRiga(r) * q.pezzi;
        a.pezziPagati += q.pezzi;
      }
      if (d > a.ultimo) a.ultimo = d;
      if (!toccato) a.ordini += 1;
      toccato = true;
      mappa.set(o.cliente_id, a);
    }
  }
  return [...mappa.values()].sort((x, y) => y.pezzi - x.pezzi);
}

/* ───────────────────────── Promozioni ───────────────────────── */

export type Promo = {
  id: string;
  nome: string;
  descrizione?: string | null;
  tipo?: string | null;
  valore?: number | string | null;
  data_inizio?: string | null;
  data_fine?: string | null;
  attivo?: boolean | null;
  tutti_clienti?: boolean | null;
  cartoni_acquisto?: number | null;
  cartoni_omaggio?: number | null;
  commercial_terms?: unknown;
  azienda_id?: string | null;
  aziende?: { nome?: string | null } | null;
  canvass_periodi?: { data_inizio: string; data_fine: string }[] | null;
  canvass_prodotti?: { valore_override?: number | string | null; prodotti?: { nome?: string | null; formato?: string | null } | null }[] | null;
  canvass_clienti?: { cliente_id: string }[] | null;
};

/** Attiva oggi: flag attivo e oggi dentro il periodo principale o uno dei periodi aggiuntivi. */
export function promoValida(p: Promo, oggi: string): boolean {
  if (p.attivo === false) return false;
  const dentro = (da?: string | null, a?: string | null) => (!da || da.slice(0, 10) <= oggi) && (!a || a.slice(0, 10) >= oggi);
  if (dentro(p.data_inizio, p.data_fine)) return true;
  return (p.canvass_periodi ?? []).some((x) => dentro(x.data_inizio, x.data_fine));
}

export function perQuestoCliente(p: Promo, clienteId: string): "tutti" | "si" | "no" {
  if (p.tutti_clienti) return "tutti";
  return (p.canvass_clienti ?? []).some((c) => c.cliente_id === clienteId) ? "si" : "no";
}

export function vantaggioPromo(p: Pick<Promo, "tipo" | "valore" | "cartoni_acquisto" | "cartoni_omaggio">): string {
  const parti: string[] = [];
  const v = num(p.valore);
  if (p.tipo === "prezzo_fisso" && v > 0) parti.push(`prezzo fisso ${euro(v)}`);
  else if (p.tipo === "premio_fine_anno" && v > 0) parti.push(`premio fine anno ${pctTesto(v)}`);
  else if (v > 0) parti.push(`sconto ${pctTesto(v)}`);
  if (num(p.cartoni_omaggio) > 0) parti.push(`${intero(num(p.cartoni_acquisto))}+${intero(num(p.cartoni_omaggio))} ct omaggio`);
  return parti.join(" + ") || "condizioni nella descrizione";
}

/** Testo compatto dei termini commerciali (jsonb libero). */
export function terminiCompatti(t: unknown, max = 300): string {
  if (t == null) return "";
  if (typeof t === "string") return t.slice(0, max);
  try {
    const s = JSON.stringify(t);
    return s === "{}" || s === "[]" ? "" : s.slice(0, max);
  } catch {
    return "";
  }
}

/** "AAAA-MM-GG" di n giorni prima di `oggi`. */
export function giorniPrima(oggi: string, giorni: number): string {
  const d = new Date(`${oggi}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - giorni);
  return d.toISOString().slice(0, 10);
}
