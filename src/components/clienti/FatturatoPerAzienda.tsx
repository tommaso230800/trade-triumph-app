import { Link } from "react-router-dom";
import { Building2 } from "lucide-react";
import { aziendaColorValue, useAziendaColorMap } from "@/lib/aziendaColor";
import { formatCurrency } from "@/components/ordini/ordiniShared";
import { VariazioneAnnua } from "./SituazioneCliente";

type Voce = { id: string; curr: number; prev: number };

/**
 * Fatturato del cliente per azienda, anno in corso contro lo stesso periodo
 * dell'anno scorso. I numeri arrivano dallo stesso motore del totale in testata
 * (useKPIYoY: ordini + statistiche esterne, ciascuna voce contata una volta).
 */
export function FatturatoPerAzienda({ voci, nomi, anno, totale }: { voci: Voce[]; nomi: Map<string, string>; anno: number; totale: number }) {
  const mappa = useAziendaColorMap();
  const righe = voci.filter((v) => v.curr > 0 || v.prev > 0).sort((a, b) => b.curr - a.curr || b.prev - a.prev);
  if (righe.length === 0) return null;
  const base = totale > 0 ? totale : 1;
  return (
    <section className="rounded-xl border bg-card p-4 shadow-card sm:p-6" aria-label="Fatturato per azienda">
      <h2 className="mb-4 flex items-center gap-2 text-base font-semibold">
        <Building2 className="h-4 w-4 text-muted-foreground" aria-hidden />
        Fatturato per azienda · {anno}
      </h2>
      {totale > 0 && (
        <div className="mb-4 flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-muted" aria-hidden>
          {righe.filter((r) => r.curr > 0).map((r) => (
            <span key={r.id} className="h-full" style={{ width: `${(r.curr / base) * 100}%`, backgroundColor: aziendaColorValue(r.id, mappa) }} />
          ))}
        </div>
      )}
      <ul className="space-y-3">
        {righe.map((r) => (
          <li key={r.id}>
            <Link to={`/analytics/azienda/${r.id}`} className="flex min-h-11 items-center gap-3 rounded-lg transition-colors hover:bg-muted/40">
              <i aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: aziendaColorValue(r.id, mappa) }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{nomi.get(r.id) ?? "Azienda N/D"}</span>
                <span className="block text-xs tabular-nums text-muted-foreground">
                  {totale > 0 && r.curr > 0 ? `${Math.round((r.curr / base) * 100)}% · ` : ""}
                  {anno - 1}: {r.prev > 0 ? formatCurrency(r.prev) : "N/D"}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-sm font-semibold tabular-nums">{formatCurrency(r.curr)}</span>
                <VariazioneAnnua valore={r.prev > 0 ? ((r.curr - r.prev) / r.prev) * 100 : null} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
