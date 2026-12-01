/**
 * Schermata di caricamento con il logo dell'agenzia (definita in index.html,
 * così compare subito, prima che l'app sia scaricata). L'app la chiude
 * quando la prima pagina è pronta: il logo completa il riempimento e la
 * schermata sfuma. Se nessuno la chiude, si chiude da sola dopo 10 secondi.
 */
declare global {
  interface Window {
    __splashDone?: () => void;
  }
}

export function chiudiSplash() {
  window.__splashDone?.();
}
