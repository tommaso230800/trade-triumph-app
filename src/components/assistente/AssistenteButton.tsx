import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, Maximize2, Minimize2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useImpostazioniDot } from "@/hooks/useDot";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { EVENTO_CHIEDI_ASSISTENTE } from "@/lib/assistente";
import { cn } from "@/lib/utils";
const AssistentePannello = lazy(() => import("./AssistentePannello").then(m => ({ default: m.AssistentePannello })));

/** Pulsante dell'assistente (DOT) nella barra in alto di ogni pagina: apre il pannello senza lasciare la pagina. */
export function AssistenteButton({ className }: { className?: string }) {
  const [aperto, setAperto] = useState(false);
  const [largo, setLargo] = useState(false);
  const { impostazioni } = useImpostazioniDot();
  const [domanda, setDomanda] = useState<{ testo: string; n: number } | null>(null);
  // Domanda arrivata da un'altra pagina (es. "Chiedi sulle mail"): apre il pannello e la invia.
  useEffect(() => {
    const ascolta = (e: Event) => {
      const testo = (e as CustomEvent<{ testo?: string }>).detail?.testo;
      if (!testo) return;
      setDomanda((d) => ({ testo, n: (d?.n ?? 0) + 1 }));
      setAperto(true);
    };
    window.addEventListener(EVENTO_CHIEDI_ASSISTENTE, ascolta);
    return () => window.removeEventListener(EVENTO_CHIEDI_ASSISTENTE, ascolta);
  }, []);
  return (
    <Sheet open={aperto} onOpenChange={setAperto}>
      <button
        type="button"
        onClick={() => setAperto(true)}
        aria-label={`Apri l’assistente ${impostazioni.nome}`}
        title={impostazioni.nome}
        className={cn("relative inline-flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg border border-input bg-background text-foreground transition-colors duration-150 hover:bg-accent arioso:rounded-full arioso:border-border arioso:bg-card arioso:shadow-xs print:hidden", className)}
      >
        <Sparkles aria-hidden className="h-4 w-4" />
        <span aria-hidden className="text-xs font-bold leading-4">DOT</span>
      </button>
      <SheetContent side="right" className={cn("flex w-full flex-col gap-0 p-0 safe-top [&>button:last-child]:top-3", largo ? "sm:max-w-3xl" : "sm:max-w-md")}>
        <SheetHeader className="space-y-0 px-4 pb-1 pr-14 pt-1 text-left">
          <div className="flex items-center gap-1">
            <SheetTitle className="min-w-0 flex-1 truncate text-base font-semibold">{impostazioni.nome}</SheetTitle>
            <Button variant="ghost" size="icon" className="hidden h-11 w-11 shrink-0 sm:inline-flex arioso:rounded-full" onClick={() => setLargo((x) => !x)} aria-label={largo ? "Riduci il pannello" : "Allarga il pannello"}>{largo ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}</Button>
            <Button asChild variant="ghost" size="icon" className="h-11 w-11 shrink-0 arioso:rounded-full"><Link to="/assistente" onClick={() => setAperto(false)} aria-label="Apri a pagina intera"><ExternalLink className="h-4 w-4" /></Link></Button>
          </div>
          <SheetDescription className="sr-only">Dati reali del CRM e delle mail di lavoro</SheetDescription>
        </SheetHeader>
        {aperto && <Suspense fallback={<p role="status" className="p-4 text-sm text-muted-foreground">Apertura di DOT AMG…</p>}>
          <AssistentePannello className="min-h-0 flex-1" onApri={() => setAperto(false)} domanda={domanda} onDomandaUsata={() => setDomanda(null)} />
        </Suspense>}
      </SheetContent>
    </Sheet>
  );
}
