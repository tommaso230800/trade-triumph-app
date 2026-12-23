// Assistente DOT — tipi e regole pure condivise fra server e app.

/** Reparti dell'orchestratore: un solo modello, strumenti divisi per competenza. */
export const REPARTI = { clienti: "Clienti", ordini: "Ordini", aziende: "Aziende", analisi: "Analisi", documenti: "Documenti", email: "Email", agenda: "Agenda", memoria: "Memoria", verifica: "Verifica" } as const;
export type Reparto = keyof typeof REPARTI;

export type StatoPasso = "in_esecuzione" | "completata" | "da_verificare" | "errore";
/** Un'operazione realmente eseguita dal server (mai ragionamenti, mai avanzamenti finti). */
export type Passo = { id: string; reparto: Reparto; etichetta: string; stato: StatoPasso; ms?: number; link?: string | null };

export type Grafico = {
  tipo: "grafico";
  id: string;
  titolo: string;
  forma: "barre" | "mesi";
  unita: "euro" | "numero";
  etichette: string[];
  serie: { nome: string; valori: (number | null)[] }[];
  nota?: string | null;
  link?: string | null;
};
export type Scheda = { tipo: "scheda"; id: string; genere: "cliente" | "azienda" | "ordine" | "documento" | "mail"; titolo: string; righe: [string, string][]; link: string };
export type CategoriaConferma = "verificata" | "probabile" | "nessuna";
export type CandidatoConferma = { id: string; codice: string | null; data: string | null; totale: number | null; motivi: string[]; differenze: string[]; prodotti?: string | null };
export type EsitoConferma = {
  tipo: "conferma";
  id: string;
  mail_id: string;
  oggetto: string;
  categoria: CategoriaConferma;
  criteri: string[];
  documento: { numero: string | null; data: string | null; riferimento: string | null; imponibile: number | null; righe: number };
  candidati: CandidatoConferma[];
  collegato: { id: string; etichetta: string } | null;
};
export type Vista = Grafico | Scheda | EsitoConferma;

export type EsitoVerifica = { stato: "ok" | "da_verificare"; controllati: number; non_trovati: string[] };

export type ExtraMessaggio = {
  viste?: Vista[];
  verifica?: EsitoVerifica | null;
  passi?: Passo[];
  /** La risposta usa testi scritti da terzi: niente azioni automatiche. */
  esterno?: boolean;
  contesto?: { tipo: string; nome: string; link: string } | null;
  allegati?: { nome: string; tipo: "testo" | "immagine"; testo?: string }[];
};

/** Righe NDJSON inviate all'app mentre l'assistente lavora. */
export type EventoFlusso =
  | { t: "inizio"; conversazione_id: string; processo_id: string; contesto: ExtraMessaggio["contesto"] }
  | { t: "passo"; passo: Passo }
  | { t: "testo"; d: string }
  | { t: "azzera" }
  | { t: "fine"; conversazione_id: string; messaggio: unknown; uso?: number; limite?: number }
  | { t: "errore"; error: string; stato: number };

// ─── Permessi ──────────────────────────────────────────────────────────────

export type Modalita = "consultazione" | "operativa" | "automatica";
export type Livello = "no" | "conferma" | "automatico";
export const PERMESSI = [
  { chiave: "lettura_email", nome: "Lettura email", solo_lettura: true },
  { chiave: "creazione_bozze", nome: "Bozze email" },
  { chiave: "invio_email", nome: "Invio email" },
  { chiave: "creazione_ordini", nome: "Nuovi ordini" },
  { chiave: "creazione_clienti", nome: "Nuovi clienti" },
  { chiave: "note", nome: "Note cliente", automatico: true },
  { chiave: "abbinamento_conferme", nome: "Abbinamento conferme" },
  { chiave: "documenti", nome: "Lettura documenti", solo_lettura: true },
  { chiave: "promemoria", nome: "Promemoria e appuntamenti", automatico: true },
] as const satisfies readonly { chiave: string; nome: string; solo_lettura?: boolean; automatico?: boolean }[];
export type Permesso = (typeof PERMESSI)[number]["chiave"];
export type Permessi = Partial<Record<Permesso, Livello>>;

/** Stessa regola di public.assistente_permesso (0062): predefinito "conferma", email e ordini mai automatici. */
export function livelloPermesso(modalita: Modalita, permessi: Permessi, chiave: Permesso): Livello {
  const def = PERMESSI.find((p) => p.chiave === chiave) as { solo_lettura?: boolean; automatico?: boolean } | undefined;
  const scelto = permessi[chiave];
  const liv: Livello = scelto === "no" || scelto === "automatico" ? scelto : "conferma";
  if (liv === "no") return "no";
  if (def?.solo_lettura) return "conferma";
  if (modalita === "consultazione") return "no";
  if (liv === "automatico" && (modalita !== "automatica" || !def?.automatico)) return "conferma";
  return liv;
}

// ─── Pagina aperta ─────────────────────────────────────────────────────────

export type PaginaAperta = { tipo: "cliente" | "azienda" | "ordine" | "mail"; id: string } | null;

/** Record aperto nella pagina, ricavato dall'indirizzo (nessun dato oltre all'id). */
export function paginaAperta(percorso: string): PaginaAperta {
  const [path, query = ""] = percorso.split("?");
  const q = new URLSearchParams(query);
  const uuid = "([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})";
  const m = (re: string) => new RegExp(re, "i").exec(path)?.[1];
  const cliente = m(`^/clienti/${uuid}$`) ?? m(`^/conversazioni/${uuid}$`);
  if (cliente) return { tipo: "cliente", id: cliente };
  const azienda = m(`^/aziende/${uuid}$`) ?? m(`^/analytics/azienda/${uuid}$`);
  if (azienda) return { tipo: "azienda", id: azienda };
  const ordine = path === "/ordini" ? q.get("ordine") : null;
  if (ordine && new RegExp(`^${uuid}$`, "i").test(ordine)) return { tipo: "ordine", id: ordine };
  const mail = path === "/mail" ? q.get("id") : null;
  if (mail && /^\d{1,18}$/.test(mail)) return { tipo: "mail", id: mail };
  return null;
}
