/**
 * Codice prodotto normalizzato: minuscole, solo lettere e numeri, senza zeri
 * iniziali ("054221", "54221" e "054-221" sono lo stesso codice).
 * Stessa regola della funzione SQL `norm_codice_prodotto` usata dall'indice
 * unico `prodotti_codice_unico` (migrazione 0036): un codice può esistere una
 * sola volta tra i prodotti attivi della stessa azienda.
 */
export const normCodiceProdotto = (s?: string | null) =>
  (s || "").toString().toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^0+/, "");

type ErroreDb = { code?: string; message?: string } | null | undefined;

/** Vero se il database ha rifiutato il prodotto perché il codice esiste già. */
export function isCodiceDuplicato(error: unknown): boolean {
  const e = error as ErroreDb;
  return !!e && e.code === "23505" && /prodotti_codice_unico/.test(e.message ?? "");
}

/** Messaggio chiaro per l'agente al posto dell'errore tecnico del database. */
export function messaggioCodiceDuplicato(codice?: string | null): string {
  return codice
    ? `Il codice ${codice} esiste già tra i prodotti di questa azienda. Usa il prodotto esistente oppure cambia codice.`
    : "Questo codice esiste già tra i prodotti di questa azienda. Usa il prodotto esistente oppure cambia codice.";
}

/** Testo da mostrare per un errore su un prodotto: chiaro se è un codice doppio. */
export function messaggioErroreProdotto(error: unknown, codice?: string | null): string {
  if (isCodiceDuplicato(error)) return messaggioCodiceDuplicato(codice);
  const msg = (error as ErroreDb)?.message;
  return msg ? `Errore: ${msg}` : "Errore nel salvataggio del prodotto";
}
