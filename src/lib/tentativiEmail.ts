// Solo identificativi opachi sul dispositivo, separati per profilo. Se la rete
// cade prima che lo storico sia disponibile, la riapertura richiede un controllo.
type Sospesi = Record<string, string>;
const memoria = new Map<string, Sospesi>();
const chiave = (utente: string) => "amg:invii-sospesi:" + utente;

export function tentativiSospesi(utente?: string): Sospesi {
  if (!utente) return {};
  try {
    const valori = JSON.parse(localStorage.getItem(chiave(utente)) || "{}");
    if (valori && typeof valori === "object" && !Array.isArray(valori)) return valori;
  } catch { /* Archiviazione non disponibile. */ }
  return memoria.get(utente) ?? {};
}

export function memorizzaTentativo(utente: string | undefined, ordine: string, id: string, risolto = false) {
  if (!utente) return;
  const valori = tentativiSospesi(utente);
  if (!risolto) valori[ordine] = id;
  else if (valori[ordine] === id) delete valori[ordine];
  else return;
  memoria.set(utente, valori);
  try {
    if (Object.keys(valori).length) localStorage.setItem(chiave(utente), JSON.stringify(valori));
    else localStorage.removeItem(chiave(utente));
  } catch { /* La memoria corrente resta disponibile. */ }
}
