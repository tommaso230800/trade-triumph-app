import { useMemo } from "react";
import { AlertTriangle, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trovaDuplicatiProdotti, type ProdottoConfronto } from "@/lib/duplicatiProdotti";

/**
 * Possibili duplicati del catalogo: stesso codice o stesso nome normalizzato.
 * Mostra cosa differisce; l'unione resta una scelta dell'agente.
 */
export function DuplicatiProdotti({ prodotti, marchi, onUnifica }: { prodotti: ProdottoConfronto[] | undefined; marchi: Map<string, string>; onUnifica: (ids: string[]) => void }) {
  const gruppi = useMemo(() => trovaDuplicatiProdotti(prodotti ?? []), [prodotti]);
  if (gruppi.length === 0) return null;
  return (
    <details className="group rounded-xl border bg-card shadow-card">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
        <span className="flex-1">Possibili duplicati: {gruppi.length} {gruppi.length === 1 ? "gruppo" : "gruppi"} da controllare</span>
        <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
      </summary>
      <div className="space-y-3 border-t p-4">
        <p className="text-xs text-muted-foreground">Nessun prodotto viene unito o eliminato in automatico. Se sono davvero lo stesso articolo, usa Unifica: lo storico ordini resta intatto.</p>
        {gruppi.map((g) => (
          <div key={g.chiave} className="space-y-2 rounded-lg bg-muted/40 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">{g.motivo === "stesso_codice" ? "Stesso codice" : "Stesso nome"}</p>
              <Button size="sm" variant="outline" className="h-11" onClick={() => onUnifica(g.prodotti.map((p) => p.id))}>Unifica…</Button>
            </div>
            <ul className="space-y-1 text-sm">
              {g.prodotti.map((p) => (
                <li key={p.id} className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate">{p.nome}{p.codice ? <span className="text-xs text-muted-foreground"> · {p.codice}</span> : null}</span>
                  <span className="shrink-0 tabular-nums">{p.prezzo_listino == null ? "N/D" : `${p.prezzo_listino.toFixed(2).replace(".", ",")} €`}</span>
                </li>
              ))}
            </ul>
            {g.differenze.length > 0 ? (
              <ul className="space-y-0.5 text-xs text-muted-foreground">
                {g.differenze.map((d) => (
                  <li key={d.campo}><span className="font-medium text-foreground">Differisce {d.campo}:</span> {d.valori.map((v) => (d.campo === "marchio" && v !== "N/D" ? marchi.get(v) ?? v : v)).join(" / ")}</li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">Nessuna differenza nei campi principali.</p>
            )}
          </div>
        ))}
      </div>
    </details>
  );
}
