/**
 * Salvataggio affidabile di un ordine nuovo.
 *
 * L'ID dell'ordine nasce nel modulo, prima di salvare, e resta lo stesso a ogni
 * nuovo tentativo. Così un doppio tocco o una risposta persa (rete che cade dopo
 * che il server ha già salvato) non creano un secondo ordine: il secondo
 * tentativo trova l'ordine già presente e lo completa.
 */
export function nuovoIdOrdine(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  // Riserva per WebView vecchie: UUID v4 da numeri casuali.
  const b = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(b); else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Vero se il database ha rifiutato l'inserimento perché la riga esiste già. */
export function eGiaSalvato(err: unknown): boolean {
  const e = err as { code?: string; status?: number; message?: string } | null;
  return !!e && (e.code === "23505" || e.status === 409 || /duplicate key/i.test(e.message ?? ""));
}

export type StatoSalvataggio = "pronto" | "salvataggio" | "salvato" | "errore";

/** Messaggio per chi è sul campo: cosa è successo e che i dati non sono persi. */
export function messaggioErroreSalvataggio(err: unknown): string {
  const msg = (err as { message?: string } | null)?.message ?? "";
  if (/Failed to fetch|NetworkError|network|timeout|Load failed/i.test(msg)) {
    return "Connessione assente o lenta: l'ordine non risulta salvato. I dati inseriti restano qui, riprova quando c'è campo.";
  }
  if (/JWT|session|401|token/i.test(msg)) return "Accesso scaduto: rientra e riprova. I dati inseriti restano qui.";
  return "Ordine non salvato. I dati inseriti restano qui: controlla e riprova.";
}

/** Quando la testata esiste già, un errore di lettura non equivale a zero righe. */
export class RigheDaVerificare extends Error {
  constructor() {
    super("Ordine da verificare. Non è stato possibile confermare tutte le righe. Controlla l’ordine prima di riprovare.");
  }
}

export function righeGiaPresenti(esito: { count: number | null; error: unknown }, attese: number) {
  if (esito.error || esito.count == null || attese <= 0) throw new RigheDaVerificare();
  if (esito.count === 0) return false;
  if (esito.count !== attese) throw new RigheDaVerificare();
  return true;
}

/** Controlla la risposta della INSERT già esistente, senza una seconda query. */
export function verificaRigheCreate(
  ordineId: string, attese: number,
  righe: readonly { id: string; ordine_id: string }[] | null,
) {
  if (!ordineId || !righe || attese <= 0 || righe.length !== attese ||
      righe.some(r => !r.id || r.ordine_id !== ordineId) ||
      new Set(righe.map(r => r.id)).size !== attese) throw new RigheDaVerificare();
}
