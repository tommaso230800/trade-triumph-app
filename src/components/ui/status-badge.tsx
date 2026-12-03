import { cn } from "@/lib/utils";

export type StatusTone = "success" | "warning" | "danger" | "info" | "neutral";

const toneCls: Record<StatusTone, string> = {
  success: "bg-success/10 text-success",
  warning: "bg-warning/10 text-warning",
  danger: "bg-destructive/10 text-destructive",
  info: "bg-info/10 text-info",
  neutral: "bg-muted text-muted-foreground",
};

/** Stati ordine: colore + etichetta scritta (il colore da solo non basta a leggere lo stato). */
export const ORDER_STATUS: Record<string, { label: string; tone: StatusTone }> = {
  completato: { label: "Completato", tone: "success" },
  in_attesa: { label: "In attesa", tone: "warning" },
  spedito: { label: "Spedito", tone: "info" },
  annullato: { label: "Annullato", tone: "danger" },
  stand_by: { label: "Stand-by", tone: "warning" },
};

/**
 * Pillola di stato unica per tutta l'app: punto colorato + testo. Stessa forma
 * in elenchi, schede e finestre, così uno stato si riconosce ovunque allo stesso modo.
 */
export function StatusBadge({ tone, label, className }: { tone: StatusTone; label: string; className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold", toneCls[tone], className)}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

export function OrderStatusBadge({ status, className }: { status: string; className?: string }) {
  const s = ORDER_STATUS[status] ?? { label: status, tone: "neutral" as const };
  return <StatusBadge tone={s.tone} label={s.label} className={className} />;
}
