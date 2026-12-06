// Pagina Mail: tipi delle risposte del worker e testi dell'interfaccia.
import type { StatusTone } from "@/lib/orderStatus";
import type { RigaDaAbbinare } from "@/lib/agenteEmail";

export type CategoriaMail = "conferma" | "ordine" | "sollecito" | "documento" | "promemoria" | "altro";
export type StatoMail = "in_elaborazione" | "errore" | "da_abbinare" | "da_verificare" | "collegata" | "simulata" | "nessuna_azione";
export type CodiceAzione = "riprova" | "abbina_ordine" | "seleziona_cliente" | "seleziona_mandante" | "abbina_prodotti" | "completa_bozza" | "controlla" | "verifica";
export type VistaMail = "tutte" | "da_verificare" | "da_abbinare" | "collegate";

export type Collegamento = { tipo: "ordine" | "bozza" | "promemoria" | "documento" | "canvass"; id: string; etichetta: string; link: string; nota?: string };

export type MailRiepilogo = {
  id: string;
  casella: string;
  ricevuta: string;
  mittente: string | null;
  inoltrata_da: string | null;
  oggetto: string;
  mandante: { id: string; nome: string } | null;
  cliente: { id: string; nome: string } | null;
  categoria: CategoriaMail;
  categorie: CategoriaMail[];
  stato: StatoMail;
  azione: { codice: CodiceAzione; etichetta: string; motivo: string | null; link?: string } | null;
  dubbi: string[];
  collegamenti: Collegamento[];
  allegati: number;
  prova: boolean;
};

export type ConteggiMail = {
  tutte: number;
  intervento: number;
  da_verificare: number;
  da_abbinare: number;
  collegate: number;
  motivi: { codice: string; etichetta: string; n: number }[];
};

export type CandidatoOrdine = {
  id: string;
  codice: string | null;
  data: string;
  totale: number;
  punteggio: number;
  azienda_id?: string;
  cliente_id?: string;
  motivi?: string[];
  differenze?: string[];
  prodotti?: string;
};

export type AllegatoMail = {
  indice: number;
  nome: string;
  mime: string;
  dimensione: number;
  leggibile: boolean;
  motivo: string | null;
  tipo: string | null;
  numero: string | null;
  data: string | null;
  righe: number;
  riferimentoAmg: string | null;
  riferimentoOrdine: string | null;
  destinazione: string | null;
  imponibile: number | null;
};

export type AzioneMail = {
  chiave: string;
  tipo: string;
  titolo: string;
  dove: string | null;
  stato: string;
  da_verificare: string | null;
  visto: boolean;
  candidati: CandidatoOrdine[];
  abbinare: RigaDaAbbinare[];
  risultato: Record<string, unknown> | null;
  errore: string | null;
  correggibile: string[];
};

type Parte = { id: string; nome: string; motivi?: string[] } | null;
export type PropostaAi = { id: string; nome: string; citazione: string; fonte: string };

export type MailDettaglio = MailRiepilogo & {
  destinatari: { a: string[]; cc: string[] } | null;
  testo: {
    nuovo: string;
    inoltro: { mittente: string | null; data: string | null; oggetto: string | null; testo: string } | null;
    citato: string;
  } | null;
  allegati: AllegatoMail[];
  analisi: {
    motivi: string[];
    segnali: string[];
    mandante: Parte;
    grossista: Parte;
    ruoli: { scrive?: string | null; inoltra?: string | null; vende?: string | null; acquista?: string | null; consegna?: string | null } | null;
    scadenza: { etichetta: string } | null;
    conflitto: { testo: { id: string; nome: string }; documento: { id: string; nome: string } } | null;
    /** Proposte dell'AI (facoltativa) con il brano della mail che le giustifica. */
    ai?: { mandante: PropostaAi | null; cliente: PropostaAi | null; scadenza: { citazione: string; fonte: string } | null } | null;
  } | null;
  correzioni: Record<string, unknown>;
  contenuto: boolean;
  azioni: AzioneMail[];
};

export const ETICHETTA_CATEGORIA: Record<CategoriaMail, string> = {
  conferma: "Conferma d'ordine",
  ordine: "Ordine",
  sollecito: "Sollecito",
  documento: "Listino o proposta",
  promemoria: "Promemoria o richiesta",
  altro: "Altro",
};

export const CATEGORIE_FILTRO: { value: CategoriaMail; label: string }[] = [
  { value: "conferma", label: "Conferme d'ordine" },
  { value: "ordine", label: "Ordini" },
  { value: "promemoria", label: "Promemoria e richieste" },
  { value: "documento", label: "Listini e proposte" },
  { value: "sollecito", label: "Solleciti" },
  { value: "altro", label: "Altro" },
];

export const STATO_MAIL: Record<StatoMail, { label: string; tone: StatusTone }> = {
  in_elaborazione: { label: "In elaborazione", tone: "info" },
  errore: { label: "Errore", tone: "danger" },
  da_abbinare: { label: "Da abbinare", tone: "warning" },
  da_verificare: { label: "Da verificare", tone: "warning" },
  collegata: { label: "Collegata", tone: "success" },
  simulata: { label: "Simulata", tone: "info" },
  nessuna_azione: { label: "Solo da leggere", tone: "neutral" },
};

const EURO = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });
export const euro = (n: number | null | undefined) => (n == null ? "N/D" : EURO.format(n));
export const dataBreve = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "N/D");
