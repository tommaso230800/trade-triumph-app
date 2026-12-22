import { StatoEmailOrdine } from "./StatoEmailOrdine";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronDown, MoreHorizontal, Loader2, type LucideIcon } from "lucide-react";
import { OrderStatusBadge, StatusBadge } from "@/components/ui/status-badge";
import { format } from "date-fns";
import { it } from "date-fns/locale";
import type { Ordine } from "@/hooks/useOrdini";
import {
  formatCurrency,
  formatNumberIT,
  getIniziali,
  numeroRigheOrdine,
} from "./ordiniShared";
import { aziendaColorValue, readableTextColor, useAziendaColorMap } from "@/lib/aziendaColor";
import { parseLocalDate } from "@/lib/periodRange";
import type { FonteEmail } from "@/hooks/useAgenteEmail";
import { OrigineEmailRighe } from "@/components/agente-email/OrigineEmail";

export interface OrdineCardAction {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  destructive?: boolean;
}

interface OrdineCardProps {
  ordine: Ordine;
  esitoEmail?: import("@/lib/statiEmail").RiepilogoEmail;
  muted?: boolean;
  actions: OrdineCardAction[];
  primaryAction?: {
    label: string;
    icon: LucideIcon;
    onClick: () => void;
    pending?: boolean;
  };
  giorniInStandBy?: number;
  /** Modalità selezione multipla: il tocco sulla card seleziona invece di aprirla. */
  selectionMode?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
  /** Origine dall'agente email (mail, mittente, documento), se l'ordine è nato da lì. */
  origine?: FonteEmail | null;
}

export function OrdineCard({
  ordine, esitoEmail,
  muted,
  actions,
  primaryAction,
  giorniInStandBy,
  selectionMode,
  selected,
  onToggleSelect,
  origine,
}: OrdineCardProps) {
  const [open, setOpen] = useState(false);
  const verificato = Boolean(ordine.verificato_conferma);
  // Stralcio: uno o più prodotti arriveranno dopo → card ambra finché la merce non parte.
  const righeStralcio = Number(ordine.righe_stralcio) || 0;
  const inStralcio = righeStralcio > 0 && !muted;
  const aziendaNome = ordine.aziende?.nome;
  const aziendaLogo = ordine.aziende?.logo_url;
  const aziendaColorMap = useAziendaColorMap();
  const aziendaColor = aziendaColorValue(ordine.azienda_id, aziendaColorMap);
  const fasciaTextColor = readableTextColor(aziendaColor);
  const dataOrdine = parseLocalDate(ordine.data_ordine) ?? new Date(ordine.created_at);
  const oraOrdine = format(new Date(ordine.created_at), "HH:mm");

  const identita = (
    <span
      aria-hidden
      className="flex h-9 w-9 flex-shrink-0 items-center justify-center overflow-hidden rounded-lg text-xs font-bold"
      style={aziendaLogo ? undefined : { backgroundColor: aziendaColor, color: fasciaTextColor }}
    >
      {aziendaLogo ? <img src={aziendaLogo} alt="" className="h-full w-full object-cover" /> : getIniziali(aziendaNome)}
    </span>
  );
  const stato = (
    <span className="flex flex-shrink-0 items-center gap-1">
      {inStralcio && <StatusBadge tone="warning" label={`Stralcio · ${righeStralcio}`} />}
      {verificato ? <StatusBadge tone="success" label="Verificato" /> : <OrderStatusBadge status={ordine.status} />}
    </span>
  );
  const strike = muted ? "text-scatto-muted line-through" : "text-scatto-ink";

  return (
    <div
      className={`overflow-hidden rounded-xl shadow-card ${
        inStralcio ? "border-2 border-scatto-warning bg-scatto-warning/10" : "border border-scatto-line bg-scatto-surface"
      } ${muted ? "opacity-70" : ""} ${
        selected ? "ring-2 ring-scatto-accent ring-offset-2 ring-offset-background" : ""
      }`}
    >
      {/* Striscia col colore dell'azienda (Aziende → colore): si riconosce il fornitore a colpo d'occhio. */}
      <span aria-hidden className="block h-1 w-full" style={{ backgroundColor: aziendaColor }} />
      {selectionMode ? (
        <button
          type="button"
          onClick={onToggleSelect}
          aria-pressed={!!selected}
          className="flex w-full items-center gap-3 p-4 text-left touch-target"
        >
          <Checkbox
            checked={!!selected}
            onCheckedChange={onToggleSelect}
            onClick={(e) => e.stopPropagation()}
            aria-label={`Seleziona ${ordine.clienti?.nome ?? ordine.codice}`}
            className="h-5 w-5 flex-shrink-0 border-scatto-line data-[state=checked]:border-scatto-accent data-[state=checked]:bg-scatto-accent"
          />
          <div className="min-w-0 flex-1">
            <StatoEmailOrdine esito={esitoEmail} />
            <p className={`truncate text-sm font-semibold ${strike}`}>{ordine.clienti?.nome || "—"}</p>
            <p className="mt-0.5 flex min-w-0 items-baseline gap-1 text-xs text-scatto-muted">
              <span className="min-w-0 truncate">{aziendaNome || "—"}</span>
              <span className="shrink-0 whitespace-nowrap tabular-nums">· {format(dataOrdine, "d MMM", { locale: it })} {oraOrdine}</span>
            </p>
          </div>
          <p className={`flex-shrink-0 text-sm font-semibold tabular-nums ${strike}`}>
            {formatCurrency(Number(ordine.totale))}
          </p>
        </button>
      ) : (
        <Collapsible open={open} onOpenChange={setOpen}>
          <CollapsibleTrigger asChild>
            <button type="button" className="group flex w-full items-center gap-3 p-4 text-left touch-target">
              {identita}
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className={`min-w-0 truncate text-sm font-semibold ${strike}`}>{ordine.clienti?.nome || "—"}</p>
                  <p className={`flex-shrink-0 text-sm font-semibold tabular-nums ${strike}`}>
                    {formatCurrency(Number(ordine.totale))}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2">
                  {/* Il fornitore si accorcia, la data resta sempre visibile anche con nomi lunghi. */}
                  <p className="flex min-w-0 items-baseline gap-1 text-xs text-scatto-muted">
                    <span className="min-w-0 truncate">{aziendaNome || "—"}</span>
                    <span className="shrink-0 whitespace-nowrap tabular-nums">· {format(dataOrdine, "d MMM yyyy", { locale: it })}{origine && " · Da email"}</span>
                  </p>
                  {stato}
                </div>
                <StatoEmailOrdine esito={esitoEmail} />
              </div>
              <ChevronDown className="h-4 w-4 flex-shrink-0 text-scatto-muted transition-transform duration-200 group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
            </button>
          </CollapsibleTrigger>

          <CollapsibleContent>
          <div className="space-y-4 border-t border-scatto-line px-4 pb-4 pt-4">
            <div className="grid grid-cols-2 gap-y-2 text-sm">
              <span className="text-scatto-muted">Ordine</span>
              <span className="text-right text-scatto-ink">
                {ordine.codice} · {numeroRigheOrdine(ordine)} prodotti · {formatNumberIT(ordine.prodotti)} pz
              </span>
              <span className="text-scatto-muted">Pagamento</span>
              <span className="text-right text-scatto-ink">{ordine.tipo_pagamento || "—"}</span>
              {giorniInStandBy !== undefined && giorniInStandBy > 0 && (
                <>
                  <span className="text-scatto-muted">In stand-by da</span>
                  <span className="text-right text-scatto-ink">{giorniInStandBy}g</span>
                </>
              )}
              {ordine.stand_by_motivo && (
                <>
                  <span className="text-scatto-muted">Motivo</span>
                  <span className="text-right text-scatto-ink">{ordine.stand_by_motivo}</span>
                </>
              )}
              {ordine.stand_by_prodotto_bloccato && (
                <>
                  <span className="text-scatto-muted">Prodotto bloccato</span>
                  <span className="text-right text-scatto-ink">{ordine.stand_by_prodotto_bloccato}</span>
                </>
              )}
              {ordine.stand_by_data_prevista && (
                <>
                  <span className="text-scatto-muted">Data prevista</span>
                  <span className="text-right text-scatto-ink">
                    {format(parseLocalDate(ordine.stand_by_data_prevista) ?? new Date(ordine.stand_by_data_prevista), "dd/MM/yyyy")}
                  </span>
                </>
              )}
              {inStralcio && (
                <>
                  <span className="text-scatto-muted">Stralcio</span>
                  <span className="text-right font-semibold text-scatto-warning">
                    {righeStralcio} {righeStralcio === 1 ? "prodotto arriva" : "prodotti arrivano"} dopo
                  </span>
                </>
              )}
              {origine && <OrigineEmailRighe origine={origine} labelClass="text-scatto-muted" valueClass="text-scatto-ink" />}
            </div>

            <div className="flex items-center gap-2">
              {primaryAction && (
                <Button
                  size="sm"
                  className="touch-target flex-1 gap-2 bg-scatto-accent font-bold text-white hover:bg-scatto-accent/90"
                  onClick={primaryAction.onClick}
                  disabled={primaryAction.pending}
                >
                  {primaryAction.pending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <primaryAction.icon className="h-4 w-4" />
                  )}
                  {primaryAction.label}
                </Button>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Altre azioni"
                    className="touch-target shrink-0 border-scatto-line bg-transparent text-scatto-ink hover:bg-scatto-bg"
                  >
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
                          className={
                            action.destructive
                              ? "text-scatto-danger focus:bg-scatto-bg focus:text-scatto-danger"
                              : "focus:bg-scatto-bg focus:text-scatto-ink"
                          }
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
          </div>
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  );
}
