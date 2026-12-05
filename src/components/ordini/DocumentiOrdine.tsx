import { useEffect, useRef, useState } from "react";
import { FileText, Upload, Loader2, Trash2, Download, FileX2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useDocumenti, useUploadDocumento, useDeleteDocumento, getDocumentoSignedUrl, TIPO_LABEL, type Documento } from "@/hooks/useDocumenti";
import { useSetOrdineVerificatoConferma } from "@/hooks/useOrdiniConferme";
import { OrderPdfPreview } from "@/components/ordini/OrderPdfPreview";
import { toast } from "sonner";

const data = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : null);
const daEmail = (d: Documento) => (d.tags ?? []).includes("da-email");
const ePdf = (d: Documento) => d.mime_type === "application/pdf" || /\.pdf$/i.test(d.nome_file);
const eImmagine = (d: Documento) => (d.mime_type ?? "").startsWith("image/") || /\.(png|jpe?g|webp|heic)$/i.test(d.nome_file);

/** Conferme e proforma prima, poi il resto; dentro ogni gruppo il più recente in alto. */
function ordina(docs: Documento[]) {
  return [...docs].sort((a, b) => Number(b.tipo === "conferma_ordine") - Number(a.tipo === "conferma_ordine") || b.created_at.localeCompare(a.created_at));
}

type Anteprima = { doc: Documento; url: string; blob: Blob | null };

/**
 * Documenti collegati all'ordine: quelli dell'azienda (conferma, proforma, fatture)
 * e l'ordine originale del cliente. Si aprono in app con un tocco.
 * Con `gestisci` si può caricare la conferma (l'ordine diventa verificato) o toglierla.
 */
export function DocumentiOrdine({ ordineId, gestisci = false }: { ordineId: string; gestisci?: boolean }) {
  const q = useDocumenti("ordine", ordineId);
  const upload = useUploadDocumento();
  const remove = useDeleteDocumento();
  const setVerificato = useSetOrdineVerificatoConferma();
  const [caricando, setCaricando] = useState(false);
  const [apertura, setApertura] = useState<string | null>(null);
  const [anteprima, setAnteprima] = useState<Anteprima | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => () => { if (anteprima) URL.revokeObjectURL(anteprima.url); }, [anteprima]);

  const docs = ordina(q.data ?? []);
  const azienda = docs.filter((d) => d.tipo !== "ordine_originale");
  const cliente = docs.filter((d) => d.tipo === "ordine_originale");
  const conferme = docs.filter((d) => d.tipo === "conferma_ordine");
  const occupato = caricando || upload.isPending || remove.isPending || setVerificato.isPending;

  const apri = async (d: Documento) => {
    setApertura(d.id);
    try {
      const url = await getDocumentoSignedUrl(d.storage_path);
      const blob = ePdf(d) ? await (await fetch(url)).blob() : null;
      setAnteprima({ doc: d, url, blob });
    } catch {
      toast.error("Documento non disponibile. Controlla la connessione e riprova.");
    } finally {
      setApertura(null);
    }
  };

  const scarica = (a: Anteprima) => {
    const link = document.createElement("a");
    link.href = a.url;
    link.download = a.doc.nome_file;
    link.click();
  };

  const carica = async (file: File | null) => {
    if (!file) return;
    setCaricando(true);
    try {
      await upload.mutateAsync({ file, entita: "ordine", entita_id: ordineId, tipo: "conferma_ordine" });
      await setVerificato.mutateAsync({ ordine_id: ordineId, verificato: true });
    } finally {
      setCaricando(false);
      if (input.current) input.current.value = "";
    }
  };

  const togli = async (d: Documento) => {
    await remove.mutateAsync(d);
    // Verifica tolta solo se non resta nessun'altra conferma dell'azienda.
    if (!conferme.some((c) => c.id !== d.id)) await setVerificato.mutateAsync({ ordine_id: ordineId, verificato: false });
  };

  const riga = (d: Documento) => {
    const meta = [TIPO_LABEL[d.tipo] ?? d.tipo, daEmail(d) ? "da email" : null, data(d.data_documento ?? d.created_at)].filter(Boolean).join(" · ");
    return (
      <li key={d.id} className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => apri(d)}
          disabled={apertura !== null}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {apertura === d.id ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" /> : <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{d.titolo || d.nome_file}</span>
            <span className="block truncate text-xs text-muted-foreground">{meta}</span>
          </span>
        </button>
        {gestisci && d.tipo === "conferma_ordine" && (
          <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-destructive hover:text-destructive" onClick={() => togli(d)} disabled={occupato} aria-label={`Rimuovi ${d.nome_file}`}>
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </li>
    );
  };

  if (q.isLoading) {
    return <div className="space-y-2"><Skeleton className="h-14 w-full rounded-lg" /><Skeleton className="h-14 w-full rounded-lg" /></div>;
  }
  if (q.isError) {
    return (
      <div role="alert" className="space-y-2 text-sm">
        <p>Documenti non caricati. Controlla la connessione.</p>
        <Button variant="outline" className="h-11" onClick={() => q.refetch()}>Riprova</Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {azienda.length === 0 && !gestisci && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><FileX2 className="h-4 w-4" />Nessun documento dell'azienda per questo ordine.</p>
      )}
      {azienda.length > 0 && <ul className="space-y-2">{azienda.map(riga)}</ul>}
      {cliente.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">Dal cliente</p>
          <ul className="space-y-2">{cliente.map(riga)}</ul>
        </div>
      )}
      {gestisci && (
        <label className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed p-3 text-sm font-medium transition-colors hover:bg-muted/50">
          {occupato ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : <Upload className="h-4 w-4 text-muted-foreground" />}
          {occupato ? "Caricamento…" : "Carica la conferma dell'azienda"}
          <input ref={input} type="file" accept=".pdf,.xlsx,.xls,image/*" className="hidden" disabled={occupato} onChange={(e) => carica(e.target.files?.[0] ?? null)} />
        </label>
      )}

      <Dialog open={!!anteprima} onOpenChange={(v) => !v && setAnteprima(null)}>
        <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="truncate pr-8">{anteprima?.doc.titolo || anteprima?.doc.nome_file}</DialogTitle>
            <DialogDescription className="truncate">{anteprima ? [TIPO_LABEL[anteprima.doc.tipo], anteprima.doc.nome_file].join(" · ") : ""}</DialogDescription>
          </DialogHeader>
          {anteprima?.blob ? (
            <OrderPdfPreview file={anteprima.blob} />
          ) : anteprima && eImmagine(anteprima.doc) ? (
            <img src={anteprima.url} alt={anteprima.doc.nome_file} className="max-h-[70dvh] w-full object-contain" />
          ) : (
            <p className="text-sm text-muted-foreground">Anteprima non disponibile per questo formato: scaricalo per aprirlo.</p>
          )}
          {anteprima && (
            <Button variant="outline" className="h-11 w-full gap-2" onClick={() => scarica(anteprima)}>
              <Download className="h-4 w-4" />Scarica
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
