// Posta di lavoro: categorie, filtri e testi. Funzioni pure (test in postaLavoro.test.ts).
import { PERSONAL_SENDERS } from "../../supabase/functions/send-order-email/senders";
import type { StatusTone } from "@/lib/orderStatus";

/** Casella personale del profilo: la posta di lavoro esiste solo per chi ne ha una (oggi "tommaso"). */
export function casellaPersonale(username: string | null | undefined): string | null {
  if (!username) return null;
  return PERSONAL_SENDERS[username.trim().toLowerCase()] ?? null;
}

export type CategoriaPosta =
  | "da_classificare" | "conferma_ordine" | "ordine_cliente" | "canvass" | "listino" | "promemoria"
  | "provvigioni" | "fattura" | "statistiche" | "altro_lavoro" | "non_lavoro";

export type StatoPosta = "da_rivedere" | "fatta" | "ignorata" | "errore";

export const CATEGORIE_POSTA: Record<CategoriaPosta, { label: string; breve: string }> = {
  conferma_ordine: { label: "Conferma d'ordine", breve: "Conferme" },
  ordine_cliente: { label: "Ordine di un cliente", breve: "Ordini" },
  canvass: { label: "Canvass / promozione", breve: "Canvass" },
  listino: { label: "Listino", breve: "Listini" },
  promemoria: { label: "Da fare", breve: "Da fare" },
  provvigioni: { label: "Provvigioni", breve: "Provvigioni" },
  fattura: { label: "Fatture e scadenze", breve: "Fatture" },
  statistiche: { label: "Statistiche vendite", breve: "Statistiche" },
  altro_lavoro: { label: "Altro di lavoro", breve: "Altro" },
  non_lavoro: { label: "Non di lavoro", breve: "Non lavoro" },
  da_classificare: { label: "In lettura", breve: "In lettura" },
};

export const STATO_POSTA: Record<StatoPosta, { label: string; tone: StatusTone }> = {
  da_rivedere: { label: "Da sistemare", tone: "warning" },
  fatta: { label: "Fatta", tone: "success" },
  ignorata: { label: "Archiviata", tone: "neutral" },
  errore: { label: "Errore", tone: "danger" },
};

export type FiltroPosta = "da_sistemare" | "urgenti" | "fatte" | "tutte";

type RigaFiltro = { stato: string; categoria: string; urgente: boolean };

/** Elenco per filtro: la posta non di lavoro compare solo in "Tutte". */
export function filtraPosta<T extends RigaFiltro>(rows: T[], filtro: FiltroPosta, categoria: CategoriaPosta | "tutte" = "tutte"): T[] {
  return rows.filter((r) => {
    if (categoria !== "tutte" && r.categoria !== categoria) return false;
    switch (filtro) {
      case "da_sistemare": return (r.stato === "da_rivedere" || r.stato === "errore") && r.categoria !== "non_lavoro";
      case "urgenti": return r.urgente && r.stato !== "fatta" && r.stato !== "ignorata";
      case "fatte": return r.stato === "fatta";
      default: return true;
    }
  });
}

export function conteggiPosta(rows: RigaFiltro[]): Record<FiltroPosta, number> {
  return {
    da_sistemare: filtraPosta(rows, "da_sistemare").length,
    urgenti: filtraPosta(rows, "urgenti").length,
    fatte: filtraPosta(rows, "fatte").length,
    tutte: rows.length,
  };
}

const giorno = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(d);

/** "09:30" oggi, "ieri", "2 dic", "2 dic 2025" (fuso di Roma). */
export function quandoRicevuta(iso: string, ora = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  if (giorno(d) === giorno(ora)) return new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit" }).format(d);
  if (giorno(d) === giorno(new Date(ora.getTime() - 86400000))) return "ieri";
  const stessoAnno = giorno(d).slice(0, 4) === giorno(ora).slice(0, 4);
  return new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "numeric", month: "short", ...(stessoAnno ? {} : { year: "numeric" }) }).format(d);
}

/** Data e ora del promemoria proposto → valore per <input type="datetime-local">. */
export function quandoPromemoria(data: string | null | undefined, ora: string | null | undefined, adesso = new Date()): string {
  if (data && /^\d{4}-\d{2}-\d{2}$/.test(data)) return `${data}T${ora && /^\d{2}:\d{2}$/.test(ora) ? ora : "09:00"}`;
  const domani = new Date(adesso.getTime() + 86400000);
  return `${giorno(domani)}T09:00`;
}

/** Tabella non ancora creata nel database (migrazione da applicare). */
export function postaNonAttiva(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  return !!e && (e.code === "42P01" || e.code === "PGRST205" || /posta_lavoro/.test(String(e.message ?? "")) && /does not exist|schema cache/.test(String(e.message ?? "")));
}

/** Classificazione salvata dalla funzione server (dati.classificazione). */
export type ClassificazionePosta = {
  categoria?: string;
  riepilogo?: string | null;
  azienda?: string | null;
  cliente?: string | null;
  codice_ordine?: string | null;
  promemoria?: { titolo: string; descrizione: string | null; data: string | null; ora: string | null; priorita: "alta" | "media" | "bassa" } | null;
  periodo?: { dal: string | null; al: string | null } | null;
  allegato_principale?: string | null;
};

export type CandidatoConferma = { ordine_id: string; codice: string; data_ordine: string | null; totale: number };

export function datiPosta(dati: unknown): { classificazione: ClassificazionePosta; candidati: CandidatoConferma[] } {
  const d = (dati && typeof dati === "object" ? dati : {}) as { classificazione?: ClassificazionePosta; conferma?: { candidati?: CandidatoConferma[] } };
  return { classificazione: d.classificazione ?? {}, candidati: d.conferma?.candidati ?? [] };
}
