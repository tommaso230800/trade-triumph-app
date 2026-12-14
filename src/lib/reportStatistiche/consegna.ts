/**
 * Consegna di un file generato nel browser (PDF o ZIP).
 *
 * Su iPhone un download che parte da solo qualche secondo dopo il tocco può
 * essere bloccato da Safari, e nell'app aggiunta alla schermata Home i link
 * di download spesso non fanno nulla. Per questo sui dispositivi touch il
 * file si consegna con il foglio di condivisione (Salva su File, Mail,
 * WhatsApp, AirDrop), sempre da un tocco dell'utente.
 */

export type EsitoConsegna = "condiviso" | "annullato" | "scaricato";

/** Schermo touch (iPhone, iPad, Android): si consegna con un tocco esplicito. */
export function dispositivoTouch(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
}

function comeFile(file: Blob, nome: string): File {
  return file instanceof File && file.name === nome ? file : new File([file], nome, { type: file.type || "application/octet-stream" });
}

/** Il browser sa condividere questo file (Web Share con allegati). */
export function puoCondividere(file: Blob, nome: string): boolean {
  if (typeof navigator === "undefined" || typeof navigator.canShare !== "function") return false;
  try {
    return navigator.canShare({ files: [comeFile(file, nome)] });
  } catch {
    return false;
  }
}

/** Download classico. L'indirizzo resta valido un minuto, così la conferma di Safari ha il tempo di arrivare. */
export function scaricaFile(file: Blob, nome: string) {
  const href = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = href;
  a.download = nome;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}

/**
 * Da chiamare dentro il gestore di un tocco/click. Usa il foglio di
 * condivisione quando c'è, altrimenti scarica il file.
 */
export async function consegnaFile(file: Blob, nome: string): Promise<EsitoConsegna> {
  if (puoCondividere(file, nome)) {
    try {
      await navigator.share({ files: [comeFile(file, nome)], title: nome });
      return "condiviso";
    } catch (e) {
      if ((e as { name?: string })?.name === "AbortError") return "annullato";
      // Condivisione rifiutata (es. permesso scaduto): si prova il download.
    }
  }
  scaricaFile(file, nome);
  return "scaricato";
}
