/**
 * Fusione di due anagrafiche cliente (migrazione 0054).
 *
 * Il lavoro vero lo fanno le funzioni del database `unisci_clienti`,
 * `annulla_fusione_clienti` e `riepilogo_cliente`, in un'unica transazione.
 * Qui c'è solo la lettura dei loro risultati per la schermata
 * Diagnostica → Clienti doppi: confronto prima/dopo per anno e mandante.
 */
import type { StatusTone } from "@/lib/orderStatus";

export interface AggregatoOrdini {
  anno: string;
  azienda_id: string | null;
  azienda: string | null;
  ordini: number;
  importo: number;
  ordini_contabili: number;
  importo_contabile: number;
  provvigione_prevista?: number;
}

export interface AggregatoStatistiche {
  anno: number;
  azienda_id: string | null;
  azienda: string | null;
  righe: number;
  fatturato: number;
}

export interface RiepilogoCliente {
  id: string;
  nome: string;
  insegna: string | null;
  partita_iva: string | null;
  citta: string | null;
  eliminato: boolean;
  creato: string | null;
  riferimenti: Record<string, number>;
  riferimenti_totali: number;
  ordini: AggregatoOrdini[];
  statistiche_esterne: AggregatoStatistiche[];
}

export type StatoFusione = "completata" | "conflitto" | "annullata" | "nessun_doppione" | "errore";

export interface FusioneCliente {
  id: string;
  cliente_tenuto: string | null;
  cliente_unito: string | null;
  stato: StatoFusione;
  origine: string;
  nome_tenuto: string | null;
  nome_unito: string | null;
  eseguita_at: string;
  annullata_at: string | null;
  prima: { tenuto?: RiepilogoCliente; unito?: RiepilogoCliente; totale_crm?: number } | null;
  dopo: { tenuto?: RiepilogoCliente; totale_crm?: number } | null;
  spostamenti: unknown[] | null;
  rimossi: { t: string; riga: Record<string, unknown> }[] | null;
  note: string | null;
}

export interface EsitoFusione {
  esito: "anteprima" | "completata" | "conflitto" | "gia_fusa";
  fusione_id?: string;
  motivi?: string[];
  prima?: { tenuto: RiepilogoCliente; unito: RiepilogoCliente };
  dopo?: { tenuto: RiepilogoCliente };
  spostati?: number;
  rimossi?: number;
}

export const STATO_FUSIONE: Record<StatoFusione, { label: string; tone: StatusTone }> = {
  completata: { label: "Unito", tone: "success" },
  conflitto: { label: "Da decidere", tone: "warning" },
  annullata: { label: "Annullata", tone: "neutral" },
  nessun_doppione: { label: "Nessun doppione", tone: "neutral" },
  errore: { label: "Errore", tone: "danger" },
};

export interface RigaConfronto {
  chiave: string;
  anno: string;
  azienda: string;
  tenuto: number;
  unito: number;
  prima: number;
  dopo: number | null;
  ordiniPrima: number;
  ordiniDopo: number | null;
  /** true se il dopo coincide con la somma del prima (o se il dopo non c'è ancora). */
  ok: boolean;
}

const chiaveDi = (r: { anno: string | number; azienda_id: string | null }) => `${r.anno}|${r.azienda_id ?? "-"}`;
const cent = (n: number) => Math.round(Number(n || 0) * 100);

/**
 * Righe anno × mandante con i due clienti prima e il risultato dopo.
 * Usa gli importi contabili (esclusi annullati e stand-by, come nel resto del CRM).
 */
export function confrontoPerAnnoMandante(
  tenuto: AggregatoOrdini[] = [],
  unito: AggregatoOrdini[] = [],
  dopo?: AggregatoOrdini[] | null,
): RigaConfronto[] {
  const righe = new Map<string, RigaConfronto>();
  const prendi = (r: AggregatoOrdini) => {
    const k = chiaveDi(r);
    let riga = righe.get(k);
    if (!riga) {
      riga = { chiave: k, anno: String(r.anno), azienda: r.azienda ?? "Senza mandante", tenuto: 0, unito: 0, prima: 0, dopo: dopo ? 0 : null, ordiniPrima: 0, ordiniDopo: dopo ? 0 : null, ok: true };
      righe.set(k, riga);
    }
    return riga;
  };
  for (const r of tenuto) { const x = prendi(r); x.tenuto += Number(r.importo_contabile || 0); x.ordiniPrima += r.ordini; }
  for (const r of unito) { const x = prendi(r); x.unito += Number(r.importo_contabile || 0); x.ordiniPrima += r.ordini; }
  for (const r of dopo ?? []) { const x = prendi(r); x.dopo = (x.dopo ?? 0) + Number(r.importo_contabile || 0); x.ordiniDopo = (x.ordiniDopo ?? 0) + r.ordini; }
  for (const x of righe.values()) {
    x.prima = (cent(x.tenuto) + cent(x.unito)) / 100;
    x.ok = x.dopo === null || (cent(x.dopo) === cent(x.prima) && x.ordiniDopo === x.ordiniPrima);
  }
  return [...righe.values()].sort((a, b) => b.anno.localeCompare(a.anno) || a.azienda.localeCompare(b.azienda, "it"));
}

/** Nomi leggibili delle tabelle collegate, per il riepilogo dei riferimenti. */
const NOMI_TABELLE: Record<string, string> = {
  ordini: "Ordini",
  visite: "Visite",
  client_visits: "Visite",
  client_notes: "Note",
  eventi: "Appuntamenti",
  documenti: "Documenti",
  statistiche_esterne: "Statistiche",
  customer_product_prices: "Prezzi",
  customer_price_history: "Storico prezzi",
  clienti_alias: "Nomi alternativi",
  chat_cliente_messaggi: "Chat",
  scadenziario_fatture: "Fatture",
  ordini_bozze: "Bozze ordine",
  notifiche: "Notifiche",
  reorder_tracking: "Riordino",
  commercial_proposals: "Proposte",
  contratti_clienti: "Contratti",
  ai_promemoria: "Promemoria",
  posta_lavoro: "Email",
  agente_email_fonti: "Email agente",
  comunicazioni_log: "Comunicazioni",
};

export function riferimentiLeggibili(rif: Record<string, number> = {}): { nome: string; n: number }[] {
  const somma = new Map<string, number>();
  for (const [k, n] of Object.entries(rif)) {
    const tabella = k.split(".")[0];
    const nome = NOMI_TABELLE[tabella] ?? tabella.replace(/_/g, " ");
    somma.set(nome, (somma.get(nome) ?? 0) + Number(n || 0));
  }
  return [...somma.entries()].map(([nome, n]) => ({ nome, n })).sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome, "it"));
}

/** Messaggio leggibile da un errore del database (mai testo tecnico grezzo). */
export function messaggioErroreFusione(err: unknown): string {
  const msg = err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "";
  if (/Non autorizzato/i.test(msg)) return "Solo i membri dell'agenzia possono unire clienti.";
  if (/Doppione non risolvibile|Restano|Totali|Totale ordini/i.test(msg)) return msg.replace(/^.*?ERROR:\s*/i, "");
  if (/function .* does not exist|Could not find the function/i.test(msg)) return "La funzione di fusione non è ancora attiva: va applicata la migrazione 0054.";
  if (/Cliente non trovato/i.test(msg)) return "Uno dei due clienti non esiste più.";
  if (/due clienti diversi/i.test(msg)) return "Scegli due clienti diversi.";
  return "Operazione non riuscita. Nessun dato è stato modificato: riprova.";
}

// --- Prevenzione: avviso prima di creare un doppione --------------------------

const FORME_GIURIDICHE = /\b(s\.?\s?r\.?\s?l\.?s?|s\.?\s?n\.?\s?c\.?|s\.?\s?a\.?\s?s\.?|s\.?\s?p\.?\s?a\.?|soc(ieta)?\.?\s*coop(erativa)?|di\s+[a-z]\.?\s*[a-z]?\.?)\s*$/;

/** Nome confrontabile: minuscole, senza accenti, forma giuridica e punteggiatura. */
export function nomeConfrontabile(nome: string | null | undefined): string {
  let s = (nome ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
  for (let i = 0; i < 2; i++) s = s.replace(FORME_GIURIDICHE, "").trim();
  return s.replace(/&/g, " e ").replace(/[^a-z0-9]+/g, "");
}

export function pivaConfrontabile(piva: string | null | undefined): string {
  const s = (piva ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  return /^IT\d{11}$/.test(s) ? s.slice(2) : s;
}

export interface PossibileDoppione { id: string; nome: string; citta?: string | null; motivo: "piva" | "nome" }

/**
 * Clienti attivi che sembrano lo stesso del nuovo: stessa partita IVA, oppure
 * stesso nome a meno di maiuscole, punteggiatura e forma giuridica.
 * Non blocca: serve a far scegliere quello esistente invece di crearne un altro.
 */
export function possibiliDoppioni(
  nuovo: { nome?: string | null; partita_iva?: string | null },
  clienti: { id: string; nome: string; citta?: string | null; partita_iva?: string | null; deleted_at?: string | null }[],
  escludiId?: string | null,
): PossibileDoppione[] {
  const piva = pivaConfrontabile(nuovo.partita_iva);
  const nome = nomeConfrontabile(nuovo.nome);
  const out: PossibileDoppione[] = [];
  for (const c of clienti) {
    if (c.id === escludiId || c.deleted_at) continue;
    if (piva.length >= 8 && pivaConfrontabile(c.partita_iva) === piva) out.push({ id: c.id, nome: c.nome, citta: c.citta, motivo: "piva" });
    else if (nome.length >= 3 && nomeConfrontabile(c.nome) === nome) out.push({ id: c.id, nome: c.nome, citta: c.citta, motivo: "nome" });
  }
  return out.slice(0, 3);
}
