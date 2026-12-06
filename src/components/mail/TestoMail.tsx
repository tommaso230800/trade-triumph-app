import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import type { MailDettaglio } from "@/lib/mail";

function Blocco({ titolo, testo, aperto: iniziale = false }: { titolo: string; testo: string; aperto?: boolean }) {
  const [aperto, setAperto] = useState(iniziale);
  return (
    <Collapsible open={aperto} onOpenChange={setAperto} className="rounded-lg border">
      <CollapsibleTrigger className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left text-sm font-medium">
        <span className="min-w-0 truncate">{titolo}</span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none", aperto && "rotate-180")} />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <p className="whitespace-pre-wrap break-words border-t px-3 py-3 text-sm text-muted-foreground">{testo}</p>
      </CollapsibleContent>
    </Collapsible>
  );
}

/**
 * Testo della mail separato in: messaggio nuovo, messaggio inoltrato (con il suo mittente)
 * e parte citata. Il testo è solo da leggere: niente link attivi, niente HTML.
 */
export function TestoMail({ testo }: { testo: NonNullable<MailDettaglio["testo"]> }) {
  const inoltro = testo.inoltro;
  return (
    <div className="space-y-2">
      {testo.nuovo.trim() ? (
        <p className="whitespace-pre-wrap break-words text-sm">{testo.nuovo.trim()}</p>
      ) : (
        <p className="text-sm text-muted-foreground">Nessun testo nuovo: la mail contiene solo il messaggio inoltrato o gli allegati.</p>
      )}
      {inoltro && (
        <Blocco
          titolo={`Messaggio inoltrato${inoltro.mittente ? ` · da ${inoltro.mittente}` : ""}`}
          testo={[inoltro.oggetto ? `Oggetto: ${inoltro.oggetto}` : null, inoltro.data ? `Data: ${inoltro.data}` : null, "", inoltro.testo.trim()].filter((x) => x !== null).join("\n")}
          aperto={!testo.nuovo.trim()}
        />
      )}
      {testo.citato.trim() && <Blocco titolo="Messaggi precedenti citati" testo={testo.citato.trim()} />}
    </div>
  );
}
