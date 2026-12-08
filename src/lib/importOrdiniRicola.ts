import { normCodiceProdotto } from "@/lib/codiceProdotto";
import { MARCATORE_IMPORT, abbinaClienti, prezzoPezzoRiga, type AliasClienteCrm, type Abbinamento, type ClienteCrm, type RigaDaInserire } from "@/lib/importOrdiniZuegg";
import type { ArticoloRicola, OrdineRicola } from "@/data/ordiniRicola2026";

/**
 * Ordini Ricola 2026 dal portale agenti, al posto di quelli inseriti a mano.
 *
 * - Articoli: per codice materiale tra i prodotti Ricola del CRM. Un prodotto
 *   senza codice si propone solo se il suo prezzo coincide al centesimo con il
 *   netto pagato in qualche ordine del file (da confermare). Gli articoli che
 *   mancano si creano con nome, codice e prezzo del file; i pezzi per cartone
 *   si leggono dalla descrizione ("… 24") o si chiedono, mai inventati.
 *   Materiale promozionale sempre a 0 € (sacchetti, dispenser…): di base non
 *   entra, le sue righe a 0 € si saltano (totali invariati).
 * - Prezzo: il netto della riga ÷ pezzi, 6 decimali (il totale torna al centesimo).
 * - Ordini già nel CRM per il 2026 (inseriti a mano): passano ad "annullato",
 *   con lo stato di prima scritto nella nota, così l'import si può disfare.
 * - Rilanciabile: gli ordini già importati si riconoscono dalla nota.
 */

export type ProdottoRicolaCrm = { id: string; codice: string | null; nome: string; pezzi_per_cartone: number | null; prezzo_listino?: number | null; prezzo_vendita?: number | null };
export type OrdineRicolaCrm = { id: string; codice: string | null; cliente_id: string | null; data_ordine: string | null; totale: number | null; deleted_at: string | null; note: string | null; status: string | null };

export const DAL = "2026-01-01";

const NOTA_ORDINE = `${MARCATORE_IMPORT} Ordine Ricola n. `;
/** Nota degli ordini annullati da questo import: inizia con "[Import storico]" (niente notifiche, migrazione 0037). */
const NOTA_ANNULLATO = `${MARCATORE_IMPORT} Annullato: sostituito dagli ordini del portale Ricola (stato prima: `;

/** Numero d'ordine Ricola scritto nella nota da questo import. */
export function numeroRicolaDaNota(note?: string | null): string | null {
  const m = /^\[Import storico\] Ordine Ricola n\. (\d+)/.exec(note ?? "");
  return m ? m[1] : null;
}

/** Nota di un ordine annullato da questo import, con lo stato e la nota di prima. */
export function notaAnnullato(status: string | null, note: string | null): string {
  return `${NOTA_ANNULLATO}${status ?? "completato"})${note ? `\n${note}` : ""}`;
}

/** Stato e nota di prima di un ordine annullato da questo import (null se non lo è). */
export function daNotaAnnullato(note?: string | null): { status: string; note: string | null } | null {
  if (!note?.startsWith(NOTA_ANNULLATO)) return null;
  const m = /^([a-z_]+)\)(?:\n([\s\S]*))?$/.exec(note.slice(NOTA_ANNULLATO.length));
  return m ? { status: m[1], note: m[2] ?? null } : null;
}

// ── Articoli ────────────────────────────────────────────────────────────────

export type SceltaArticolo =
  | { tipo: "prodotto"; prodottoId: string }
  | { tipo: "nuovo"; pezzi: number | null }
  | { tipo: "salta" };

export type AbbinamentoArticolo = {
  articolo: ArticoloRicola;
  righe: number;
  netto: number;
  /** codice: stesso codice nel CRM; proposta: prodotto senza codice con lo stesso prezzo; nuovo: da creare; promo: sempre a 0 €. */
  esito: "codice" | "proposta" | "nuovo" | "promo";
  prodotto: ProdottoRicolaCrm | null;
  /** Pezzi per cartone letti dalla descrizione (CT), 1 per espositori e pezzi singoli; null = da indicare. */
  pezziLetti: number | null;
  motivo: string;
};

/** Pezzi per unità: espositori (SET) e pezzi singoli (PZ) = 1; cartoni dal numero in fondo alla descrizione o "CONFEZ.10AST". */
export function pezziDaArticolo(a: Pick<ArticoloRicola, "nome" | "unita">): number | null {
  if (a.unita !== "CT") return 1;
  const fine = /\s(\d{1,3})$/.exec(a.nome.trim());
  if (fine) return Number(fine[1]);
  const conf = /^CONFEZ\.(\d{1,3})AST\b/i.exec(a.nome.trim());
  return conf ? Number(conf[1]) : null;
}

const cent = (x: number) => Math.round(x * 100);

export function abbinaArticoli(articoli: ArticoloRicola[], ordini: OrdineRicola[], prodotti: ProdottoRicolaCrm[]): AbbinamentoArticolo[] {
  const perCodice = new Map<string, ProdottoRicolaCrm>();
  for (const p of prodotti) {
    const k = normCodiceProdotto(p.codice);
    if (k && !perCodice.has(k)) perCodice.set(k, p);
  }
  const senzaCodice = prodotti.filter((p) => !normCodiceProdotto(p.codice));
  const righePer = new Map<string, { q: number; netto: number }[]>();
  for (const o of ordini) for (const [c, q, netto] of o.righe) righePer.set(c, [...(righePer.get(c) ?? []), { q, netto }]);

  const out = articoli.map((a): AbbinamentoArticolo => {
    const righe = righePer.get(a.codice) ?? [];
    const netto = Math.round(righe.reduce((s, r) => s + r.netto * 100, 0)) / 100;
    const base = { articolo: a, righe: righe.length, netto, pezziLetti: pezziDaArticolo(a) };
    const p = perCodice.get(normCodiceProdotto(a.codice));
    if (p) return { ...base, esito: "codice", prodotto: p, motivo: "stesso codice" };
    // Prezzi netti per unità pagati nel file (al centesimo).
    const prezzi = new Set(righe.filter((r) => r.netto > 0 && r.q > 0).map((r) => cent(r.netto / r.q)));
    const simili = senzaCodice.filter((x) => [x.prezzo_vendita, x.prezzo_listino].some((v) => v != null && Number(v) > 0 && prezzi.has(cent(Number(v) * (Number(x.pezzi_per_cartone) || 1)))));
    if (simili.length === 1) {
      const v = Number(simili[0].prezzo_vendita ?? simili[0].prezzo_listino);
      return { ...base, esito: "proposta", prodotto: simili[0], motivo: `senza codice nel CRM, stesso prezzo netto (${v.toFixed(2).replace(".", ",")} €) in ordini del file` };
    }
    if (righe.length && netto === 0) return { ...base, esito: "promo", prodotto: null, motivo: "sempre a 0 € nel file: materiale promozionale" };
    return { ...base, esito: "nuovo", prodotto: null, motivo: "non nel catalogo" };
  });
  // Un prodotto senza codice si propone per un solo articolo.
  const usati = new Map<string, number>();
  for (const x of out) if (x.esito === "proposta") usati.set(x.prodotto!.id, (usati.get(x.prodotto!.id) ?? 0) + 1);
  return out.map((x) => (x.esito === "proposta" && usati.get(x.prodotto!.id)! > 1 ? { ...x, esito: "nuovo", prodotto: null, motivo: "non nel catalogo" } : x));
}

/** Scelta di base: stesso codice → quel prodotto; nuovo → crea; promo → salta; proposta → da confermare (null). */
export function sceltaPredefinita(a: AbbinamentoArticolo): SceltaArticolo | null {
  if (a.esito === "codice") return { tipo: "prodotto", prodottoId: a.prodotto!.id };
  if (a.esito === "nuovo") return { tipo: "nuovo", pezzi: a.pezziLetti };
  if (a.esito === "promo") return { tipo: "salta" };
  return null;
}

/** Prodotto da creare per un articolo nuovo (senza utente e azienda). */
export function prodottoNuovo(a: ArticoloRicola, pezzi: number) {
  return {
    nome: a.nome,
    codice: a.codice,
    pezzi_per_cartone: pezzi,
    prezzo_listino: Math.round((a.prezzoUdm / pezzi) * 10000) / 10000,
  };
}

// ── Clienti ─────────────────────────────────────────────────────────────────

/** Sede di consegna: destinatario + località (il committente può avere più sedi). */
const sede = (o: OrdineRicola) => ({ cliente: o.destinatario, localita: o.localita, totale: o.totale });
export const chiaveSedeRicola = (o: OrdineRicola) => `${o.destinatario}|${o.localita}`;

export function abbinaClientiRicola(ordini: OrdineRicola[], clienti: ClienteCrm[], alias: AliasClienteCrm[], aziendaId: string): Abbinamento[] {
  return abbinaClienti(ordini.map(sede), clienti, alias, aziendaId);
}

// ── Ordini ──────────────────────────────────────────────────────────────────

export type EsitoOrdineRicola = "pronto" | "gia_presente" | "nel_cestino" | "senza_cliente" | "articoli_da_sistemare" | "solo_promo";

export type OrdineRicolaPianificato = {
  ordine: OrdineRicola;
  esito: EsitoOrdineRicola;
  dettaglio: string;
  clienteId: string | null;
  righe: RigaDaInserire[];
  /** Righe a 0 € di materiale promozionale non importate. */
  saltate: number;
};

/** Prodotto e pezzi per ogni codice articolo, secondo le scelte (null = articolo ancora da sistemare). */
export type ArticoliRisolti = Map<string, { prodottoId: string; pezzi: number } | "salta" | null>;

export function pianificaOrdiniRicola(
  ordini: OrdineRicola[],
  opz: { articoli: ArticoliRisolti; clientiScelti: Record<string, string | null | undefined>; esistenti: OrdineRicolaCrm[] },
): OrdineRicolaPianificato[] {
  const importati = new Map<string, OrdineRicolaCrm[]>();
  for (const e of opz.esistenti) {
    const n = numeroRicolaDaNota(e.note);
    if (n) importati.set(n, [...(importati.get(n) ?? []), e]);
  }
  return ordini.map((o): OrdineRicolaPianificato => {
    const base = { ordine: o, clienteId: opz.clientiScelti[chiaveSedeRicola(o)] || null, righe: [] as RigaDaInserire[], saltate: 0 };
    const gia = importati.get(o.numero) ?? [];
    if (gia.some((e) => !e.deleted_at)) return { ...base, esito: "gia_presente", dettaglio: "già importato" };
    if (gia.length) return { ...base, esito: "nel_cestino", dettaglio: "c'è nel cestino: ripristinalo o svuota il cestino" };
    if (!base.clienteId) return { ...base, esito: "senza_cliente", dettaglio: "cliente da scegliere" };
    const daSistemare: string[] = [];
    for (const [codice, q, netto] of o.righe) {
      const a = opz.articoli.get(codice);
      if (a === "salta" && netto === 0) { base.saltate++; continue; }
      if (!a || a === "salta") { daSistemare.push(codice); continue; }
      base.righe.push({
        prodotto_id: a.prodottoId,
        quantita_cartoni: q,
        quantita_pezzi: 0,
        pezzi_per_cartone: a.pezzi,
        prezzo_unitario: netto === 0 ? 0 : prezzoPezzoRiga(netto, q, a.pezzi),
        is_omaggio: netto === 0,
        sc1: 0, sc2: 0, sc3: 0,
      });
    }
    if (daSistemare.length) return { ...base, righe: [], esito: "articoli_da_sistemare", dettaglio: `articoli da sistemare: ${[...new Set(daSistemare)].join(", ")}` };
    if (!base.righe.length) return { ...base, esito: "solo_promo", dettaglio: "solo materiale promozionale a 0 €" };
    return { ...base, esito: "pronto", dettaglio: "" };
  });
}

/** Testata dell'ordine da inserire (senza utente e azienda). */
export function testataOrdineRicola(p: OrdineRicolaPianificato) {
  const o = p.ordine;
  const note = [`${NOTA_ORDINE}${o.numero}`, o.riferimento ? `Rif. cliente: ${o.riferimento}` : null, o.controllo ? `Portale: ${o.controllo}` : null, p.saltate ? `${p.saltate} righe di materiale promozionale a 0 € non importate` : null]
    .filter(Boolean).join(" · ");
  return {
    cliente_id: p.clienteId!,
    codice: o.numero,
    data_ordine: o.data,
    status: o.status,
    totale: o.totale,
    prodotti: p.righe.reduce((s, r) => s + r.quantita_cartoni, 0),
    sconto: 0,
    sconto_merce: 0,
    destinazione_consegna: `${o.destinatario} · ${o.localita}`,
    note,
  };
}

/** Ordini creati da questo import (anche nel cestino). */
export const ordiniImportatiRicola = (esistenti: OrdineRicolaCrm[]) => esistenti.filter((e) => numeroRicolaDaNota(e.note));

/**
 * Ordini Ricola del 2026 inseriti a mano, da annullare: non creati da questo import,
 * non nel cestino, non già annullati.
 */
export const ordiniDaAnnullare = (esistenti: OrdineRicolaCrm[]) =>
  esistenti.filter((e) => !e.deleted_at && (e.data_ordine ?? "") >= DAL && e.status !== "annullato" && !numeroRicolaDaNota(e.note));

/** Ordini annullati da questo import (per disfarlo). */
export const ordiniAnnullatiDaImport = (esistenti: OrdineRicolaCrm[]) => esistenti.filter((e) => e.status === "annullato" && daNotaAnnullato(e.note));

const MESI = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];

/** Fatturato per mese (data ordine): quello che entra con l'import e quello che resta fuori. */
export function fatturatoPerMeseRicola(piano: OrdineRicolaPianificato[]) {
  return MESI.map((mese, i) => {
    const delMese = piano.filter((p) => Number(p.ordine.data.slice(5, 7)) === i + 1);
    const somma = (xs: OrdineRicolaPianificato[]) => Math.round(xs.reduce((s, p) => s + p.ordine.totale * 100, 0)) / 100;
    const entrano = delMese.filter((p) => p.esito === "pronto" || p.esito === "gia_presente");
    return { mese, ordini: delMese.length, entrano: somma(entrano), fuori: somma(delMese.filter((p) => !entrano.includes(p))) };
  });
}

/** Segnaposto per un prodotto ancora da creare: nel report conta come risolto, all'import si crea prima. */
export const PRODOTTO_DA_CREARE = "nuovo:";

/**
 * Prodotto e pezzi per ogni articolo secondo le scelte dell'agente (o quelle di base).
 * Un articolo con proposta non confermata, o nuovo senza pezzi, resta da sistemare (null).
 */
export function risolviArticoli(abbinamenti: AbbinamentoArticolo[], scelte: Record<string, SceltaArticolo | undefined>, prodotti: ProdottoRicolaCrm[]): ArticoliRisolti {
  const perId = new Map(prodotti.map((p) => [p.id, p]));
  const out: ArticoliRisolti = new Map();
  for (const a of abbinamenti) {
    // Stesso codice nel CRM vince sempre: dopo aver creato i prodotti o assegnato i codici, la scelta "nuovo" non serve più.
    const s = a.esito === "codice" ? sceltaPredefinita(a) : scelte[a.articolo.codice] ?? sceltaPredefinita(a);
    if (!s) out.set(a.articolo.codice, null);
    else if (s.tipo === "salta") out.set(a.articolo.codice, "salta");
    else if (s.tipo === "nuovo") out.set(a.articolo.codice, s.pezzi && s.pezzi > 0 ? { prodottoId: `${PRODOTTO_DA_CREARE}${a.articolo.codice}`, pezzi: s.pezzi } : null);
    else {
      const p = perId.get(s.prodottoId);
      const pezzi = Number(p?.pezzi_per_cartone) || a.pezziLetti;
      out.set(a.articolo.codice, p && pezzi ? { prodottoId: p.id, pezzi } : null);
    }
  }
  return out;
}

// ── Clienti da creare ───────────────────────────────────────────────────────

export type ClienteConPiva = ClienteCrm & { partita_iva?: string | null };
type DatiClienteNuovo = { sedi: string[]; nome: string; partita_iva: string | null };

const soloCifre = (s?: string | null) => (s ?? "").replace(/\D/g, "").replace(/^0*(?=\d{11}$)/, "");

/**
 * Clienti da creare per le sedi ancora senza cliente. Se nel CRM c'è già un cliente
 * con la stessa partita IVA si propone quello (niente doppioni).
 */
export function clientiDaCreare<T extends DatiClienteNuovo>(elenco: T[], clienti: ClienteConPiva[], clientiScelti: Record<string, string | null | undefined>) {
  return elenco
    .map((dati) => {
      const piva = soloCifre(dati.partita_iva);
      const esistente = piva.length === 11 ? clienti.find((c) => soloCifre(c.partita_iva) === piva) ?? null : null;
      return { dati, sediAperte: dati.sedi.filter((s) => !clientiScelti[s]), esistente };
    })
    .filter((x) => x.sediAperte.length > 0);
}
