/** true se l'utente ha chiesto meno movimento (iPhone: Impostazioni → Accessibilità → Movimento). */
export function movimentoRidotto(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}
