import { Skeleton } from "@/components/ui/skeleton";
import { Bump, NumeroAnimato } from "@/components/ui/moments";
import { formatCurrency, formatNumberIT } from "./ordiniShared";

interface OrdiniStatsRowProps {
  stats: {
    totale: number;
    inAttesa: number;
    daVerificare: number;
    /** Ordini con prodotti a stralcio (arrivano dopo). */
    inStralcio?: number;
    valoreTotale: number;
  };
  /** @deprecated Il confronto mese su mese confrontava un mese in corso con uno intero: non più mostrato. */
  mom?: { variazionePct: number | null };
  /** Periodo e filtri a cui si riferiscono i numeri (es. "Dicembre 2026"). */
  periodo?: string;
  isLoading: boolean;
}

/**
 * Riepilogo degli ordini visibili con i filtri attivi. Nessun confronto: la
 * percentuale "vs mese prec." metteva a confronto pochi giorni del mese in corso
 * con un mese intero, anche quando il filtro era un anno. Il confronto corretto
 * (stesso periodo dell'anno prima) è in Dashboard.
 */
export function OrdiniStatsRow({ stats, periodo, isLoading }: OrdiniStatsRowProps) {
  if (isLoading) {
    return <Skeleton className="h-24 w-full rounded-xl bg-muted" />;
  }

  return (
    <div className="rounded-xl border border-scatto-line bg-scatto-surface p-4 shadow-card lg:p-6">
      <p className="text-xs text-scatto-muted">
        Valore ordini attivi{periodo ? ` · ${periodo}` : ""}
      </p>
      <p className="mt-1 font-display text-3xl font-bold tracking-tight tabular-nums text-scatto-ink">
        {/* Cambiando filtri il totale scorre al nuovo valore. */}
        <NumeroAnimato valore={stats.valoreTotale} formato={formatCurrency} />
      </p>
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <p className="flex items-baseline gap-1">
          <Bump value={stats.totale} className="font-semibold tabular-nums text-scatto-ink">{formatNumberIT(stats.totale)}</Bump>
          <span className="text-scatto-muted">{stats.totale === 1 ? "ordine attivo" : "ordini attivi"}</span>
        </p>
        {stats.inAttesa > 0 && (
          <p className="flex items-baseline gap-1">
            <span className="font-semibold tabular-nums text-warning">{formatNumberIT(stats.inAttesa)}</span>
            <span className="text-scatto-muted">in attesa</span>
          </p>
        )}
        {(stats.inStralcio ?? 0) > 0 && (
          <p className="flex items-baseline gap-1">
            <span className="font-semibold tabular-nums text-warning">{formatNumberIT(stats.inStralcio ?? 0)}</span>
            <span className="text-scatto-muted">in stralcio</span>
          </p>
        )}
        {stats.daVerificare > 0 && (
          <p className="flex items-baseline gap-1">
            <span className="font-semibold tabular-nums text-scatto-ink">{formatNumberIT(stats.daVerificare)}</span>
            <span className="text-scatto-muted">da verificare</span>
          </p>
        )}
      </div>
      <p className="mt-2 text-xs text-scatto-muted">Esclusi annullati e stand-by</p>
    </div>
  );
}
