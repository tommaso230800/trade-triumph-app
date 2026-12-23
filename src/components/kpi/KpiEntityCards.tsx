import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { SectionCard } from "@/components/dashboard/SectionCard";
import { formatCurrency } from "./kpiShared";

export interface KpiEntityCardItem {
  id: string;
  nome: string;
  fatturato: number;
  facts: string[];
  pct: number;
  /** Dove porta la card: il dettaglio dei dati che compongono il numero. */
  to?: string;
  /** Cosa si apre, per chi usa un lettore di schermo (es. "Apri i clienti del prodotto"). */
  azione?: string;
}

interface KpiEntityCardsProps {
  items: KpiEntityCardItem[];
  emptyLabel: string;
}

// Stessa struttura a card per Aziende/Marchi/Prodotti, ad ogni larghezza:
// niente più tabella HTML con overflow-x-auto, che su iPhone richiedeva
// scroll orizzontale. Il "fatto" è il dato protagonista, il resto sono
// etichette compatte che vanno a capo se non c'entrano, mai tagliate.
export function KpiEntityCards({ items, emptyLabel }: KpiEntityCardsProps) {
  if (items.length === 0) {
    return <SectionCard className="p-8 text-center text-scatto-muted">{emptyLabel}</SectionCard>;
  }

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      {items.map((item) => {
        const corpo = (
          <>
            <div className="flex items-baseline justify-between gap-3">
              <p className="min-w-0 break-words text-sm font-semibold text-scatto-ink">{item.nome}</p>
              <p className="flex flex-shrink-0 items-center gap-1 font-display text-base font-bold tabular-nums tracking-tight text-scatto-ink">
                {formatCurrency(item.fatturato)}
                {item.to && <ChevronRight className="h-4 w-4 text-scatto-muted" aria-hidden />}
              </p>
            </div>
            {item.facts.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-scatto-muted">
                {item.facts.map((fact, i) => (
                  <span key={i}>{fact}</span>
                ))}
              </div>
            )}
            <Progress value={item.pct} className="mt-3 h-1.5" />
          </>
        );
        return (
          <SectionCard key={item.id} className={item.to ? "p-0" : "p-4"}>
            {item.to ? (
              <Link to={item.to} aria-label={`${item.azione ?? "Apri"}: ${item.nome}`} className="block rounded-[inherit] p-4 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {corpo}
              </Link>
            ) : corpo}
          </SectionCard>
        );
      })}
    </div>
  );
}
