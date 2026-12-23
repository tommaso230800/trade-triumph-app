import { Boxes } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PREFERENZE_3D, salvaPreferenza3D, usePreferenza3D } from "@/lib/preferenze3d";
import { cn } from "@/lib/utils";

/** Preferenza dei modelli 3D su questo dispositivo: non cambia conteggi né ordini. */
export function Modelli3DCard() {
  const scelta = usePreferenza3D();
  return (
    <Card>
      <CardHeader className="p-4 sm:p-6">
        <CardTitle className="flex items-center gap-2 text-base font-semibold"><Boxes className="h-4 w-4" />Modelli 3D</CardTitle>
        <CardDescription>Vale per questo dispositivo. Con il 3D spento resta lo schema, con gli stessi numeri.</CardDescription>
      </CardHeader>
      <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
        <div role="radiogroup" aria-label="Modelli 3D" className="grid gap-2 sm:grid-cols-3">
          {PREFERENZE_3D.map((p) => (
            <button key={p.valore} type="button" role="radio" aria-checked={scelta === p.valore} onClick={() => salvaPreferenza3D(p.valore)}
              className={cn("min-h-11 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", scelta === p.valore ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50")}>
              <span className="block text-sm font-semibold">{p.etichetta}</span>
              <span className="block text-xs text-muted-foreground">{p.descrizione}</span>
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
