import { useState } from "react";
import { formatEuro, formatNumber } from "@/lib/format";
import { chartColorByIndex } from "./kpiShared";

type Mese = { mese: string; curr: number; prev: number; ordiniCurr: number; ordiniPrev: number };

/** La serie di useKPIYoY è annuale anche con il filtro sul singolo mese. */
export function MesiFatturato({ dati, anno, precedente, indice, ultimo }: {
  dati: Mese[]; anno: number; precedente: number; indice: number; ultimo: number;
}) {
  const [scelta, scegli] = useState(indice);
  const mese = dati[scelta];
  if (!mese) return null;
  const importi = [
    { anno, valore: scelta <= ultimo ? mese.curr : null, ordini: scelta <= ultimo ? mese.ordiniCurr : null },
    { anno: precedente, valore: mese.prev, ordini: mese.ordiniPrev },
  ];
  return <div className="mt-3 space-y-3">
    <div role="group" aria-label="Dettaglio mensile" className="grid gap-1 [grid-template-columns:repeat(auto-fit,minmax(44px,1fr))]">
      {dati.map((m, i) => <button key={m.mese} type="button" aria-pressed={i === scelta}
        onClick={() => scegli(i)} className="flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg text-xs font-semibold aria-pressed:bg-primary aria-pressed:text-primary-foreground">
        <span aria-hidden className="h-1.5 w-7 rounded-full" style={{ backgroundColor: chartColorByIndex(i) }} />{m.mese}
      </button>)}
    </div>
    <div aria-live="polite" aria-atomic="true" className="rounded-xl bg-muted p-3 text-sm tabular-nums">
      {importi.map(r => <div key={r.anno} className="flex flex-wrap items-baseline justify-between gap-x-2 py-1">
        <span>{mese.mese} {r.anno} · {formatNumber(r.ordini)} {r.ordini === 1 ? "ordine" : "ordini"}</span>
        <strong className="ml-auto">{formatEuro(r.valore)}</strong>
      </div>)}
    </div>
  </div>;
}
