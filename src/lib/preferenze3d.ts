import { useSyncExternalStore } from "react";

/** Preferenza del dispositivo per i modelli 3D (Impostazioni → Modelli 3D). */
export type Preferenza3D = "auto" | "richiesta" | "off";
export const PREFERENZE_3D: { valore: Preferenza3D; etichetta: string; descrizione: string }[] = [
  { valore: "auto", etichetta: "Automatico", descrizione: "Il modello si apre insieme al pannello." },
  { valore: "richiesta", etichetta: "Solo su richiesta", descrizione: "Prima lo schema, il 3D con un tocco." },
  { valore: "off", etichetta: "Disattivato", descrizione: "Sempre lo schema, con gli stessi conteggi." },
];

const CHIAVE = "amg:preferenza-3d";
const ascoltatori = new Set<() => void>();

export function leggiPreferenza3D(): Preferenza3D {
  try {
    const v = localStorage.getItem(CHIAVE);
    return v === "richiesta" || v === "off" ? v : "auto";
  } catch {
    return "auto";
  }
}

export function salvaPreferenza3D(v: Preferenza3D) {
  try {
    localStorage.setItem(CHIAVE, v);
  } catch {
    /* archivio non disponibile: la scelta vale fino alla chiusura */
  }
  ascoltatori.forEach((f) => f());
}

export function usePreferenza3D(): Preferenza3D {
  return useSyncExternalStore(
    (f) => {
      ascoltatori.add(f);
      window.addEventListener("storage", f);
      return () => {
        ascoltatori.delete(f);
        window.removeEventListener("storage", f);
      };
    },
    leggiPreferenza3D,
    () => "auto" as Preferenza3D,
  );
}

export function webglDisponibile(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}
