/** La verifica documentale è indipendente dallo stato di spedizione. */
export function isAwaitingVerification(order: { status: string; verificato_conferma?: boolean | null }) {
  return order.status === "in_attesa" && !order.verificato_conferma;
}
