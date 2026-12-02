/**
 * Bozze sul dispositivo per le statistiche: quello che hai scritto o rivisto
 * resta salvato finché il salvataggio nel database non riesce (es. rete
 * assente o funzione non ancora attiva). Si cancella solo dopo un
 * salvataggio riuscito o se scegli "Scarta".
 */
type Tipo = "manuale" | "import";
const chiave = (tipo: Tipo, aziendaId: string) => `amg-bozza-statistiche-${tipo}-${aziendaId}`;
const SCADENZA_MS = 30 * 24 * 3600 * 1000;

export function leggiBozza<T>(tipo: Tipo, aziendaId: string): (T & { salvataIl: string }) | null {
  try {
    const raw = localStorage.getItem(chiave(tipo, aziendaId));
    if (!raw) return null;
    const b = JSON.parse(raw) as T & { salvataIl: string };
    if (!b.salvataIl || Date.now() - new Date(b.salvataIl).getTime() > SCADENZA_MS) {
      localStorage.removeItem(chiave(tipo, aziendaId));
      return null;
    }
    return b;
  } catch {
    return null;
  }
}

export function salvaBozza<T extends object>(tipo: Tipo, aziendaId: string, dati: T) {
  try {
    localStorage.setItem(chiave(tipo, aziendaId), JSON.stringify({ ...dati, salvataIl: new Date().toISOString() }));
  } catch {
    /* spazio pieno: la finestra resta comunque aperta con i dati */
  }
}

export function cancellaBozza(tipo: Tipo, aziendaId: string) {
  try {
    localStorage.removeItem(chiave(tipo, aziendaId));
  } catch {
    /* niente da fare */
  }
}
