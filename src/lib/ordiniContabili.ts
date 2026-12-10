import { supabase } from "@/integrations/supabase/client";
import { toLocalISODate } from "@/lib/periodRange";
import { STATI_ESCLUSI } from "@/lib/metricsEngine";

/**
 * Ordini che entrano negli aggregati economici — UNICA regola dell'app.
 * ---------------------------------------------------------------------
 * Fuori cestino (`deleted_at` nullo), esclusi gli stati in STATI_ESCLUSI.
 * Stessa definizione della vista `ordini_contabili` (migrazione 0051), di
 * `isCounted` in metricsEngine e delle funzioni di Statistiche prodotti.
 *
 * Ogni hook che somma fatturato, ordini o clienti attivi carica gli ordini
 * da qui: niente filtri sugli stati riscritti a mano, niente query senza
 * paginazione (PostgREST restituisce al massimo 1.000 righe per risposta e
 * oltre quella soglia i totali scenderebbero senza alcun errore).
 *
 * Legge dalla tabella `ordini` con gli stessi filtri della vista, così
 * l'app funziona anche prima che la migrazione 0051 sia applicata.
 */

export { STATI_ESCLUSI };

/** Valore per `.not("status", "in", FILTRO_STATI_ESCLUSI)`. */
export const FILTRO_STATI_ESCLUSI = `(${STATI_ESCLUSI.join(",")})`;

export const PAGINA = 1000;

type Risposta<T> = { data: T[] | null; error: { message: string } | null };

/**
 * Legge tutte le pagine di una query. `build(from, to)` deve restituire la
 * query con un ordinamento stabile (es. `.order("id")`) e `.range(from, to)`.
 * Un errore su qualsiasi pagina viene lanciato: mai un totale parziale.
 */
export async function leggiTutto<T>(build: (from: number, to: number) => PromiseLike<Risposta<T>>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGINA) {
    const { data, error } = await build(from, from + PAGINA - 1);
    if (error) throw error;
    const blocco = data ?? [];
    out.push(...blocco);
    if (blocco.length < PAGINA) break;
  }
  return out;
}

export type FiltriOrdiniContabili = {
  /** Colonne PostgREST da leggere (default: le colonne base per i totali). */
  select?: string;
  dal?: Date | null;
  al?: Date | null;
  clienteIds?: string[];
  aziendaIds?: string[];
};

export const SELECT_BASE = "id, cliente_id, azienda_id, data_ordine, data_conferma, created_at, totale, status";

/**
 * Carica, a blocchi, tutti gli ordini contabili del periodo e dei filtri.
 * Il periodo è filtrato su `data_ordine` (date nel fuso locale), come nel
 * resto dell'app.
 */
export async function caricaOrdiniContabili<T = any>(f: FiltriOrdiniContabili = {}): Promise<T[]> {
  const select = f.select ?? SELECT_BASE;
  return leggiTutto<T>((from, to) => {
    let q: any = supabase
      .from("ordini")
      .select(select)
      .is("deleted_at", null)
      .not("status", "in", FILTRO_STATI_ESCLUSI);
    if (f.dal) q = q.gte("data_ordine", toLocalISODate(f.dal));
    if (f.al) q = q.lte("data_ordine", toLocalISODate(f.al));
    if (f.clienteIds && f.clienteIds.length > 0) q = q.in("cliente_id", f.clienteIds);
    if (f.aziendaIds && f.aziendaIds.length > 0) q = q.in("azienda_id", f.aziendaIds);
    return q.order("id").range(from, to);
  });
}
