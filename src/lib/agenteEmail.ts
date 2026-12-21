// Agente email (servizio su Railway): client delle API e testi dell'interfaccia.
// Le API rispondono solo alla sessione di Tommaso (controllo sul server); il
// token di sessione dell'app è l'unica credenziale che parte dal dispositivo.
import { supabase } from "@/integrations/supabase/client";
import type { StatusTone } from "@/lib/orderStatus";

export const AGENTE_EMAIL_URL = ((import.meta.env.VITE_AGENTE_EMAIL_URL as string | undefined) ?? "").replace(/\/+$/, "");

export type StatoCasella = {
  indirizzo: string;
  nome: string;
  attiva: boolean;
  stato: "non_collegata" | "pronta" | "attiva" | "errore";
  password_presente: boolean;
  /** Forma del valore salvato su Railway (il valore non lascia mai il server). */
  password_forma?: "ok" | "assente" | "sospetta";
  lettura_dal: string | null;
  ultimo_ok: string | null;
  ultimo_errore: string | null;
  ultimo_errore_at: string | null;
  prossima_esecuzione: string | null;
};

export type StatoAgente = {
  collegato: boolean;
  collegato_at: string | null;
  in_pausa: boolean;
  modalita_prova: boolean;
  ora_richiamo: string;
  anticipo_giorni: number;
  intervallo_minuti: number;
  demo: boolean;
  caselle: StatoCasella[];
  conteggi: { in_attesa: number; errori: number; da_verificare: number; create_24h: number };
  /** AI facoltativa per i casi dubbi (assente sui worker più vecchi). */
  ai?: { attiva: boolean; modello: string | null; chiamate_oggi: number; ultimo_errore: string | null; ultimo_errore_at: string | null };
};

export type Parte = { id: string; nome: string; motivi?: string[] } | null;

/** Riga del documento che il bot non ha saputo abbinare: la sceglie Tommaso (e il bot la ricorda). */
export type RigaDaAbbinare = {
  testo: string; originale: string; quantita: string; motivo: string; candidati: { id: string; nome: string }[];
  /** Importo della riga sul documento, se scritto (es. "1,90 €"). */
  importo?: string;
  /** La descrizione sembra bancale, spese o contrassegno: si propone "Non è un prodotto". */
  non_prodotto_suggerito?: boolean;
};

/** Valore speciale per una riga che non è un prodotto (bancale, contrassegno): la si salta, anche nelle mail future. */
export const NON_PRODOTTO = "non_prodotto";

export type VoceCoda = {
  chiave: string | null;
  tipo: string;
  titolo: string;
  dove: string | null;
  stato: "in_coda" | "errore" | "applicata" | "simulata" | "da_applicare" | "scartata";
  da_verificare: string | null;
  correggibile: string[];
  candidati: { id: string; codice: string | null; data: string; totale: number; punteggio: number }[] | null;
  abbinare?: RigaDaAbbinare[] | null;
  errore: string | null;
  risultato: Record<string, unknown> | null;
  lotto: string | null;
  creato_at: string;
  messaggio_id: string;
  casella: string;
  mittente: string | null;
  oggetto: string | null;
  ricevuta: string;
  categoria: string | null;
  mandante: Parte;
  grossista: Parte;
  correzioni: Record<string, unknown> | null;
};

export type Elemento = Omit<VoceCoda, "correggibile" | "candidati" | "abbinare" | "errore" | "categoria" | "correzioni"> & { applicata_at: string | null };

export type AnteprimaAzione = { chiave: string; tipo: string; titolo: string; dove: string; daVerificare: string | null; soloCoda: boolean };
export type Anteprima = {
  nome: string;
  oggetto?: string;
  da?: { nome: string | null; email: string };
  ricevuta?: string;
  errore?: string;
  allegati?: { nome: string; leggibile: boolean; motivo: string | null }[];
  analisi?: {
    categoria: string;
    motivi: string[];
    mittenteEffettivo: string | null;
    inoltratoDa: string | null;
    mandante: Parte;
    grossista: Parte;
    documenti: { nome: string; tipo: string | null; numero: string | null; data: string | null; righe: number; leggibile: boolean; nota: string | null }[];
    scadenza: { etichetta: string } | null;
    azioni: AnteprimaAzione[];
  };
};

export type Lotto = { lotto: string; creato_at: string; messaggi: number; applicate: number; da_verificare: number; duplicati: number };

export class ErroreAgente extends Error {
  stato: number;
  constructor(stato: number, m: string) {
    super(m);
    this.stato = stato;
  }
}

export async function chiamaAgente<T>(percorso: string, corpo?: unknown): Promise<T> {
  if (!AGENTE_EMAIL_URL) throw new ErroreAgente(0, "Servizio agente email non configurato in questa versione dell'app");
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ErroreAgente(401, "Accedi di nuovo per continuare");
  let r: Response;
  try {
    r = await fetch(`${AGENTE_EMAIL_URL}${percorso}`, {
      method: corpo === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${token}`, ...(corpo === undefined ? {} : { "Content-Type": "application/json" }) },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
  } catch {
    throw new ErroreAgente(0, "Servizio agente email non raggiungibile. Controlla la connessione e riprova.");
  }
  const testo = await r.text();
  let json: unknown = null;
  try {
    json = testo ? JSON.parse(testo) : null;
  } catch {
    json = null;
  }
  if (!r.ok) throw new ErroreAgente(r.status, (json as { errore?: string } | null)?.errore ?? "Richiesta non riuscita");
  return json as T;
}

/** File di un documento creato dall'agente (archiviato su Railway, non nello storage dell'app). */
export function eFileAgente(storagePath: string) {
  return /\/agente-email\/[0-9a-f]{64}\//.test(storagePath);
}

export async function scaricaFileAgente(storagePath: string): Promise<Blob> {
  const sha = /\/agente-email\/([0-9a-f]{64})\//.exec(storagePath)?.[1];
  if (!sha || !AGENTE_EMAIL_URL) throw new Error("File non disponibile");
  const { data } = await supabase.auth.getSession();
  const r = await fetch(`${AGENTE_EMAIL_URL}/file/${sha}?path=${encodeURIComponent(storagePath)}`, {
    headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` },
  });
  if (!r.ok) throw new Error(r.status === 404 ? "Documento non trovato o non autorizzato" : "File non disponibile");
  return r.blob();
}

// ── Testi ────────────────────────────────────────────────────────────────────

export const STATO_CASELLA: Record<StatoCasella["stato"], { label: string; tone: StatusTone }> = {
  non_collegata: { label: "Da collegare", tone: "warning" },
  pronta: { label: "Collegata, in attesa di attivazione", tone: "info" },
  attiva: { label: "Attiva", tone: "success" },
  errore: { label: "Errore", tone: "danger" },
};

export const TIPO_ELEMENTO: Record<string, string> = {
  ordine: "Ordine",
  bozza_ordine: "Bozza d'ordine",
  conferma: "Conferma",
  promemoria: "Promemoria",
  attivita: "Attività",
  documento: "Documento",
  canvass: "Canvass",
  proposta: "Proposta",
  sollecito: "Sollecito",
  messaggio: "Email",
};

export const CATEGORIA_EMAIL: Record<string, string> = {
  lavoro: "Lavoro",
  informativa: "Solo informativa",
  personale: "Personale",
  pubblicita: "Pubblicità",
};

/** Dove aprire l'elemento creato (stessi link delle notifiche). */
export function linkElemento(v: { tipo: string; risultato: Record<string, unknown> | null }): string | null {
  const r = v.risultato ?? {};
  const s = (k: string) => (typeof r[k] === "string" ? (r[k] as string) : null);
  if (s("conferma_id") && s("ordine_id")) return `/ordini?ordine=${s("ordine_id")}&conferma=${s("conferma_id")}`;
  if (s("ordine_id")) return `/ordini?ordine=${s("ordine_id")}`;
  if (s("bozza_id")) return `/ordini?bozza=${s("bozza_id")}`;
  if (s("promemoria_id")) return `/promemoria?id=${s("promemoria_id")}`;
  if (s("canvass_id")) return `/canvass`;
  return null;
}

const DT = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
export function quando(iso: string | null | undefined): string {
  return iso ? DT.format(new Date(iso)) : "N/D";
}
