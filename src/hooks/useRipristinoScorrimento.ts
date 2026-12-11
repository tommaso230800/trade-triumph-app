import { useEffect, useRef } from "react";

/**
 * Ritornando a una lista (es. Ordini dopo aver aperto un cliente) la pagina
 * riparte dal punto in cui la si era lasciata, nella stessa sessione.
 * `pronto` va messo a true quando la lista è caricata: prima non c'è altezza
 * su cui scorrere.
 */
export function useRipristinoScorrimento(chiave: string, pronto: boolean) {
  const storageKey = `scorrimento:${chiave}`;
  const ripristinato = useRef(false);

  useEffect(() => {
    let frame = 0;
    const salva = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        if (!ripristinato.current) return; // non sovrascrivere prima del ripristino
        try { window.sessionStorage.setItem(storageKey, String(Math.round(window.scrollY))); } catch { /* storage non disponibile */ }
      });
    };
    window.addEventListener("scroll", salva, { passive: true });
    return () => { window.removeEventListener("scroll", salva); if (frame) window.cancelAnimationFrame(frame); };
  }, [storageKey]);

  useEffect(() => {
    if (!pronto || ripristinato.current) return;
    ripristinato.current = true;
    let y = 0;
    try { y = Number(window.sessionStorage.getItem(storageKey)) || 0; } catch { /* nessun valore */ }
    if (y > 0) window.requestAnimationFrame(() => window.scrollTo({ top: y, behavior: "auto" }));
  }, [pronto, storageKey]);
}

/** Azzera la posizione salvata (es. quando si azzerano i filtri). */
export function azzeraScorrimento(chiave: string) {
  try { window.sessionStorage.removeItem(`scorrimento:${chiave}`); } catch { /* niente da fare */ }
}
