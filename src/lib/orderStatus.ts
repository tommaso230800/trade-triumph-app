export type StatusTone = "success" | "warning" | "danger" | "info" | "neutral";

/** Stati ordine: colore + etichetta scritta (il colore da solo non basta a leggere lo stato). */
export const ORDER_STATUS: Record<string, { label: string; tone: StatusTone }> = {
  completato: { label: "Completato", tone: "success" },
  in_attesa: { label: "In attesa", tone: "warning" },
  spedito: { label: "Spedito", tone: "info" },
  annullato: { label: "Annullato", tone: "danger" },
  stand_by: { label: "Stand-by", tone: "warning" },
};

