import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CheckCircle2, Clock, Ban, Download, X, Loader2, MoreHorizontal } from "lucide-react";

interface OrdiniSelectionBarProps {
  count: number;
  totalVisible: number;
  allSelected: boolean;
  onSelectAll: () => void;
  onCancel: () => void;
  onVerify: () => void;
  onWait: () => void;
  onCancelOrders: () => void;
  onExportCSV: () => void;
  onExportPDF: () => void;
  pending?: boolean;
}

// Barra raggiungibile col pollice: sta appena sopra la bottom nav mobile
// (alta 63px più la barra di sistema dell'iPhone) e a filo in basso su desktop, a destra
// della sidebar (stesse misure del contenuto in MainLayout: lg:pl-32 xl:pl-72).
// Si disegna direttamente nel body (portal): così resta sempre sullo schermo,
// anche se un contenitore della pagina ha un'animazione o un transform che
// renderebbe `fixed` relativo alla pagina (la barra finiva in fondo all'elenco).
export function OrdiniSelectionBar({
  count,
  totalVisible,
  allSelected,
  onSelectAll,
  onCancel,
  onVerify,
  onWait,
  onCancelOrders,
  onExportCSV,
  onExportPDF,
  pending,
}: OrdiniSelectionBarProps) {
  return createPortal(
    <div
      className="fixed inset-x-0 bottom-[var(--barra-selezione-bottom)] z-40 border-t border-scatto-line bg-scatto-surface/95 shadow-card backdrop-blur-md lg:bottom-0 lg:left-32 xl:left-72"
      style={{ "--barra-selezione-bottom": "calc(63px + env(safe-area-inset-bottom))" } as React.CSSProperties}
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 text-sm font-bold tabular-nums text-scatto-ink">
            {count} <span className="sm:hidden">{count === 1 ? "selezionato" : "selezionati"}</span>
            <span className="hidden sm:inline">{count === 1 ? "ordine selezionato" : "ordini selezionati"}</span>
          </span>
          <div className="flex shrink-0 items-center gap-1">
            {!allSelected && (
              <button
                type="button"
                onClick={onSelectAll}
                className="touch-target px-2 text-xs font-semibold tabular-nums text-scatto-accent"
              >
                <span className="sm:hidden">Tutti ({totalVisible})</span>
                <span className="hidden sm:inline">Seleziona tutti i {totalVisible} ordini filtrati</span>
              </button>
            )}
            <button
              type="button"
              onClick={onCancel}
              className="touch-target flex items-center gap-1 px-2 text-xs font-semibold text-scatto-muted"
            >
              <X className="h-3.5 w-3.5" />
              Annulla
            </button>
          </div>
        </div>
        <div className="flex gap-2">
          {/* Azione principale grande e a portata di pollice; le altre nel menu "⋯" su telefono, in riga da tablet in su. */}
          <Button
            size="sm"
            disabled={count === 0 || pending}
            onClick={onVerify}
            className="touch-target min-w-0 flex-1 gap-2 whitespace-nowrap bg-scatto-success font-bold text-white hover:bg-scatto-success/90 sm:flex-none"
          >
            {pending ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}
            <span className="truncate">Segna come verificati</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={count === 0 || pending}
            onClick={onWait}
            className="touch-target hidden shrink-0 gap-2 whitespace-nowrap border-scatto-line text-scatto-ink hover:bg-scatto-bg sm:inline-flex"
          >
            <Clock className="h-4 w-4" />
            Metti in attesa
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={count === 0 || pending}
            onClick={onCancelOrders}
            className="touch-target hidden shrink-0 gap-2 whitespace-nowrap border-scatto-danger/40 text-scatto-danger hover:bg-scatto-danger/10 sm:inline-flex"
          >
            <Ban className="h-4 w-4" />
            Annulla selezionati
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="outline"
                disabled={count === 0}
                aria-label="Altre azioni sugli ordini selezionati"
                className="touch-target shrink-0 gap-2 whitespace-nowrap border-scatto-line text-scatto-ink hover:bg-scatto-bg"
              >
                <MoreHorizontal className="h-4 w-4 sm:hidden" />
                <Download className="hidden h-4 w-4 sm:block" />
                <span className="hidden sm:inline">Esporta</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="border-scatto-line bg-scatto-surface text-scatto-ink">
              <DropdownMenuItem onClick={onWait} disabled={pending} className="min-h-11 focus:bg-scatto-bg focus:text-scatto-ink sm:hidden">
                <Clock className="mr-2 h-4 w-4" />
                Metti in attesa
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onCancelOrders} disabled={pending} className="min-h-11 text-scatto-danger focus:bg-scatto-bg focus:text-scatto-danger sm:hidden">
                <Ban className="mr-2 h-4 w-4" />
                Annulla selezionati
              </DropdownMenuItem>
              <DropdownMenuSeparator className="bg-scatto-line sm:hidden" />
              <DropdownMenuItem onClick={onExportCSV} className="min-h-11 focus:bg-scatto-bg focus:text-scatto-ink">
                <Download className="mr-2 h-4 w-4" />
                Esporta CSV
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onExportPDF} className="min-h-11 focus:bg-scatto-bg focus:text-scatto-ink">
                <Download className="mr-2 h-4 w-4" />
                Esporta PDF
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>,
    document.body,
  );
}
