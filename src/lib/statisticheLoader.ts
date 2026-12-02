import { supabase } from "@/integrations/supabase/client";
import { vociDaStatistiche, type OrdineBase, type StatisticaEsterna, type VoceStatistica } from "@/lib/statisticheEsterne";
import type { FatturaEsterna, ImportFatture } from "@/lib/fattureEsterne";
import { conFattureIncorporate } from "@/lib/fattureIncorporate";
import { numeroFatturaDaNota } from "@/lib/ordiniDaFatture";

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

export type CaricamentoStatistiche = {
  statistiche: StatisticaEsterna[];
  fatture: FatturaEsterna[];
  importi: ImportFatture[];
  voci: VoceStatistica[];
};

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

/** Lettura che non blocca l'app se la tabella non esiste ancora (migrazione da applicare). */
async function leggiSeEsiste<T>(nome: string, build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string; code?: string } | null }>): Promise<T[]> {
  try {
    return await leggiTutte<T>(build);
  } catch (e) {
    console.warn(`${nome} non disponibili:`, e);
    return [];
  }
}

async function carica(): Promise<CaricamentoStatistiche> {
  const [statisticheDb, fattureDb, importiDb, aziende, clienti, ordiniDaFattura] = await Promise.all([
    leggiSeEsiste<StatisticaEsterna>("Statistiche aziende", (from, to) => supabase.from("statistiche_esterne").select("*").order("id").range(from, to)),
    leggiSeEsiste<FatturaEsterna>("Fatture storiche", (from, to) => supabase.from("fatture_esterne").select("*").order("id").range(from, to)),
    leggiSeEsiste<ImportFatture>("Import fatture", (from, to) => supabase.from("import_fatture_esterne").select("*").order("id").range(from, to)),
    leggiSeEsiste<{ id: string; nome: string }>("Aziende", (from, to) => supabase.from("aziende").select("id, nome").is("deleted_at", null).order("id").range(from, to)),
    leggiSeEsiste<{ id: string; nome: string }>("Clienti", (from, to) => supabase.from("clienti").select("id, nome").is("deleted_at", null).order("id").range(from, to)),
    // Ordini creati dalle fatture storiche (lib/ordiniDaFatture): per quelle fatture conta l'ordine.
    leggiSeEsiste<{ id: string; azienda_id: string | null; note: string | null }>("Ordini da fatture", (from, to) =>
      supabase.from("ordini").select("id, azienda_id, note").ilike("note", "Fattura storica n. %").is("deleted_at", null).order("id").range(from, to),
    ),
  ]);
  // Fatture Zuegg 2026 incorporate nell'app finché la migrazione 0037 non le
  // porta nel database (lib/fattureIncorporate): mai contate due volte.
  const unite = conFattureIncorporate({ statistiche: statisticheDb, fatture: fattureDb, importi: importiDb }, aziende, clienti);
  const ordinePer = new Map<string, string>();
  ordiniDaFattura.forEach((o) => {
    const n = numeroFatturaDaNota(o.note);
    if (n && o.azienda_id) ordinePer.set(`${o.azienda_id}|${n}`, o.id);
  });
  const { statistiche, importi } = unite;
  const fatture = unite.fatture.map((f) => ({ ...f, ordine_id: ordinePer.get(`${f.azienda_id}|${f.numero}`) ?? null }));
  const fattureNeiTotali = fatture.filter((f) => !f.ordine_id);
  const ordiniDaFatturaIds = new Set(ordiniDaFattura.map((o) => o.id));
  if (statistiche.length === 0 && fatture.length === 0) return { statistiche, fatture, importi, voci: [] };

  // Ordini delle stesse aziende nel periodo coperto, per non contare due volte.
  const date = [
    ...statistiche.flatMap((s) => [s.periodo_dal, s.periodo_al]),
    ...fatture.map((f) => f.data_documento),
    ...importi.flatMap((i) => [i.periodo_dal, i.periodo_al]),
  ].sort();
  const aziendaIds = [...new Set([...statistiche.map((s) => s.azienda_id), ...fatture.map((f) => f.azienda_id)])];
  const ordini = await leggiTutte<OrdineBase>((from, to) =>
    supabase
      .from("ordini")
      .select("id, cliente_id, azienda_id, data_ordine, totale, status")
      .in("azienda_id", aziendaIds)
      .gte("data_ordine", date[0])
      .lte("data_ordine", date[date.length - 1])
      .is("deleted_at", null)
      .order("id")
      .range(from, to),
  );
  return {
    statistiche,
    fatture,
    importi,
    voci: vociDaStatistiche(statistiche, ordini, { fatture: fattureNeiTotali, importi, ordiniNonRettificabili: ordiniDaFatturaIds }),
  };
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
