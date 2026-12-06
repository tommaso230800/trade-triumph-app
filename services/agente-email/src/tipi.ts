// Tipi condivisi del worker.

export type Azienda = { id: string; nome: string; email: string | null; partita_iva: string | null; alias: string[]; contatti: string[] };
export type Cliente = {
  id: string;
  nome: string;
  ragione_sociale: string | null;
  partita_iva: string | null;
  email: string | null;
  pec: string | null;
  email_aggiuntive: string[];
  citta: string | null;
  alias: { nome: string | null; azienda_id: string | null; codice: string | null; partita_iva: string | null }[];
};
export type Prodotto = {
  id: string;
  azienda_id: string;
  nome: string;
  codice: string | null;
  formato: string | null;
  pezzi_per_cartone: number;
  prezzo_listino: number;
  prezzo_vendita: number | null;
};
export type Membro = { user_id: string; nome: string; email: string | null };
export type Contesto = {
  titolare: string; owner: string; aziende: Azienda[]; clienti: Cliente[]; prodotti: Prodotto[]; membri: Membro[];
  /** Abbinamenti scelti a mano, per mandante: azienda_id → (testo riga → prodotto_id). */
  abbinamenti?: Record<string, Record<string, string>>;
  /** Riferimenti esterni già confermati: numero conferma della mandante / rif. cliente → ordine. */
  riferimenti?: { azienda_id: string; tipo: "conferma_mandante" | "rif_cliente"; valore: string; ordine_id: string }[];
};

export type RigaCrm = {
  id: string;
  prodotto_id: string;
  prodotto_nome: string | null;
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
export type OrdineCrm = {
  id: string;
  codice: string | null;
  azienda_id: string | null;
  cliente_id: string | null;
  data_ordine: string;
  status: string;
  totale: number;
  note: string | null;
  data_consegna_prevista: string | null;
  fonti: string[];
  righe: RigaCrm[];
};

/** Cella di una riga di documento: x = posizione orizzontale (PDF) o indice di colonna (Excel). */
export type Cella = { x: number; fine: number; testo: string; y?: number };

export type Allegato = {
  nome: string;
  mime: string;
  dimensione: number;
  sha256: string;
  contenuto: Buffer;
  testo: string;
  /** Righe del documento ricostruite per posizione (PDF) o celle (Excel). */
  righe: Cella[][];
  leggibile: boolean;
  motivoIlleggibile: string | null;
};

export type Messaggio = {
  messageId: string;
  ricevuta: Date;
  da: { nome: string | null; email: string };
  a: string[];
  cc: string[];
  oggetto: string;
  testo: string;
  inReplyTo: string | null;
  references: string[];
  intestazioni: Record<string, string>;
  allegati: Allegato[];
};
