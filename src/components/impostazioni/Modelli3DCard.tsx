import { Boxes } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PREFERENZE_3D, salvaPreferenza3D, usePreferenza3D } from "@/lib/preferenze3d";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { salvaRiduciAnimazioni, useRiduciAnimazioni } from "@/lib/movimento";

/** Preferenza dei modelli 3D su questo dispositivo: non cambia conteggi né ordini. */
export function Modelli3DCard() {
  const scelta = usePreferenza3D();
  const riduci = useRiduciAnimazioni();
  return (
    <Card>
      <CardHeader className="p-4 sm:p-6">
        <CardTitle className="flex items-center gap-2 text-base font-semibold"><Boxes className="h-4 w-4" />Modelli 3D e animazioni</CardTitle>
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
        <div className="mt-4 flex min-h-11 items-center justify-between gap-3 border-t border-border pt-4">
          <Label htmlFor="riduci-animazioni" className="min-w-0">
            <span className="block text-sm font-semibold">Riduci animazioni</span>
            <span className="block text-xs font-normal text-muted-foreground">Ferma transizioni e conferme animate su questo dispositivo. Se il dispositivo chiede già meno movimento, l’app lo rispetta comunque.</span>
          </Label>
          <Switch id="riduci-animazioni" checked={riduci} onCheckedChange={salvaRiduciAnimazioni} />
        </div>
      </CardContent>
    </Card>
  );
}
