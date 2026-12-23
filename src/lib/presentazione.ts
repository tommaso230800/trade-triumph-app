/** Selezione della presentazione in visita: resta su questo dispositivo finché la scheda è aperta. */
const chiave = (clienteId: string, aziendaId: string) => `amg:presentazione:${clienteId}:${aziendaId}`;

export function leggiSelezione(clienteId: string, aziendaId: string): string[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(chiave(clienteId, aziendaId)) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function salvaSelezione(clienteId: string, aziendaId: string, ids: string[]) {
  try {
    if (ids.length) sessionStorage.setItem(chiave(clienteId, aziendaId), JSON.stringify(ids));
    else sessionStorage.removeItem(chiave(clienteId, aziendaId));
  } catch {
    /* archivio non disponibile: la selezione vale finché la vetrina resta aperta */
  }
}

/** Righe per il modulo ordine: solo prodotti ancora in catalogo, senza doppioni, a zero cartoni. */
export function righeDaSelezione(ids: string[], catalogo: { id: string }[]): { prodotto_id: string; quantita_cartoni: number }[] {
  const validi = new Set(catalogo.map((p) => p.id));
  return [...new Set(ids)].filter((id) => validi.has(id)).map((id) => ({ prodotto_id: id, quantita_cartoni: 0 }));
}
