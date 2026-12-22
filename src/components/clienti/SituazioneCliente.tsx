import { StatusBadge } from "@/components/ui/status-badge";
import { formatNumber } from "@/lib/format";
import { quandoFa } from "@/lib/situazioneClienti";
import type { SituazioneCliente } from "@/hooks/useSituazioneClienti";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/components/ordini/ordiniShared";

/** "+8,2%" verde se in crescita, rosso se in calo. Senza fatturato l'anno scorso non mostra nulla. */
export function VariazioneAnnua({ valore, className }: { valore: number | null; className?: string }) {
  if (valore === null) return null;
  return (
    <span className={cn("text-xs font-semibold tabular-nums", valore >= 0 ? "text-success" : "text-destructive", className)}>
      {valore >= 0 ? "+" : "−"}{formatNumber(Math.abs(valore), 1)}%
    </span>
  );
}

export function RitardoRiordino({ ritardo }: { ritardo: SituazioneCliente["ritardo"] }) {
  if (!ritardo) return null;
  return (
    <span title={ritardo.aziende.length ? `In ritardo con ${ritardo.aziende.join(", ")}` : undefined}>
      <StatusBadge tone="danger" label={`Riordino +${ritardo.giorni} gg`} />
    </span>
  );
}

export function UltimoOrdine({ data, className }: { data: string | null; className?: string }) {
  const testo = quandoFa(data);
  return <span className={cn("tabular-nums", className)}>{testo ? `Ultimo ordine ${testo}` : "Nessun ordine"}</span>;
}

/** Fatture scadute del cliente: rosso con icona, importo in chiaro. Nessuna scaduta = niente. */
export function ScadutoCliente({ scaduto }: { scaduto?: { numero: number; importo: number } | null }) {
  if (!scaduto || scaduto.numero === 0) return null;
  return (
    <span title={`${scaduto.numero} ${scaduto.numero === 1 ? "fattura scaduta" : "fatture scadute"}`}>
      <StatusBadge tone="danger" label={`Scaduto ${formatCurrency(scaduto.importo)}`} />
    </span>
  );
}
