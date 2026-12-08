import { normCodiceProdotto } from "@/lib/codiceProdotto";
import type { OrdineZuegg } from "@/data/ordiniZuegg2026";

/**
 * Import degli ordini Zuegg 2026 dal file verificato dall'agente.
 *
 * - Prodotti: solo per codice, tra i prodotti Zuegg attivi del CRM. I pezzi
 *   per cartone sono quelli salvati sul prodotto nell'app: se mancano (1 =
 *   valore predefinito) l'ordine resta fuori, mai un pezzo "di comodo".
 * - Prezzo: il netto pagato dal cliente su quella riga (importo ÷ cartoni),
 *   salvato a pezzo con 6 decimali, così il totale torna al centesimo.
 * - Clienti: abbinati ai clienti del CRM per ragione sociale (e città, se ci
 *   sono omonimi). I dubbi li sceglie l'agente; nessun cliente viene creato.
 * - Si può rilanciare: il numero d'ordine Zuegg diventa il codice ordine e gli
 *   ordini già presenti si saltano.
 */

/** Prefisso della nota: il database non manda notifiche push per questi ordini (migrazione 0037). */
export const MARCATORE_IMPORT = "[Import storico]";

/** Numero d'ordine Zuegg scritto nella nota da questo import ("[Import storico] Ordine Zuegg n. 597938 · …"). */
export function numeroDaNota(note?: string | null): string | null {
  const m = /^\[Import storico\] Ordine Zuegg n\. ([^\s·]+)/.exec(note ?? "");
  return m ? m[1] : null;
}

export type ClienteCrm = { id: string; nome: string; citta: string | null };
export type AliasClienteCrm = { cliente_id: string; denominazione_alternativa: string | null; azienda_id: string | null };
export type ProdottoCrm = { id: string; codice: string | null; nome: string; pezzi_per_cartone: number | null };
export type OrdineCrm = { id: string; codice: string | null; cliente_id: string | null; data_ordine: string | null; totale: number | null; deleted_at: string | null; note?: string | null };

const FORME = new Set(["srl", "srls", "snc", "sas", "spa", "sapa", "sc", "scarl", "scrl", "coop", "di", "e", "c", "ditta", "soc", "societa", "ss"]);

/** Ragione sociale ridotta alle parole che contano ("M.N.G. SRL" → "mng", "CE.D.A.S. DI …" → "cedas …"). */
export function chiaveCliente(s?: string | null): string {
  return (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/\./g, "").replace(/[^a-z0-9]+/g, " ").trim()
    .split(" ").filter((t) => t && !FORME.has(t)).join(" ");
}
const chiaveCitta = (s?: string | null) => chiaveCliente(s).replace(/ /g, "");

/** Chiave della coppia cliente + località di consegna (Michelozzi e Milk Diffusion hanno due sedi). */
export const chiaveSede = (o: Pick<OrdineZuegg, "cliente" | "localita">) => `${o.cliente}|${o.localita}`;

export type Abbinamento = {
  cliente: string;
  localita: string;
  ordini: number;
  totale: number;
  /** auto: sicuro; proposta: da confermare; nessuno: da scegliere. */
  esito: "auto" | "proposta" | "nessuno";
  clienteId: string | null;
  candidati: ClienteCrm[];
  motivo: string;
};

export function abbinaClienti(ordini: Pick<OrdineZuegg, "cliente" | "localita" | "totale">[], clienti: ClienteCrm[], alias: AliasClienteCrm[], aziendaId: string): Abbinamento[] {
  const sedi = new Map<string, Abbinamento>();
  for (const o of ordini) {
    const k = chiaveSede(o);
    const a = sedi.get(k) ?? { cliente: o.cliente, localita: o.localita, ordini: 0, totale: 0, esito: "nessuno", clienteId: null, candidati: [], motivo: "" };
    a.ordini++;
    a.totale = Math.round((a.totale + o.totale) * 100) / 100;
    sedi.set(k, a);
  }
  const perId = new Map(clienti.map((c) => [c.id, c]));
  for (const a of sedi.values()) {
    const kz = chiaveCliente(a.cliente);
    const daAlias = [...new Set(alias
      .filter((x) => (!x.azienda_id || x.azienda_id === aziendaId) && chiaveCliente(x.denominazione_alternativa) === kz && perId.has(x.cliente_id))
      .map((x) => x.cliente_id))];
    if (daAlias.length === 1) {
      Object.assign(a, { esito: "auto", clienteId: daAlias[0], candidati: [perId.get(daAlias[0])!], motivo: "nome alternativo salvato" });
      continue;
    }
    const uguali = clienti.filter((c) => chiaveCliente(c.nome) === kz);
    const stessaCitta = uguali.filter((c) => chiaveCitta(c.citta) === chiaveCitta(a.localita));
    if (uguali.length === 1) {
      Object.assign(a, { esito: "auto", clienteId: uguali[0].id, candidati: uguali, motivo: "stessa ragione sociale" });
    } else if (uguali.length > 1 && stessaCitta.length === 1) {
      Object.assign(a, { esito: "auto", clienteId: stessaCitta[0].id, candidati: uguali, motivo: "stessa ragione sociale e città" });
    } else if (uguali.length > 1) {
      Object.assign(a, { esito: "proposta", clienteId: null, candidati: uguali, motivo: "più clienti con questo nome" });
    } else {
      // Somiglianza: tutte le parole di un nome nell'altro (almeno una parola lunga). Mai automatica.
      const tz = kz.split(" ").filter(Boolean);
      const simili = clienti.filter((c) => {
        const tc = chiaveCliente(c.nome).split(" ").filter(Boolean);
        if (!tc.length || !tz.length) return false;
        const [corto, lungo] = tc.length <= tz.length ? [tc, tz] : [tz, tc];
        return corto.some((t) => t.length >= 4) && corto.every((t) => lungo.includes(t));
      });
      Object.assign(a, simili.length
        ? { esito: "proposta", clienteId: simili.length === 1 ? simili[0].id : null, candidati: simili, motivo: "nome simile: conferma" }
        : { esito: "nessuno", clienteId: null, candidati: [], motivo: "non trovato nel CRM" });
    }
  }
  return [...sedi.values()].sort((x, y) => y.totale - x.totale);
}

export type RigaDaInserire = {
  prodotto_id: string;
  quantita_cartoni: number;
  quantita_pezzi: number;
  pezzi_per_cartone: number;
  prezzo_unitario: number;
  is_omaggio: boolean;
  sc1: number;
  sc2: number;
  sc3: number;
};

export type EsitoOrdine =
  | "pronto"
  | "gia_presente"
  | "nel_cestino"
  | "senza_cliente"
  | "prodotto_mancante"
  | "pezzi_mancanti"
  | "possibile_doppione";

export type OrdinePianificato = {
  ordine: OrdineZuegg;
  esito: EsitoOrdine;
  dettaglio: string;
  clienteId: string | null;
  righe: RigaDaInserire[];
};

/** Prezzo a pezzo dal netto della riga, 6 decimali. */
export const prezzoPezzoRiga = (importo: number, cartoni: number, pezzi: number) =>
  Math.round((importo / (cartoni * pezzi)) * 1e6) / 1e6;

export function pianificaOrdini(
  ordini: OrdineZuegg[],
  opz: {
    prodotti: ProdottoCrm[];
    /** Cliente scelto per ogni sede (chiaveSede → id cliente). */
    clientiScelti: Record<string, string | null | undefined>;
    esistenti: OrdineCrm[];
    /** Ordini segnati "possibile doppione" che l'agente vuole importare lo stesso. */
    importaComunque?: Set<string>;
  },
): OrdinePianificato[] {
  const perCodice = new Map<string, ProdottoCrm>();
  for (const p of opz.prodotti) {
    const k = normCodiceProdotto(p.codice);
    if (k && !perCodice.has(k)) perCodice.set(k, p);
  }
  // Ordini già importati: si riconoscono dal numero Zuegg scritto nella nota (il database
  // sostituisce il codice con ORD-anno-numero), oppure da un codice uguale al numero.
  const esistentiPerNumero = new Map<string, OrdineCrm[]>();
  const aggiungi = (k: string, e: OrdineCrm) => {
    const l = esistentiPerNumero.get(k) ?? [];
    if (!l.includes(e)) esistentiPerNumero.set(k, [...l, e]);
  };
  for (const e of opz.esistenti) {
    const n = numeroDaNota(e.note);
    if (n) aggiungi(n, e);
    const k = (e.codice || "").trim();
    if (k) aggiungi(k, e);
  }
  const giaImportati = new Set([...esistentiPerNumero.values()].flat().filter((e) => numeroDaNota(e.note)));

  return ordini.map((o): OrdinePianificato => {
    const base = { ordine: o, clienteId: opz.clientiScelti[chiaveSede(o)] || null, righe: [] as RigaDaInserire[] };
    const stessoNumero = esistentiPerNumero.get(o.numero) ?? [];
    if (stessoNumero.some((e) => !e.deleted_at)) return { ...base, esito: "gia_presente", dettaglio: "già nel CRM" };
    if (stessoNumero.length) return { ...base, esito: "nel_cestino", dettaglio: "c'è nel cestino: ripristinalo o svuota il cestino" };
    if (!base.clienteId) return { ...base, esito: "senza_cliente", dettaglio: "cliente da scegliere" };

    const mancanti: string[] = [];
    const senzaPezzi: string[] = [];
    for (const [codice, cartoni, importo, omaggio] of o.righe) {
      const p = perCodice.get(normCodiceProdotto(codice));
      if (!p) { mancanti.push(codice); continue; }
      const pezzi = Number(p.pezzi_per_cartone);
      if (!Number.isInteger(pezzi) || pezzi <= 1) { senzaPezzi.push(p.nome); continue; }
      base.righe.push({
        prodotto_id: p.id,
        quantita_cartoni: cartoni,
        quantita_pezzi: 0,
        pezzi_per_cartone: pezzi,
        prezzo_unitario: omaggio ? 0 : prezzoPezzoRiga(importo, cartoni, pezzi),
        is_omaggio: omaggio === 1,
        sc1: 0, sc2: 0, sc3: 0,
      });
    }
    if (mancanti.length) return { ...base, righe: [], esito: "prodotto_mancante", dettaglio: `codici non nel catalogo: ${[...new Set(mancanti)].join(", ")}` };
    if (senzaPezzi.length) return { ...base, righe: [], esito: "pezzi_mancanti", dettaglio: `pezzi per cartone da indicare: ${[...new Set(senzaPezzi)].join(", ")}` };

    // Possibile doppione: un ordine inserito a mano (non da questo import) con stesso cliente e data.
    const doppio = opz.esistenti.find((e) => !e.deleted_at && !giaImportati.has(e) && e.cliente_id === base.clienteId && e.data_ordine === o.data);
    if (doppio && !opz.importaComunque?.has(o.numero)) {
      return { ...base, righe: [], esito: "possibile_doppione", dettaglio: `stesso cliente e stessa data di un ordine già nel CRM${doppio.codice ? ` (${doppio.codice})` : ""}` };
    }
    return { ...base, esito: "pronto", dettaglio: "" };
  });
}

/** Totale delle righe come lo ricalcola l'app (cartoni × pezzi × prezzo a pezzo, al centesimo). */
export const totaleRighe = (righe: RigaDaInserire[]) =>
  Math.round(righe.reduce((s, r) => s + Math.round(r.quantita_cartoni * r.pezzi_per_cartone * r.prezzo_unitario * 100), 0)) / 100;

/** Dati della testata dell'ordine da inserire (senza utente e azienda). */
export function testataOrdine(p: OrdinePianificato) {
  const o = p.ordine;
  const note = [`${MARCATORE_IMPORT} Ordine Zuegg n. ${o.numero}`, o.riferimento ? `Rif. cliente: ${o.riferimento}` : null, o.note].filter(Boolean).join(" · ");
  return {
    cliente_id: p.clienteId!,
    codice: o.numero,
    data_ordine: o.data,
    data_consegna_prevista: o.consegna,
    status: o.status,
    totale: o.totale,
    prodotti: o.righe.reduce((s, r) => s + r[1], 0),
    sconto: 0,
    sconto_merce: 0,
    note,
    ...(o.status === "stand_by"
      ? { stand_by_motivo: "In attesa conferma azienda", stand_by_data_inizio: o.data, stand_by_note: "Bloccato da Zuegg: verificare prima di contarlo nel fatturato" }
      : {}),
  };
}

const MESI = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];

/** Fatturato per mese (data ordine) come lo conteranno Home e Analisi: tutti gli stati tranne stand-by. */
export function fatturatoPerMese(piano: OrdinePianificato[]) {
  return MESI.map((mese, i) => {
    const delMese = piano.filter((p) => Number(p.ordine.data.slice(5, 7)) === i + 1 && p.ordine.status !== "stand_by");
    const somma = (xs: OrdinePianificato[]) => Math.round(xs.reduce((s, p) => s + p.ordine.totale * 100, 0)) / 100;
    const entrano = delMese.filter((p) => p.esito === "pronto" || p.esito === "gia_presente");
    return { mese, ordini: delMese.length, totale: somma(delMese), entrano: somma(entrano), fuori: somma(delMese.filter((p) => !entrano.includes(p))) };
  });
}

/**
 * Ordini creati da QUESTO import (per "Annulla import e rifai"): nota che inizia
 * con "[Import storico] Ordine Zuegg n." seguito da un numero presente nel file.
 * Anche quelli nel cestino. Gli ordini inseriti a mano non ci sono mai.
 */
export function ordiniDaQuestoImport(esistenti: OrdineCrm[], ordini: OrdineZuegg[]): OrdineCrm[] {
  const numeri = new Set(ordini.map((o) => o.numero));
  return esistenti.filter((e) => numeri.has(numeroDaNota(e.note) ?? ""));
}
