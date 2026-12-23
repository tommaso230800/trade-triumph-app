import { useState } from "react";

/** Mostra la foto reale finché non è disponibile un modello completo. */
export function FotoProdotto3D({ url, nome }: { url?: string | null; nome: string }) {
  const [errore, setErrore] = useState(false);
  const [pronta, setPronta] = useState(false);
  if (!url || errore) return <div className="flex min-h-56 items-center justify-center rounded-xl border border-dashed border-border bg-muted/40 p-4 text-center text-sm text-muted-foreground" role="status">
    {errore ? "Foto non caricata. Chiudi e riapri per riprovare." : "Nessuna foto caricata per questo prodotto. Aggiungila nella scheda prodotto."}
  </div>;
  return <figure className="min-w-0 space-y-3">
    <div className="relative flex h-72 items-center justify-center overflow-hidden rounded-xl border border-border bg-card">
      {!pronta && <p className="absolute text-xs text-muted-foreground">Carico la foto…</p>}
      <img src={url} alt={`Foto caricata di ${nome}`} onLoad={() => setPronta(true)} onError={() => setErrore(true)}
        className="max-h-full max-w-full object-contain p-4" style={{ opacity: pronta ? 1 : 0 }} />
    </div>
    <figcaption className="text-xs text-muted-foreground">Foto originale caricata. Il modello completo a 360° richiede altre viste o un file 3D del prodotto: non ricostruiamo dettagli mancanti.</figcaption>
  </figure>;
}
