import { Input } from "@/components/ui/input";
import { type SearchableSelectOption } from "@/components/ui/searchable-select";
import { MultiSelect } from "@/components/ui/multi-select";
import { PeriodFilter } from "@/components/filters/PeriodFilter";
import { useState } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { isDefaultPeriodo } from "@/lib/periodFilter";
import type { Ordine } from "@/hooks/useOrdini";
import type { PeriodoFiltro } from "@/lib/periodFilter";

interface OrdiniFiltersProps {
  searchTerm: string;
  onSearchTermChange: (value: string) => void;
  /** Stati scelti (vuoto = tutti). Più scelte insieme si sommano. */
  statusFilter: Ordine["status"][];
  onStatusFilterChange: (value: Ordine["status"][]) => void;
  periodo: PeriodoFiltro;
  onPeriodoChange: (value: PeriodoFiltro) => void;
  /** Periodo aperto da un collegamento ("Ultimi 12 mesi", "Storico completo"): sostituisce la scelta del selettore. */
  periodoSpeciale?: string | null;
  onTogliPeriodoSpeciale?: () => void;
  minYear: number;
  /** Clienti scelti (vuoto = tutti). */
  clienteFilter: string[];
  onClienteFilterChange: (value: string[]) => void;
  /** Fornitori scelti (vuoto = tutti). */
  aziendaFilter: string[];
  onAziendaFilterChange: (value: string[]) => void;
  clienteOptions: SearchableSelectOption[];
  aziendaOptions: SearchableSelectOption[];
  onReset?: () => void;
}

const STATUS_LABELS: Record<Ordine["status"], string> = {
  in_attesa: "In attesa",
  stand_by: "Stand-by",
  spedito: "Spedito",
  completato: "Completato",
  annullato: "Annullato",
};

/** Stati proposti nel filtro (spedito non si usa più nei nuovi ordini). */
const STATI_FILTRO = ["in_attesa", "stand_by", "completato", "annullato"] as const;

const fieldCls =
  "h-11 rounded-lg border-scatto-line bg-scatto-surface md:bg-scatto-bg/60 text-base text-scatto-ink placeholder:text-scatto-muted focus-visible:ring-scatto-accent sm:text-sm";

function Chip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button
      type="button"
      onClick={onRemove}
      className="inline-flex min-h-9 max-w-full items-center gap-2 rounded-full border border-scatto-accent/30 bg-scatto-accent/10 py-1 pl-3 pr-2 text-xs font-semibold text-scatto-accent transition-colors duration-150 hover:bg-scatto-accent/15"
      aria-label={`Rimuovi filtro ${label}`}
    >
      <span className="truncate">{label}</span>
      <X className="h-3.5 w-3.5 shrink-0" />
    </button>
  );
}

export function OrdiniFilters({
  searchTerm,
  onSearchTermChange,
  statusFilter,
  onStatusFilterChange,
  periodo,
  onPeriodoChange,
  periodoSpeciale,
  onTogliPeriodoSpeciale,
  minYear,
  clienteFilter,
  onClienteFilterChange,
  aziendaFilter,
  onAziendaFilterChange,
  clienteOptions,
  aziendaOptions,
  onReset,
}: OrdiniFiltersProps) {
  const nome = (opts: SearchableSelectOption[], id: string, fallback: string) => opts.find((o) => o.value === id)?.label || fallback;
  // Un chip per ogni scelta: si toglie una voce alla volta.
  const chips = [
    periodoSpeciale && { key: "p", label: periodoSpeciale, onRemove: () => onTogliPeriodoSpeciale?.() },
    searchTerm && { key: "q", label: `“${searchTerm}”`, onRemove: () => onSearchTermChange("") },
    ...clienteFilter.map((id) => ({ key: `c:${id}`, label: nome(clienteOptions, id, "Cliente"), onRemove: () => onClienteFilterChange(clienteFilter.filter((x) => x !== id)) })),
    ...aziendaFilter.map((id) => ({ key: `a:${id}`, label: nome(aziendaOptions, id, "Fornitore"), onRemove: () => onAziendaFilterChange(aziendaFilter.filter((x) => x !== id)) })),
    ...statusFilter.map((st) => ({ key: `s:${st}`, label: STATUS_LABELS[st] ?? st, onRemove: () => onStatusFilterChange(statusFilter.filter((x) => x !== st)) })),
  ].filter(Boolean) as { key: string; label: string; onRemove: () => void }[];
  // Su iPhone i quattro selettori occupavano mezzo schermo prima del primo
  // ordine: restano dietro "Filtri" (con il numero di quelli attivi).
  const [mostraFiltri, setMostraFiltri] = useState(false);
  const filtriAttivi = [clienteFilter.length, aziendaFilter.length, statusFilter.length].filter(Boolean).length + (periodoSpeciale || !isDefaultPeriodo(periodo) ? 1 : 0);

  return (
    <div className="min-w-0 space-y-3 md:rounded-xl md:border md:border-scatto-line md:bg-scatto-surface md:p-4 md:shadow-card">
      <div className="flex gap-2">
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-scatto-muted" />
        <Input
          type="search"
          placeholder="Cerca per cliente, fornitore, prodotto o riferimento"
          className={`pl-10 pr-10 ${fieldCls}`}
          value={searchTerm}
          onChange={(e) => onSearchTermChange(e.target.value)}
        />
        {searchTerm && (
          <button
            type="button"
            aria-label="Svuota ricerca"
            onClick={() => onSearchTermChange("")}
            className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-scatto-muted hover:text-scatto-ink"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
        <button
          type="button"
          onClick={() => setMostraFiltri((v) => !v)}
          aria-expanded={mostraFiltri}
          aria-controls="ordini-filtri"
          className={`relative flex h-11 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm font-semibold md:hidden ${
            mostraFiltri || filtriAttivi > 0
              ? "border-scatto-accent/40 bg-scatto-accent/10 text-scatto-accent"
              : "border-scatto-line bg-scatto-surface text-scatto-ink"
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" />
          <span className="max-[359px]:sr-only">Filtri</span>
          {filtriAttivi > 0 && (
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-scatto-accent px-1 text-xs font-bold tabular-nums text-primary-foreground">
              {filtriAttivi}
            </span>
          )}
        </button>
      </div>

      <div
        id="ordini-filtri"
        className={`${mostraFiltri ? "grid" : "hidden"} min-w-0 grid-cols-1 max-md:animate-fade-in-down gap-2 min-[400px]:grid-cols-2 md:grid lg:grid-cols-4`}
      >
        <MultiSelect
          compact
          ariaLabel="Clienti"
          options={clienteOptions}
          values={clienteFilter}
          onValuesChange={onClienteFilterChange}
          placeholder="Tutti i clienti"
          searchPlaceholder="Cerca cliente..."
          emptyMessage="Nessun cliente trovato"
          className={fieldCls}
        />
        <MultiSelect
          compact
          ariaLabel="Fornitori"
          options={aziendaOptions}
          values={aziendaFilter}
          onValuesChange={onAziendaFilterChange}
          placeholder="Tutti i fornitori"
          searchPlaceholder="Cerca fornitore..."
          emptyMessage="Nessun fornitore trovato"
          className={fieldCls}
        />
        <MultiSelect
          compact
          searchable={false}
          ariaLabel="Stati"
          options={STATI_FILTRO.map((st) => ({ value: st, label: STATUS_LABELS[st] }))}
          values={statusFilter}
          onValuesChange={(v) => onStatusFilterChange(v as Ordine["status"][])}
          placeholder="Tutti gli stati"
          className={fieldCls}
        />
        <PeriodFilter value={periodo} speciale={periodoSpeciale} onChange={onPeriodoChange} minYear={minYear} className={`w-full min-w-0 ${fieldCls}`} />
      </div>

      {chips.length > 0 && (
        <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-scatto-line pt-3">
          <span className="text-xs text-scatto-muted">Filtri attivi</span>
          {chips.map((c) => (
            <Chip key={c.key} label={c.label} onRemove={c.onRemove} />
          ))}
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              className="ml-auto min-h-9 px-2 text-xs font-semibold text-scatto-muted underline-offset-4 hover:text-scatto-ink hover:underline"
            >
              Azzera tutto
            </button>
          )}
        </div>
      )}
    </div>
  );
}
