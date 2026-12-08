import { useEffect, useState } from "react";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { PackageX, Truck } from "lucide-react";
import { format } from "date-fns";
import { useOrdiniRighe } from "@/hooks/useOrdiniRighe";
import { useSalvaStralcio, useTogliStralcio } from "@/hooks/useStralcio";
import { toLocalISODate, parseLocalDate } from "@/lib/periodRange";
import { formatNumberIT } from "./ordiniShared";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  ordineId: string | null;
  ordineCodice?: string | null;
}

/**
 * Stralcio: dopo l'invio, l'azienda segnala che uno o più prodotti
 * arriveranno dopo. Si spuntano quelle righe: la card dell'ordine diventa
 * ambra finché la merce non parte ("Merce partita" toglie lo stralcio).
 * Quantità e importi dell'ordine non cambiano.
 */
export function StralcioDialog({ open, onOpenChange, ordineId, ordineCodice }: Props) {
  const { data: righe, isLoading, isError, refetch } = useOrdiniRighe(open && ordineId ? ordineId : undefined);
  const salva = useSalvaStralcio();
  const togli = useTogliStralcio();
  const [scelte, setScelte] = useState<Set<string>>(new Set());
  const [note, setNote] = useState("");

  // All'apertura riparte dalle righe già a stralcio.
  useEffect(() => {
    if (!open || !righe) return;
    setScelte(new Set(righe.filter((r) => r.stralcio).map((r) => r.id)));
    setNote(righe.find((r) => r.stralcio && r.stralcio_note)?.stralcio_note ?? "");
  }, [open, righe]);

  const giaAStralcio = (righe ?? []).filter((r) => r.stralcio);
  const dalEsistente = giaAStralcio.map((r) => r.stralcio_dal).filter(Boolean).sort()[0] ?? null;
  const pending = salva.isPending || togli.isPending;

  const toggle = (id: string) =>
    setScelte((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const handleSalva = async () => {
    if (!ordineId) return;
    await salva.mutateAsync({
      ordineId,
      rigaIds: [...scelte],
      dal: dalEsistente ?? toLocalISODate(new Date()),
      note: note.trim() || null,
    });
    onOpenChange(false);
  };

  const handlePartita = async () => {
    if (!ordineId) return;
    await togli.mutateAsync(ordineId);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PackageX className="h-5 w-5 text-warning" />
            Stralcio
          </DialogTitle>
          <DialogDescription>
            {ordineCodice ? `Ordine ${ordineCodice}. ` : ""}
            Spunta i prodotti che l'azienda spedirà dopo. Importi e fatturato non cambiano.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : isError ? (
            <div className="space-y-2 text-sm">
              <p className="text-muted-foreground">Prodotti dell'ordine non caricati.</p>
              <Button variant="outline" size="sm" onClick={() => refetch()}>Riprova</Button>
            </div>
          ) : (righe ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">Questo ordine non ha prodotti.</p>
          ) : (
            <ul className="max-h-[50vh] divide-y overflow-y-auto rounded-lg border">
              {(righe ?? []).map((r) => {
                const id = `stralcio-${r.id}`;
                const checked = scelte.has(r.id);
                const cartoni = Number(r.quantita_cartoni) || 0;
                const pezzi = Number(r.quantita_pezzi) || 0;
                return (
                  <li key={r.id}>
                    <label
                      htmlFor={id}
                      className={`flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 ${checked ? "bg-warning/10" : ""}`}
                    >
                      <Checkbox id={id} checked={checked} onCheckedChange={() => toggle(r.id)} className="h-5 w-5" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{r.prodotti?.nome ?? "Prodotto"}</span>
                        <span className="block text-xs text-muted-foreground tabular-nums">
                          {cartoni > 0 ? `${formatNumberIT(cartoni)} ct · ` : ""}
                          {formatNumberIT(pezzi)} pz{r.is_omaggio ? " · omaggio" : ""}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="space-y-2">
            <Label htmlFor="stralcio-note">Note (opzionale)</Label>
            <Textarea
              id="stralcio-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Es: arriva con il carico della prossima settimana"
              rows={2}
            />
          </div>

          {dalEsistente && (
            <p className="text-xs text-muted-foreground">
              In stralcio dal {format(parseLocalDate(dalEsistente) ?? new Date(dalEsistente), "dd/MM/yyyy")}
            </p>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          {giaAStralcio.length > 0 && (
            <Button variant="outline" onClick={handlePartita} disabled={pending} className="gap-2 sm:mr-auto">
              <Truck className="h-4 w-4" />
              Merce partita
            </Button>
          )}
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={pending}>Annulla</Button>
          <Button variant="warning" onClick={handleSalva} disabled={pending || isLoading || isError}>
            {scelte.size > 0 ? `Salva stralcio (${scelte.size})` : "Salva"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
