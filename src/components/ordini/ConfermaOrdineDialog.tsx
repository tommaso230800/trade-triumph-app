import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DocumentiOrdine } from "@/components/ordini/DocumentiOrdine";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  ordineId: string | null;
  ordineCodice?: string;
}

/** Documenti dell'azienda sull'ordine: conferme e proforma (anche arrivate per email), con anteprima e caricamento. */
export function ConfermaOrdineDialog({ open, onOpenChange, ordineId, ordineCodice }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Documenti azienda {ordineCodice}</DialogTitle>
          <DialogDescription>
            Conferma o proforma dell'azienda: caricandola, l'ordine diventa verificato.
          </DialogDescription>
        </DialogHeader>
        {ordineId && <DocumentiOrdine ordineId={ordineId} gestisci />}
      </DialogContent>
    </Dialog>
  );
}
