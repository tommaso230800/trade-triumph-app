import { useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, CircleAlert, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { type EsitoVerifica, type Passo, REPARTI } from "../../../supabase/functions/_shared/assistenteTipi";

const ICONA = {
  in_esecuzione: <Loader2 className="h-4 w-4 text-info motion-safe:animate-spin" aria-label="In esecuzione" />,
  completata: <CheckCircle2 className="h-4 w-4 text-success" aria-label="Completata" />,
  da_verificare: <AlertTriangle className="h-4 w-4 text-warning" aria-label="Da verificare" />,
  errore: <CircleAlert className="h-4 w-4 text-destructive" aria-label="Errore" />,
};

/** Operazioni realmente eseguite dal server. Aperte mentre lavora, richiuse in una riga a risposta pronta. */
export function PassiDot({ passi, vivo = false, verifica }: { passi: Passo[]; vivo?: boolean; verifica?: EsitoVerifica | null }) {
  const [aperto, setAperto] = useState(false);
  if (!passi.length) return null;
  const peggio = passi.some((p) => p.stato === "errore") ? "errore" : passi.some((p) => p.stato === "da_verificare") ? "da_verificare" : "completata";
  const elenco = (
    <ul className="space-y-1.5">
      {passi.map((p) => (
        <li key={p.id} className="flex items-start gap-2 text-xs">
          <span className="shrink-0">{ICONA[p.stato]}</span>
          <span className="min-w-0 flex-1 break-words"><span className="text-muted-foreground">{REPARTI[p.reparto] ?? p.reparto} · </span>{p.etichetta}</span>
          {p.ms != null && p.ms >= 100 && <span className="shrink-0 tabular-nums text-muted-foreground">{(p.ms / 1000).toLocaleString("it-IT", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} s</span>}
        </li>
      ))}
    </ul>
  );
  if (vivo) return elenco;
  return (
    <div>
      <button type="button" aria-expanded={aperto} onClick={() => setAperto((x) => !x)} className="flex min-h-11 w-full items-center gap-2 text-left text-xs text-muted-foreground transition-colors duration-150 hover:text-foreground">
        {ICONA[peggio]}
        <span className="min-w-0 flex-1">{peggio === "completata" ? (passi.length === 1 ? "1 operazione" : `${passi.length} operazioni`) : verifica?.stato === "da_verificare" ? "Importi da verificare" : peggio === "errore" ? "Alcuni dati non erano disponibili" : "Da verificare"}</span>
        <ChevronDown className={cn("h-4 w-4 transition-transform duration-150", aperto && "rotate-180")} />
      </button>
      {aperto && elenco}
      {verifica?.stato === "da_verificare" && <p className="pt-1 text-xs text-warning">Non trovo riscontro diretto nei dati letti per: <span className="tabular-nums">{verifica.non_trovati.join(", ")}</span>. Controlla prima di usarli.</p>}
    </div>
  );
}
