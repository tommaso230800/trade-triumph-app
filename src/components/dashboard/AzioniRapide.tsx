import { Link } from "react-router-dom";
import { BellPlus, ClipboardList, Plus, UserPlus } from "lucide-react";
import { cn } from "@/lib/utils";

const AZIONI = [
  { to: "/ordini?nuovo=1", etichetta: "Nuovo ordine", icona: Plus, primaria: true },
  { to: "/clienti?nuovo=1", etichetta: "Nuovo cliente", icona: UserPlus },
  { to: "/promemoria?nuovo=1", etichetta: "Promemoria", icona: BellPlus },
  { to: "/prepara-visita", etichetta: "Prepara visita", icona: ClipboardList },
] as const;

/** Azioni frequenti a un tocco dalla Dashboard (Nuovo ordine in rosso nel design AMG). */
export function AzioniRapide({ className }: { className?: string }) {
  return (
    <nav aria-label="Azioni rapide" className={cn("grid grid-cols-2 gap-2 sm:grid-cols-4", className)}>
      {AZIONI.map((a) => (
        <Link
          key={a.to}
          to={a.to}
          className={cn(
            "flex min-h-12 items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors duration-150 arioso:rounded-full",
            "primaria" in a && a.primaria
              ? "amg-order bg-primary text-primary-foreground hover:bg-primary/90"
              : "border border-scatto-line bg-scatto-surface text-scatto-ink shadow-card hover:bg-muted/50",
          )}
        >
          <a.icona className="h-4 w-4 shrink-0" aria-hidden />
          <span className="truncate">{a.etichetta}</span>
        </Link>
      ))}
    </nav>
  );
}
