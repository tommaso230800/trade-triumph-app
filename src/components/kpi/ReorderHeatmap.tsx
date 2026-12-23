import { useState } from "react";
import { SectionCard } from "@/components/dashboard/SectionCard";
import { mesiLettera, mesiLabel } from "./kpiShared";

interface ReorderHeatmapProps {
  mese?: number;
  data: { clienteId: string; nome: string; mesi: number[] }[];
}

// Scala assoluta (non più relativa al massimo della riga): 0 ordini = nessun
// riordino quel mese, 1 = riordino raro, 2 = nella norma, 3+ = frequente.
// Semaforo grigio/rosso/ambra/verde, coerente con gli altri stati dell'app.
function intensityClass(value: number) {
  if (value <= 0) return "bg-scatto-ink/[0.06]";
  if (value === 1) return "bg-scatto-danger/70";
  if (value === 2) return "bg-scatto-warning/70";
  return "bg-scatto-success";
}

export function ReorderHeatmap({ data, mese }: ReorderHeatmapProps) {
  const [limite, mostra] = useState(5);
  const [cerca, cercaCliente] = useState("");
  const righe = data.filter(r => r.nome.toLocaleLowerCase("it").includes(cerca.trim().toLocaleLowerCase("it")));
  const indici = mese == null ? mesiLettera.map((_, i) => i) : [mese];
  if (data.length === 0) return null;

  return (
    <SectionCard title="Intensità riordini per cliente">
      {data.length > 5 && <input type="search" aria-label="Cerca nella mappa riordini" placeholder="Cerca nella mappa…"
        className="mb-3 min-h-11 w-full rounded-lg border bg-background px-3 text-base"
        value={cerca} onChange={e => { cercaCliente(e.target.value); mostra(5); }} />}
      {!righe.length && <p className="text-sm">Nessun cliente trovato</p>}
      {mese == null && <div className="flex gap-1 text-center text-xs text-scatto-muted">{mesiLettera.map((m,i) => <span className="flex-1" key={i}>{m}</span>)}</div>}
      {righe.slice(0, limite).map(row => (
        <details key={row.clienteId} className="border-b border-scatto-line py-1">
          <summary className="min-h-11 cursor-pointer list-none text-sm">
            <span className="block truncate font-medium">{row.nome}</span>
            <span className="flex min-h-7 items-center gap-1" aria-hidden>
              {indici.map(i => <span key={i} className="flex min-w-0 flex-1 items-center gap-1 text-xs">
                <span className={`h-3 w-full max-w-10 rounded-sm ${intensityClass(row.mesi[i])}`} />
                {mese != null && `${mesiLabel[i]} · ${row.mesi[i]}`}
              </span>)}
            </span>
          </summary>
          <div className="grid grid-cols-3 gap-2 pb-3 text-xs sm:grid-cols-6">
            {indici.map(i => <span key={i}>{mesiLabel[i]} <b>{row.mesi[i]}</b></span>)}
          </div>
        </details>
      ))}
      {righe.length > limite && <button className="min-h-11 w-full text-sm font-bold" onClick={() => mostra(limite + 20)}>Altri clienti ({righe.length - limite})</button>}
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-scatto-muted">
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm bg-scatto-ink/[0.06]" />
          Nessun ordine
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm bg-scatto-danger/70" />
          Bassa (1)
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm bg-scatto-warning/70" />
          Media (2)
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm bg-scatto-success" />
          Alta (3+)
        </span>
      </div>
    </SectionCard>
  );
}
