import { supabase } from "@/integrations/supabase/client";
import { vociDaStatistiche, type OrdineBase, type StatisticaEsterna, type VoceStatistica } from "@/lib/statisticheEsterne";

/**
 * Caricamento condiviso delle voci da statistiche per gli aggregati
 * (Home, Analisi, Clienti, Aziende, Provvigioni…). Una sola lettura ogni
 * 30 secondi anche se molte schermate la chiedono insieme; dopo un
 * salvataggio la cache si azzera con `invalidaVociStatistiche()`.
 *
 * Se la tabella non esiste ancora (migrazione non applicata) restituisce
 * un elenco vuoto: le statistiche dell'app restano quelle degli ordini.
 */

const TTL_MS = 30_000;
let cache: { at: number; promise: Promise<CaricamentoStatistiche> } | null = null;

export type CaricamentoStatistiche = { statistiche: StatisticaEsterna[]; voci: VoceStatistica[] };

export function invalidaVociStatistiche() {
  cache = null;
}

async function leggiTutte<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string; code?: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function carica(): Promise<CaricamentoStatistiche> {
  let statistiche: StatisticaEsterna[];
  try {
    statistiche = await leggiTutte<StatisticaEsterna>((from, to) =>
      supabase.from("statistiche_esterne").select("*").order("id").range(from, to),
    );
  } catch (e) {
    console.warn("Statistiche aziende non disponibili:", e);
    return { statistiche: [], voci: [] };
  }
  if (statistiche.length === 0) return { statistiche, voci: [] };

  const aziendaIds = [...new Set(statistiche.map((s) => s.azienda_id))];
  const dal = statistiche.reduce((m, s) => (s.periodo_dal < m ? s.periodo_dal : m), statistiche[0].periodo_dal);
  const al = statistiche.reduce((m, s) => (s.periodo_al > m ? s.periodo_al : m), statistiche[0].periodo_al);
  const ordini = await leggiTutte<OrdineBase>((from, to) =>
    supabase
      .from("ordini")
      .select("id, cliente_id, azienda_id, data_ordine, totale, status")
      .in("azienda_id", aziendaIds)
      .gte("data_ordine", dal)
      .lte("data_ordine", al)
      .is("deleted_at", null)
      .order("id")
      .range(from, to),
  );
  return { statistiche, voci: vociDaStatistiche(statistiche, ordini) };
}

export function caricaStatistiche(): Promise<CaricamentoStatistiche> {
  const now = Date.now();
  if (!cache || now - cache.at > TTL_MS) {
    const promise = carica().catch((e) => {
      cache = null;
      throw e;
    });
    cache = { at: now, promise };
  }
  return cache.promise;
}

/** Solo le voci (per gli aggregati di fatturato). */
export async function caricaVociStatistiche(): Promise<VoceStatistica[]> {
  return (await caricaStatistiche()).voci;
}
