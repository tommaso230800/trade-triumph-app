import { StatoEmailOrdine } from "./StatoEmailOrdine";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Loader2, MoreHorizontal } from "lucide-react";
import { OrderStatusBadge, StatusBadge } from "@/components/ui/status-badge";
import { format } from "date-fns";
import { it } from "date-fns/locale";
import { parseLocalDate } from "@/lib/periodRange";
import { formatCurrency, getIniziali, type OrdiniTableRow } from "./ordiniShared";
import type { Ordine } from "@/hooks/useOrdini";
import type { FonteEmail } from "@/hooks/useAgenteEmail";

/** Stato in tabella: stessa pillola usata in card, dashboard e scheda cliente. */
export function OrderStatusPill({ ordine }: { ordine: Ordine }) {
  const stato = ordine.verificato_conferma ? <StatusBadge tone="success" label="Verificato" /> : <OrderStatusBadge status={ordine.status} />;
  const stralcio = Number(ordine.righe_stralcio) || 0;
  if (stralcio <= 0 || ordine.status === "annullato") return stato;
  return (
    <span className="flex flex-wrap items-center gap-1">
      <StatusBadge tone="warning" label={`Stralcio · ${stralcio}`} />
      {stato}
    </span>
  );
}

export interface OrdiniTableGroup {
  key: string;
  label: string;
  rows: OrdiniTableRow[];
}

interface OrdiniTableProps {
  rows: OrdiniTableRow[];
  /** Righe divise per giorno in un'unica tabella (intestazione di colonna una sola volta). */
  groups?: OrdiniTableGroup[];
  onToggleDay?: (ids: string[], select: boolean) => void;
  selectionMode?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  /** Ordini nati da una mail dell'agente email. */
  origini?: Map<string, FonteEmail>;
}

/** Tabella desktop (≥ lg): colonne proporzionate, importi a destra, azioni ordinate. */
export function OrdiniTable({ rows, groups, onToggleDay, selectionMode, selectedIds, onToggleSelect, origini }: OrdiniTableProps) {
  const sections: (OrdiniTableGroup & { showHeader: boolean })[] = groups
    ? groups.map((g) => ({ ...g, showHeader: true }))
    : [{ key: "tutte", label: "", rows, showHeader: false }];
  // Con i gruppi per giorno la colonna Data ripeterebbe l'intestazione del gruppo.
  const showDate = !groups;
  const colCount = (selectionMode ? 8 : 7) - (showDate ? 0 : 1);
  return (
    <div className="overflow-hidden rounded-xl border border-scatto-line bg-scatto-surface">
      <table className="w-full table-fixed text-sm">
        <thead>
          <tr className="border-b border-scatto-line text-left text-xs font-semibold text-scatto-muted">
            {selectionMode && <th className="w-[5%] px-4 py-3" />}
            {showDate && <th className="w-[11%] px-4 py-3">Data</th>}
            <th className={`${showDate ? "w-[23%]" : "w-[34%]"} px-4 py-3`}>Cliente</th>
            <th className="w-[17%] px-4 py-3">Fornitore</th>
            <th className="w-[15%] px-4 py-3">Riferimento</th>
            <th className="w-[14%] px-4 py-3 text-right">Totale</th>
            <th className="w-[11%] px-4 py-3">Stato</th>
            <th className="w-[9%] px-2 py-3 text-right"><span className="sr-only">Azioni</span></th>
          </tr>
        </thead>
        {sections.map((section) => {
          const ids = section.rows.map((r) => r.ordine.id);
          const allSel = !!selectionMode && ids.every((id) => selectedIds?.has(id));
          const someSel = !!selectionMode && !allSel && ids.some((id) => selectedIds?.has(id));
          return (
        <tbody key={section.key}>
          {section.showHeader && (
            <tr className="bg-scatto-bg/60">
              <td colSpan={colCount} className="px-4 py-2">
                <div className="flex items-center gap-3 text-xs">
                  {selectionMode && (
                    <Checkbox
                      checked={allSel ? true : someSel ? "indeterminate" : false}
                      onCheckedChange={() => onToggleDay?.(ids, !allSel)}
                      aria-label={`Seleziona tutti gli ordini di ${section.label}`}
                      className="h-4 w-4 border-scatto-line data-[state=checked]:border-scatto-accent data-[state=checked]:bg-scatto-accent"
                    />
                  )}
                  <span className="font-semibold text-scatto-ink">{section.label}</span>
                  <span className="text-scatto-muted">
                    {section.rows.length} {section.rows.length === 1 ? "ordine" : "ordini"}
                  </span>
                </div>
              </td>
            </tr>
          )}
          {section.rows.map(({ ordine, esitoEmail, muted, actions, primaryAction }) => {
            const data = parseLocalDate(ordine.data_ordine) ?? new Date(ordine.created_at);
            const selected = selectedIds?.has(ordine.id);
            return (
              <tr
                key={ordine.id}
                className={`border-b border-scatto-line/60 last:border-0 transition-colors duration-150 ${
                  !muted && (Number(ordine.righe_stralcio) || 0) > 0
                    ? "border-l-4 border-l-scatto-warning bg-scatto-warning/10 hover:bg-scatto-warning/15"
                    : "hover:bg-scatto-bg/60"
                } ${selected ? "bg-scatto-accent/5" : ""} ${muted ? "opacity-60" : ""}`}
              >
                {selectionMode && (
                  <td className="px-4 py-3">
                    <Checkbox
                      checked={!!selected}
                      onCheckedChange={() => onToggleSelect?.(ordine.id)}
                      aria-label={`Seleziona ${ordine.codice}`}
                      className="h-5 w-5 border-scatto-line data-[state=checked]:border-scatto-accent data-[state=checked]:bg-scatto-accent"
                    />
                  </td>
                )}
                {showDate && <td className="whitespace-nowrap px-4 py-3 tabular-nums text-scatto-ink">{format(data, "dd MMM", { locale: it })}</td>}
                <td className="px-4 py-3">
                  <p className={`truncate font-semibold text-scatto-ink ${muted ? "line-through" : ""}`} title={ordine.clienti?.nome || ""}>
                    {ordine.clienti?.nome || "—"}
                  </p>
                  {ordine.clienti?.azienda && ordine.clienti.azienda !== ordine.clienti.nome && <p className="truncate text-xs text-scatto-muted">{ordine.clienti.azienda}</p>}
                  <StatoEmailOrdine esito={esitoEmail} />
                  {origini?.has(ordine.id) && <p className="truncate text-xs text-scatto-muted">Da email</p>}
                </td>
                <td className="px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-md border border-scatto-line bg-scatto-bg text-xs font-bold text-scatto-ink">
                      {ordine.aziende?.logo_url ? <img src={ordine.aziende.logo_url} alt="" className="max-h-full max-w-full bg-white object-contain" /> : getIniziali(ordine.aziende?.nome)}
                    </span>
                    <span className="truncate text-scatto-ink" title={ordine.aziende?.nome || ""}>{ordine.aziende?.nome || "—"}</span>
                  </div>
                </td>
                <td title={ordine.codice ?? ""} className="truncate px-4 py-3 font-mono text-xs text-scatto-muted">{ordine.codice}</td>
                <td className={`whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-scatto-ink ${muted ? "line-through" : ""}`}>
                  {formatCurrency(Number(ordine.totale))}
                </td>
                <td className="px-4 py-3"><OrderStatusPill ordine={ordine} /></td>
                <td className="px-2 py-3">
                  <div className="flex items-center justify-end gap-1">
                    {primaryAction && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-11 w-11 shrink-0 rounded-lg border-scatto-line bg-transparent p-0 text-scatto-ink hover:bg-scatto-bg"
                        title={primaryAction.label}
                        aria-label={primaryAction.label}
                        onClick={primaryAction.onClick}
                        disabled={primaryAction.pending}
                      >
                        {primaryAction.pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <primaryAction.icon className="h-4 w-4" />}
                      </Button>
                    )}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-11 w-11 text-scatto-muted hover:bg-scatto-bg hover:text-scatto-ink" aria-label="Altre azioni">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="border-scatto-line bg-scatto-surface text-scatto-ink">
                        {actions.map((action) => {
                          const Icon = action.icon;
                          return (
                            <div key={action.label}>
                              {action.destructive && <DropdownMenuSeparator className="bg-scatto-line" />}
                              <DropdownMenuItem
                                onClick={action.onClick}
                                className={action.destructive ? "text-scatto-danger focus:bg-scatto-bg focus:text-scatto-danger" : "focus:bg-scatto-bg focus:text-scatto-ink"}
                              >
                                <Icon className="mr-2 h-4 w-4" />
                                {action.label}
                              </DropdownMenuItem>
                            </div>
                          );
                        })}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
          );
        })}
      </table>
    </div>
  );
}
