import { useEffect, useMemo, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { AlertCircle, type LucideIcon } from "lucide-react";
import { format, isToday, isYesterday } from "date-fns";
import { it } from "date-fns/locale";
import type { Ordine } from "@/hooks/useOrdini";
import { OrdineCard } from "./OrdineCard";
import { OrdiniTable } from "./OrdiniTable";
import { formatCurrency, type OrdiniTableRow } from "./ordiniShared";
import { parseLocalDate } from "@/lib/periodRange";
import { useFontiEmail, type FonteEmail } from "@/hooks/useAgenteEmail";

const getOrderDate = (ordine: Ordine) => parseLocalDate(ordine.data_ordine) ?? new Date(ordine.created_at);
const dayKey = (date: Date) => format(date, "yyyy-MM-dd");
const PAGINA = 60;

// "Oggi 7 agosto" / "Ieri 6 agosto" / "mar 4 agosto" per i giorni più vecchi.
const groupLabel = (date: Date) => {
  const giorno = format(date, "d MMMM", { locale: it });
  if (isToday(date)) return `Oggi ${giorno}`;
  if (isYesterday(date)) return `Ieri ${giorno}`;
  return `${format(date, "EEE", { locale: it })} ${giorno}`;
};

interface OrdiniListEmptyState {
  icon: LucideIcon;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface OrdiniListProps {
  rows: OrdiniTableRow[];
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  emptyState?: OrdiniListEmptyState;
  /** Modalità selezione multipla: ogni card mostra una casella, il tocco seleziona. */
  selectionMode?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  /** Seleziona/deseleziona in blocco tutti gli ordini di un giorno. */
  onToggleDay?: (ids: string[], select: boolean) => void;
}

// Un'unica lista di card ad ogni larghezza (niente tabella desktop separata):
// da 375px a 1440px è lo stesso design, solo le card si ridispongono in più
// colonne quando c'è spazio.
export function OrdiniList({
  rows,
  isLoading,
  isError,
  onRetry,
  emptyState,
  selectionMode,
  selectedIds,
  onToggleSelect,
  onToggleDay,
}: OrdiniListProps) {
  // A blocchi: con un anno intero la pagina disegnava centinaia di ordini
  // (oltre 40.000 px su iPhone). Si mostrano i più recenti, il resto a richiesta.
  const [limite, setLimite] = useState(PAGINA);
  useEffect(() => setLimite(PAGINA), [rows]);
  const visibili = rows.length > limite ? rows.slice(0, limite) : rows;
  const restanti = rows.length - visibili.length;

  // Righe già ordinate per data_ordine DESC dalla query: giorni uguali sono
  // sempre contigui, quindi un raggruppamento in un solo passaggio basta.
  const groups = useMemo(() => {
    const map = new Map<string, { date: Date; rows: OrdiniTableRow[] }>();
    for (const row of visibili) {
      const date = getOrderDate(row.ordine);
      const key = dayKey(date);
      if (!map.has(key)) map.set(key, { date, rows: [] });
      map.get(key)!.rows.push(row);
    }
    return Array.from(map.values());
  }, [visibili]);

  // Ordini nati da una mail dell'agente: la tabella esiste solo dopo la migrazione 0040.
  const fonti = useFontiEmail("ordine_id", visibili.map((r) => r.ordine.id));
  const origini = useMemo(() => {
    const m = new Map<string, FonteEmail>();
    for (const f of fonti.data ?? []) if (f.ordine_id && (f.tipo === "ordine" || !m.has(f.ordine_id))) m.set(f.ordine_id, f);
    return m;
  }, [fonti.data]);

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-3 xl:grid-cols-1" aria-busy="true" aria-label="Caricamento ordini">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20 w-full rounded-xl bg-muted xl:h-14" />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-scatto-line bg-scatto-surface py-12 text-center">
        <AlertCircle className="h-8 w-8 text-scatto-danger" />
        <div>
          <p className="text-sm font-bold text-scatto-ink">Non è stato possibile caricare gli ordini</p>
          <p className="mt-1 text-xs text-scatto-muted">Controlla la connessione e riprova.</p>
        </div>
        {onRetry && (
          <Button
            variant="outline"
            size="sm"
            className="border-scatto-accent font-bold text-scatto-accent hover:bg-scatto-accent/10"
            onClick={onRetry}
          >
            Riprova
          </Button>
        )}
      </div>
    );
  }

  if (rows.length === 0 && emptyState) {
    const Icon = emptyState.icon;
    return (
      <div className="flex flex-col items-center gap-2 rounded-xl border border-scatto-line bg-scatto-surface py-12 text-center">
        <Icon className="h-8 w-8 text-scatto-muted" />
        <p className="text-sm font-bold text-scatto-ink">{emptyState.title}</p>
        {emptyState.description && <p className="text-xs text-scatto-muted">{emptyState.description}</p>}
        {emptyState.actionLabel && emptyState.onAction && (
          <Button
            size="sm"
            className="mt-2 bg-scatto-accent font-bold text-white hover:bg-scatto-accent/90"
            onClick={emptyState.onAction}
          >
            {emptyState.actionLabel}
          </Button>
        )}
      </div>
    );
  }

  return (
    <>
      {/* Computer: una sola tabella, giorni come righe di gruppo */}
      <div className="hidden xl:block">
        <OrdiniTable
          rows={visibili}
          groups={groups.map((g) => ({ key: dayKey(g.date), label: groupLabel(g.date), rows: g.rows }))}
          onToggleDay={onToggleDay}
          selectionMode={selectionMode}
          selectedIds={selectedIds}
          onToggleSelect={onToggleSelect}
          origini={origini}
        />
      </div>
      <div className="space-y-4 xl:hidden">
      {groups.map((group) => {
        const groupIds = group.rows.map((r) => r.ordine.id);
        const allSelected = selectionMode && groupIds.every((id) => selectedIds?.has(id));
        const someSelected = selectionMode && !allSelected && groupIds.some((id) => selectedIds?.has(id));
        return (
          <div key={dayKey(group.date)} className="space-y-2">
            <div className="flex min-h-6 items-center gap-2 px-1">
              {selectionMode && (
                <Checkbox
                  checked={allSelected ? true : someSelected ? "indeterminate" : false}
                  onCheckedChange={() => onToggleDay?.(groupIds, !allSelected)}
                  aria-label={`Seleziona tutti gli ordini di ${groupLabel(group.date)}`}
                  className="h-4 w-4 flex-shrink-0 border-scatto-line data-[state=checked]:border-scatto-accent data-[state=checked]:bg-scatto-accent"
                />
              )}
              <h3 className="min-w-0 flex-1 truncate text-xs font-semibold text-scatto-ink">
                {groupLabel(group.date)}
              </h3>
              <span className="flex-shrink-0 text-xs tabular-nums text-scatto-muted">
                {group.rows.length} {group.rows.length === 1 ? "ordine" : "ordini"}
                {/* Totale del giorno: solo ordini che contano (no annullati/stand-by, mostrati attenuati). */}
                {group.rows.some((r) => !r.muted) && (
                  <> · <span className="font-semibold text-scatto-ink">{formatCurrency(group.rows.filter((r) => !r.muted).reduce((t, r) => t + Number(r.ordine.totale || 0), 0))}</span></>
                )}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-3">
              {group.rows.map(({ ordine, esitoEmail, muted, actions, primaryAction, giorniInStandBy }) => (
                <OrdineCard
                  key={ordine.id}
                  ordine={ordine}
                  esitoEmail={esitoEmail}
                  muted={muted}
                  actions={actions}
                  primaryAction={primaryAction}
                  giorniInStandBy={giorniInStandBy}
                  selectionMode={selectionMode}
                  selected={selectedIds?.has(ordine.id)}
                  onToggleSelect={() => onToggleSelect?.(ordine.id)}
                  origine={origini.get(ordine.id)}
                />
              ))}
            </div>
          </div>
        );
      })}
      </div>
      {restanti > 0 && (
        <Button
          variant="outline"
          className="mt-4 h-11 w-full rounded-lg border-scatto-line bg-scatto-surface text-scatto-ink hover:bg-scatto-bg"
          onClick={() => setLimite((l) => l + PAGINA)}
        >
          Mostra altri {Math.min(PAGINA, restanti)} · ne restano <span className="tabular-nums">{restanti}</span>
        </Button>
      )}
    </>
  );
}
