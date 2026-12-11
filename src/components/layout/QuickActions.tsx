import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { BellPlus, Plus, ShoppingCart, UserPlus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

type Action = {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  href: string;
};

// Il query param "nuovo=1" viene letto da Ordini.tsx/Clienti.tsx per aprire
// automaticamente la relativa scheda di creazione all'arrivo sulla pagina.
const actions: Action[] = [
  { label: "Nuovo ordine", icon: ShoppingCart, href: "/ordini?nuovo=1" },
  { label: "Nuovo cliente", icon: UserPlus, href: "/clienti?nuovo=1" },
  { label: "Nuovo promemoria", icon: BellPlus, href: "/promemoria?nuovo=1" },
];

export function QuickActions({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const go = (href: string) => {
    setOpen(false);
    navigate(href);
  };

  return (
    <div className={compact ? "relative flex flex-1 items-center justify-center" : "fixed bottom-8 right-8 z-50 flex flex-col items-end gap-2 print:hidden"}>
      {open && (
        <div className={cn("flex flex-col items-end gap-2", compact && "absolute bottom-full right-0 mb-4")}>
          {actions.map((a) => {
            const Icon = a.icon;
            return (
              <Button variant="outline"
                key={a.label}
                onClick={() => go(a.href)}
                className="flex items-center gap-3 rounded-full pl-4 pr-2 py-2 bg-card border border-border shadow-card hover:border-primary/50 transition-colors"
              >
                <span className="text-sm font-medium text-foreground whitespace-nowrap">
                  {a.label}
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <Icon className="h-4 w-4" />
                </span>
              </Button>
            );
          })}
        </div>
      )}

      <Button variant="ghost"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? "Chiudi azioni rapide" : "Apri azioni rapide"}
        className={cn(
          compact ? "flex h-14 w-14 flex-col items-center justify-center p-0 hover:bg-transparent" : "flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm"
        )}
      >
        {compact ? (
          <span className="flex h-8 w-8 items-center justify-center rounded-lg arioso:h-10 arioso:w-10 arioso:rounded-full bg-primary text-primary-foreground">
            {open ? <X className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
          </span>
        ) : open ? <X className="h-6 w-6" /> : <Plus className="h-6 w-6" />}
      </Button>
    </div>
  );
}

/**
 * Azioni rapide su iPad orizzontale e computer: un pulsante "Nuovo" nella barra
 * in alto, accanto alla ricerca. Sostituisce il pulsante flottante, che su
 * schermi larghi copriva numeri e tabelle in basso a destra.
 */
export function QuickActionsMenu() {
  const navigate = useNavigate();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button className="h-11 gap-2 rounded-lg px-4 font-semibold" aria-label="Crea nuovo">
          <Plus className="h-4 w-4" />
          Nuovo
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {actions.map((a) => {
          const Icon = a.icon;
          return (
            <DropdownMenuItem key={a.label} className="min-h-11 gap-3" onSelect={() => navigate(a.href)}>
              <Icon className="h-4 w-4 text-muted-foreground" />
              {a.label.replace("Nuovo ", "")}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
