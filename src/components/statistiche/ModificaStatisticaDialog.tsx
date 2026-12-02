import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toLocalISODate } from "@/lib/periodRange";
import { useModificaStatistica } from "@/hooks/useStatisticheEsterne";
import { leggiImporto, type StatisticaEsterna } from "@/lib/statisticheEsterne";

/** Correzione di una singola statistica: date, fatturato e nota. */
export function ModificaStatisticaDialog({
  statistica,
  onClose,
  nomeCliente,
}: {
  statistica: StatisticaEsterna | null;
  onClose: () => void;
  nomeCliente?: string;
}) {
  const modifica = useModificaStatistica();
  const oggi = toLocalISODate(new Date());
  const [dal, setDal] = useState("");
  const [al, setAl] = useState("");
  const [importo, setImporto] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!statistica) return;
    setDal(statistica.periodo_dal);
    setAl(statistica.periodo_al);
    setImporto(String(statistica.fatturato).replace(".", ","));
    setNote(statistica.note ?? "");
  }, [statistica]);

  const salva = async () => {
    if (!statistica) return;
    const n = leggiImporto(importo);
    if (n == null || n < 0) return toast.error("Scrivi un fatturato valido.");
    if (!dal || !al || al < dal) return toast.error("Controlla le date.");
    if (al > oggi) return toast.error("La data «fino al» non può essere nel futuro.");
    try {
      await modifica.mutateAsync({ id: statistica.id, periodo_dal: dal, periodo_al: al, fatturato: Math.round(n * 100) / 100, note: note.trim() || null });
    } catch {
      return; // messaggio già mostrato; i dati restano nella finestra e nella bozza
    }
    toast.success("Statistica aggiornata");
    onClose();
  };

  return (
    <Dialog open={!!statistica} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Modifica statistica</DialogTitle>
          <DialogDescription>{nomeCliente ?? statistica?.nome_cliente_documento ?? ""}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Dal</Label>
              <Input type="date" className="h-11" value={dal} max={al} onChange={(e) => e.target.value && setDal(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Fino al</Label>
              <Input type="date" className="h-11" value={al} min={dal} max={oggi} onChange={(e) => e.target.value && setAl(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Fatturato progressivo (€)</Label>
            <Input inputMode="decimal" className="h-11 text-right tabular-nums" value={importo} onChange={(e) => setImporto(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Nota</Label>
            <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" className="h-11" onClick={onClose}>Annulla</Button>
          <Button className="h-11" onClick={salva} disabled={modifica.isPending}>Salva</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
