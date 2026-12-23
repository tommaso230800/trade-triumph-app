import { useSyncExternalStore } from "react";

/**
 * Meno movimento: vale se lo chiede il dispositivo (iPhone: Impostazioni → Accessibilità → Movimento)
 * oppure se è acceso "Riduci animazioni" in Impostazioni, su questo dispositivo.
 */
const CHIAVE = "amg:riduci-animazioni";
const CLASSE = "riduci-animazioni";
const ascoltatori = new Set<() => void>();

export function leggiRiduciAnimazioni(): boolean {
  try {
    return localStorage.getItem(CHIAVE) === "1";
  } catch {
    return false;
  }
}

/** Applica la scelta alla pagina: la regola in index.css ferma animazioni e transizioni. */
export function applicaRiduciAnimazioni() {
  if (typeof document !== "undefined") document.documentElement.classList.toggle(CLASSE, leggiRiduciAnimazioni());
}

export function salvaRiduciAnimazioni(attivo: boolean) {
  try {
    if (attivo) localStorage.setItem(CHIAVE, "1");
    else localStorage.removeItem(CHIAVE);
  } catch {
    /* archivio non disponibile */
  }
  applicaRiduciAnimazioni();
  ascoltatori.forEach((f) => f());
}

export function useRiduciAnimazioni(): boolean {
  return useSyncExternalStore(
    (f) => {
      ascoltatori.add(f);
      return () => { ascoltatori.delete(f); };
    },
    leggiRiduciAnimazioni,
    () => false,
  );
}

/** true se il dispositivo o l'impostazione dell'app chiedono meno movimento. */
export function movimentoRidotto(): boolean {
  if (typeof window === "undefined") return false;
  return leggiRiduciAnimazioni() || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}
