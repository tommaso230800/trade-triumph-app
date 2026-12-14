// Registro errori dell'app (tabella error_log, visibile in Diagnostica › Ultimi errori).
import { supabase } from "@/integrations/supabase/client";

export async function logClientError(source: string, message: string, details?: unknown) {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase as any).from("error_log").insert({
      user_id: user?.id ?? null,
      source, message,
      details: details ?? null,
      route: typeof window !== "undefined" ? window.location.pathname : null,
      user_agent: typeof navigator !== "undefined" ? navigator.userAgent : null,
    });
  } catch { /* il registro non deve mai bloccare l'app */ }
}

/** Testo leggibile di un errore qualsiasi (Error, errore Supabase, stringa). */
export function messaggioErrore(e: unknown): string {
  if (typeof e === "string") return e.slice(0, 500);
  const o = e as { message?: unknown; details?: unknown; code?: unknown } | null;
  const base = typeof o?.message === "string" && o.message ? o.message : String(e ?? "Errore sconosciuto");
  const extra = typeof o?.details === "string" && o.details ? ` · ${o.details}` : "";
  return (base + extra).slice(0, 500);
}

/** Errori che non dicono nulla di utile: rete assente (si vede già il banner offline) o richiesta annullata. */
export function daIgnorare(e: unknown, online: boolean): boolean {
  if (!online) return true;
  const nome = (e as { name?: unknown } | null)?.name;
  return nome === "AbortError" || nome === "CancelledError";
}

/** Nome dell'operazione dalla chiave di React Query (es. ["ordini", …] → "ordini"). */
export function nomeOperazione(chiave: readonly unknown[] | undefined): string | null {
  const primo = chiave?.[0];
  return typeof primo === "string" ? primo.slice(0, 80) : null;
}

// Ogni messaggio una sola volta e al massimo 20 per sessione (es. rete instabile).
const giaRegistrati = new Set<string>();
export function registraErrore(fonte: string, messaggio: string, dettagli?: unknown) {
  const k = `${fonte}:${messaggio}`;
  if (giaRegistrati.has(k) || giaRegistrati.size >= 20) return;
  giaRegistrati.add(k);
  void logClientError(fonte, messaggio, dettagli);
}

/** Per React Query: caricamenti e salvataggi falliti finiscono nel registro. */
export function registraErroreDati(fonte: "caricamento" | "salvataggio", e: unknown, chiave?: readonly unknown[]) {
  const online = typeof navigator === "undefined" ? true : navigator.onLine;
  if (daIgnorare(e, online)) return;
  registraErrore(fonte, messaggioErrore(e), { operazione: nomeOperazione(chiave) });
}

/** Errori uguali raggruppati per Diagnostica: quante volte e l'ultima. Elenco già ordinato dal più recente. */
export function raggruppaErrori<T extends { source?: string | null; message: string; created_at: string }>(righe: T[]): Array<T & { volte: number }> {
  const out = new Map<string, T & { volte: number }>();
  for (const r of righe) {
    const k = `${r.source ?? ""}|${r.message}`;
    const g = out.get(k);
    if (g) g.volte += 1;
    else out.set(k, { ...r, volte: 1 });
  }
  return [...out.values()];
}
