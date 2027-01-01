import { useSyncExternalStore } from "react";

/**
 * Dati degli import una tantum (prodotti e ordini Zuegg, ordini Ricola).
 *
 * Contengono clienti, partite IVA e importi: non stanno mai nel codice né nel
 * sito pubblicato, che chiunque può scaricare. L'agente sceglie il file dal
 * proprio dispositivo: resta in memoria finché l'app è aperta, non si salva e
 * non si invia da nessuna parte.
 */

/** [codice prodotto, cartoni, importo riga €, omaggio (1) o no (0)]. */
export type RigaOrdineZuegg = [codice: string, cartoni: number, importo: number, omaggio: 0 | 1];

export type OrdineZuegg = {
  /** Numero ordine Zuegg: diventa il codice dell'ordine nel CRM. */
  numero: string;
  data: string;
  cliente: string;
  localita: string;
  riferimento: string | null;
  consegna: string | null;
  statoZuegg: string;
  status: "completato" | "in_attesa" | "stand_by";
  /** Totale = somma delle righe. */
  totale: number;
  note: string | null;
  righe: RigaOrdineZuegg[];
};

export type RigaProdottoZuegg = {
  /** Riga del foglio Excel, per ritrovarla nel file. */
  riga: number;
  /** Testo: gli zeri iniziali restano. */
  codice: string;
  nome: string;
  marchio: "Zuegg" | "Skipper";
  formato: string;
  categoria: string;
  prezzoCartone: number;
};

/** [codice materiale Ricola, quantità nell'unità del file (CT, SET o PZ), netto riga €]. */
export type RigaOrdineRicola = [codice: string, quantita: number, netto: number];

export type OrdineRicola = {
  /** Numero ordine Ricola: diventa il codice dell'ordine nel CRM. */
  numero: string;
  data: string;
  /** Tipo documento del portale (ZOR, ZOB). */
  tipo: string;
  /** Committente (chi compra). */
  cliente: string;
  destinatario: string;
  localita: string;
  riferimento: string | null;
  statoRicola: string;
  status: "completato" | "spedito" | "in_attesa";
  /** Valore totale del portale = somma dei netti di riga. */
  totale: number;
  /** Blocco segnalato dal portale. */
  controllo: string | null;
  righe: RigaOrdineRicola[];
};

export type ArticoloRicola = {
  /** Numero materiale Ricola: il codice prodotto nel CRM. */
  codice: string;
  /** Sigla davanti alla descrizione nel portale. */
  sigla: string | null;
  nome: string;
  /** Unità delle quantità nel file: CT cartoni, SET espositori, PZ pezzi. */
  unita: "CT" | "SET" | "PZ";
  /** Prezzo lordo per unità (CT, SET o PZ) nell'ordine più recente del file. */
  prezzoUdm: number;
};

/** `sedi`: destinatario|località come nel file del portale. I dati che la fonte non riporta sono null (N/D). */
export type ClienteRicolaDaCreare = {
  sedi: string[];
  nome: string;
  partita_iva: string | null;
  indirizzo: string | null;
  cap: string | null;
  citta: string;
  provincia: string;
  telefono: string | null;
  fonte: string;
};

export type DatiImport = {
  zuegg: { ordini: OrdineZuegg[]; prodotti: RigaProdottoZuegg[] };
  ricola: { ordini: OrdineRicola[]; articoli: ArticoloRicola[]; clienti: ClienteRicolaDaCreare[] };
};
export type TipoImport = keyof DatiImport;

const NOMI: Record<TipoImport, string> = { zuegg: "Zuegg", ricola: "Ricola" };

type Oggetto = Record<string, unknown>;
const testo = (v: unknown): v is string => typeof v === "string";
const testoONull = (v: unknown) => v === null || testo(v);
const numero = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const giorno = (v: unknown) => testo(v) && /^\d{4}-\d{2}-\d{2}$/.test(v);
const elenco = (v: unknown, valido: (x: Oggetto) => boolean): boolean =>
  Array.isArray(v) && v.length > 0 && v.every((x) => !!x && typeof x === "object" && valido(x as Oggetto));
const righe = (v: unknown, colonne: number) =>
  Array.isArray(v) && v.every((r) => Array.isArray(r) && r.length === colonne && testo(r[0]) && r.slice(1).every(numero));

const CONTROLLI: Record<TipoImport, (d: Oggetto) => boolean> = {
  zuegg: (d) =>
    elenco(d.ordini, (o) =>
      testo(o.numero) && giorno(o.data) && testo(o.cliente) && testo(o.localita) && testoONull(o.riferimento) &&
      (o.consegna === null || giorno(o.consegna)) && testoONull(o.note) && numero(o.totale) &&
      ["completato", "in_attesa", "stand_by"].includes(String(o.status)) && righe(o.righe, 4)) &&
    elenco(d.prodotti, (p) =>
      numero(p.riga) && testo(p.codice) && testo(p.nome) && testo(p.formato) && testo(p.categoria) &&
      ["Zuegg", "Skipper"].includes(String(p.marchio)) && numero(p.prezzoCartone)),
  ricola: (d) =>
    elenco(d.ordini, (o) =>
      testo(o.numero) && giorno(o.data) && testo(o.cliente) && testo(o.destinatario) && testo(o.localita) &&
      testoONull(o.riferimento) && testoONull(o.controllo) && numero(o.totale) &&
      ["completato", "spedito", "in_attesa"].includes(String(o.status)) && righe(o.righe, 3)) &&
    elenco(d.articoli, (a) =>
      testo(a.codice) && testoONull(a.sigla) && testo(a.nome) && ["CT", "SET", "PZ"].includes(String(a.unita)) && numero(a.prezzoUdm)) &&
    Array.isArray(d.clienti) &&
    (d.clienti.length === 0 || elenco(d.clienti, (c) =>
      Array.isArray(c.sedi) && c.sedi.every(testo) && testo(c.nome) && testoONull(c.partita_iva) && testo(c.citta) && testo(c.provincia))),
};

/** Legge il contenuto del file e lo controlla per intero: un file sbagliato o a metà non entra mai. */
export function leggiDatiImport<T extends TipoImport>(contenuto: string, tipo: T): DatiImport[T] {
  let dati: Oggetto | null = null;
  try {
    const x = JSON.parse(contenuto) as unknown;
    if (x && typeof x === "object" && !Array.isArray(x)) dati = x as Oggetto;
  } catch {
    /* non è un file JSON: messaggio sotto */
  }
  if (dati?.tipo !== `amg-import-${tipo}-2026`) throw new Error(`Questo non è il file dell'import ${NOMI[tipo]}.`);
  if (!CONTROLLI[tipo](dati)) throw new Error("Il file è incompleto o modificato. Usa la copia originale.");
  return dati as unknown as DatiImport[T];
}

const memoria: { zuegg: DatiImport["zuegg"] | null; ricola: DatiImport["ricola"] | null } = { zuegg: null, ricola: null };
const ascoltatori = new Set<() => void>();

/** Tiene i dati in memoria per le schermate di import (null = dimentica). */
export function impostaDatiImport<T extends TipoImport>(tipo: T, dati: DatiImport[T] | null) {
  (memoria as Record<TipoImport, unknown>)[tipo] = dati;
  ascoltatori.forEach((f) => f());
}

export function useDatiImport<T extends TipoImport>(tipo: T): DatiImport[T] | null {
  return useSyncExternalStore(
    (f) => {
      ascoltatori.add(f);
      return () => void ascoltatori.delete(f);
    },
    () => memoria[tipo] as DatiImport[T] | null,
    () => null,
  );
}
