import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { AssistentePannello } from "./AssistentePannello";

/** Pulsante dell'Assistente AMG nella barra in alto di ogni pagina: apre il pannello senza lasciare la pagina. */
export function AssistenteButton({ className }: { className?: string }) {
  const [aperto, setAperto] = useState(false);
  return (
    <Sheet open={aperto} onOpenChange={setAperto}>
      <button
        type="button"
        onClick={() => setAperto(true)}
        aria-label="Apri l'assistente"
        title="Assistente"
        className={cn("relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-input bg-background text-foreground transition-colors duration-150 hover:bg-accent arioso:rounded-full arioso:border-border arioso:bg-card arioso:shadow-xs print:hidden", className)}
      >
        <Sparkles className="h-5 w-5" />
      </button>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 safe-top sm:max-w-md [&>button:last-child]:top-3">
        <SheetHeader className="space-y-0 px-4 pb-1 pr-14 pt-4 text-left">
          <SheetTitle className="text-base font-semibold">Assistente AMG</SheetTitle>
          <SheetDescription className="text-xs">Dati reali del CRM e delle mail di lavoro</SheetDescription>
        </SheetHeader>
        {aperto && <AssistentePannello className="min-h-0 flex-1" onApri={() => setAperto(false)} />}
      </SheetContent>
    </Sheet>
  );
}
