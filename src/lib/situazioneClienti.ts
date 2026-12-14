// Situazione commerciale di ogni cliente per l'elenco Clienti: stesse regole della scheda cliente.
// Funzioni pure (test in situazioneClienti.test.ts).
import { orderDate } from "@/lib/metricsEngine";

type OrdineData = { cliente_id: string | null; data_ordine?: string | null; data_conferma?: string | null; created_at?: string | null };

/** Data (YYYY-MM-DD) dell'ultimo ordine valido di ogni cliente. */
export function ultimoOrdinePerCliente(ordini: OrdineData[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const o of ordini) {
    if (!o.cliente_id) continue;
    const d = orderDate(o as never)?.slice(0, 10);
    if (!d) continue;
    const prima = out.get(o.cliente_id);
    if (!prima || d > prima) out.set(o.cliente_id, d);
  }
  return out;
}

/** Variazione % sullo stesso periodo dell'anno scorso. null se l'anno scorso non c'è un fatturato: nessun confronto inventato. */
export function variazioneAnnua(corrente: number, precedente: number): number | null {
  if (!(precedente > 0)) return null;
  return ((corrente - precedente) / precedente) * 100;
}

export type RitardoCliente = { giorni: number; aziende: string[] };

/** Ritardo sul riordino per cliente: giorni del fornitore più in ritardo e fornitori coinvolti (solo ritardi > 0). */
export function ritardoPerCliente(coppie: { cliente_id: string; giorni_ritardo: number; azienda_nome?: string | null }[]): Map<string, RitardoCliente> {
  const out = new Map<string, RitardoCliente>();
  for (const c of coppie) {
    if (!(c.giorni_ritardo > 0)) continue;
    const r = out.get(c.cliente_id) ?? { giorni: 0, aziende: [] };
    r.giorni = Math.max(r.giorni, Math.round(c.giorni_ritardo));
    if (c.azienda_nome) r.aziende.push(c.azienda_nome);
    out.set(c.cliente_id, r);
  }
  return out;
}

/** "oggi", "ieri", "12 gg fa", poi la data breve: si legge al volo davanti al cliente. */
export function quandoFa(data: string | null | undefined, oggi = new Date()): string | null {
  if (!data) return null;
  const [y, m, d] = data.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  const giorno = Date.UTC(y, m - 1, d);
  const adesso = Date.UTC(oggi.getFullYear(), oggi.getMonth(), oggi.getDate());
  const giorni = Math.round((adesso - giorno) / 86_400_000);
  if (giorni < 0) return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
  if (giorni === 0) return "oggi";
  if (giorni === 1) return "ieri";
  if (giorni < 60) return `${giorni} gg fa`;
  return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${String(y).slice(2)}`;
}
