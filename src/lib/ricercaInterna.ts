// Ricerca interna ("Cerca nel CRM"): preparazione del testo e ultimi elementi aperti.
// Funzioni pure (test in ricercaInterna.test.ts).

/** Modello ILIKE sicuro anche dentro i filtri .or() di PostgREST (virgole e parentesi lì separano le condizioni). */
export function modelloRicerca(testo: string): string {
  const pulito = testo.replace(/[,()"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return `%${pulito.replace(/[%_\\]/g, "\\$&")}%`;
}

/** Vero se il testo sembra un numero (telefono, partita IVA): allora si cerca anche lì. */
export function sembraNumero(testo: string): boolean {
  return (testo.match(/\d/g) ?? []).length >= 4;
}

export type Recente = { tipo: "cliente" | "azienda" | "ordine" | "prodotto" | "documento"; id: string; nome: string; percorso: string };
const CHIAVE = "ricerca_recenti";
export const MAX_RECENTI = 6;

/** Aggiunge in testa, senza doppioni, al massimo MAX_RECENTI. */
export function aggiungiRecente(lista: Recente[], nuovo: Recente): Recente[] {
  return [nuovo, ...lista.filter((r) => !(r.tipo === nuovo.tipo && r.id === nuovo.id))].slice(0, MAX_RECENTI);
}

export function leggiRecenti(storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage): Recente[] {
  try {
    const v = JSON.parse(storage?.getItem(CHIAVE) ?? "[]");
    return Array.isArray(v) ? v.filter((r) => r && typeof r.id === "string" && typeof r.percorso === "string" && typeof r.nome === "string").slice(0, MAX_RECENTI) : [];
  } catch {
    return [];
  }
}

export function salvaRecente(nuovo: Recente, storage: Pick<Storage, "getItem" | "setItem"> | undefined = globalThis.localStorage) {
  try {
    storage?.setItem(CHIAVE, JSON.stringify(aggiungiRecente(leggiRecenti(storage), nuovo)));
  } catch { /* memoria piena o modalità privata: la ricerca funziona lo stesso */ }
}
