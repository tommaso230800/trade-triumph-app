import { formatCurrency } from "./kpiShared";

interface MonthRow {
  mese: string;
  curr: number;
  prev: number;
  delta: number;
}

interface MonthlyComparisonCardsProps {
  data: MonthRow[];
  yearCurr: number;
  yearPrev: number;
}

// Un'unica struttura a griglia per mobile e desktop (stesso markup, nessun
// blocco duplicato nascosto via CSS): solo dimensioni/spaziature si adattano,
// niente tabella HTML che richieda scroll orizzontale su iPhone.
export function MonthlyComparisonCards({ data, yearCurr, yearPrev }: MonthlyComparisonCardsProps) {
  // Mesi CHIUSI dell'anno mostrato, anche quelli senza vendite quest'anno: un
  // mese trascorso a zero è un calo vero e va contato. (Prima si tenevano solo
  // i mesi con fatturato > 0: le perdite sparivano e il totale poteva apparire
  // in crescita mentre il confronto di periodo diceva il contrario.)
  // Il mese in corso è a parte: confrontare pochi giorni con un mese intero
  // dell'anno prima sarebbe fuorviante.
  const now = new Date();
  const meseCorrente = yearCurr === now.getFullYear() ? now.getMonth() : yearCurr < now.getFullYear() ? 12 : 0;
  const rows = data.slice(0, meseCorrente).filter((r) => r.curr > 0 || r.prev > 0);
  const inCorso = yearCurr === now.getFullYear() ? data[meseCorrente] : undefined;
  if (rows.length === 0 && !inCorso?.curr) return null;

  const totCurr = rows.reduce((s, r) => s + r.curr, 0);
  const totPrev = rows.reduce((s, r) => s + r.prev, 0);
  const totDelta = totCurr - totPrev;
  const totLabel =
    rows.length <= 1 ? "Totale" : `${rows[0].mese.slice(0, 3)}–${rows[rows.length - 1].mese.slice(0, 3).toLowerCase()}`;

  return (
    <div className="overflow-hidden rounded-xl border border-scatto-line bg-scatto-surface shadow-card">
      <div className="grid grid-cols-[1fr_1.2fr_1.2fr_1.2fr] gap-1 bg-scatto-ink/[0.03] px-3 py-2 text-xs font-semibold uppercase tracking-wide text-scatto-muted sm:gap-2 sm:px-4 sm:py-3 sm:text-xs">
        <span>Mese</span>
        <span className="text-right">{yearPrev}</span>
        <span className="text-right">{yearCurr}</span>
        <span className="text-right">Diff.</span>
      </div>
      {rows.map((r) => (
        <div
          key={r.mese}
          className="grid grid-cols-[1fr_1.2fr_1.2fr_1.2fr] gap-1 border-t border-scatto-line px-3 py-2 text-xs sm:gap-2 sm:px-4 sm:py-3 sm:text-sm"
        >
          <span className="min-w-0 truncate font-medium text-scatto-ink">{r.mese}</span>
          <span className="text-right tabular-nums text-scatto-muted">
            {r.prev > 0 ? formatCurrency(r.prev) : "N/D"}
          </span>
          <span className="text-right tabular-nums text-scatto-ink">{formatCurrency(r.curr)}</span>
          <span
            className={`text-right font-semibold tabular-nums ${
              r.delta >= 0 ? "text-scatto-success" : "text-scatto-danger"
            }`}
          >
            {r.prev > 0 ? `${r.delta >= 0 ? "+" : ""}${formatCurrency(r.delta)}` : "—"}
          </span>
        </div>
      ))}
      <div className="grid grid-cols-[1fr_1.2fr_1.2fr_1.2fr] gap-1 border-t-2 border-scatto-line bg-scatto-ink/[0.03] px-3 py-3 text-xs font-bold sm:gap-2 sm:px-4 sm:py-3 sm:text-sm">
        <span className="min-w-0 truncate font-display text-scatto-ink">{totLabel}</span>
        <span className="text-right tabular-nums text-scatto-muted">
          {totPrev > 0 ? formatCurrency(totPrev) : "N/D"}
        </span>
        <span className="text-right tabular-nums text-scatto-ink">{formatCurrency(totCurr)}</span>
        <span className={`text-right tabular-nums ${totDelta >= 0 ? "text-scatto-success" : "text-scatto-danger"}`}>
          {totPrev > 0 ? `${totDelta >= 0 ? "+" : ""}${formatCurrency(totDelta)}` : "—"}
        </span>
      </div>
      {inCorso && inCorso.curr > 0 && (
        <p className="border-t border-scatto-line px-3 py-2 text-xs text-scatto-muted sm:px-4">
          {inCorso.mese} in corso: <span className="font-semibold tabular-nums text-scatto-ink">{formatCurrency(inCorso.curr)}</span> finora, non confrontato con il mese intero del {yearPrev}.
        </p>
      )}
    </div>
  );
}
