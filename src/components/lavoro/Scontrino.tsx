import { lazy, Suspense, useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getDocumentoSignedUrl } from "@/hooks/useDocumenti";
const OrderPdfPreview = lazy(() =>
  import("@/components/ordini/OrderPdfPreview").then((m) => ({ default: m.OrderPdfPreview })),
);
type Aperto = { url: string; nome: string; pdf: Blob | null; immagine: boolean };

/** Scontrino o fattura di una spesa, mostrato dentro la pagina: su iPhone le nuove finestre si bloccano. */
export function Scontrino({ id }: { id: string }) {
  const [doc, set] = useState<Aperto | null>(null),
    [busy, B] = useState(false);
  useEffect(() => () => void (doc && URL.revokeObjectURL(doc.url)), [doc]);
  const apri = async () => {
    B(true);
    try {
      const { data, error } = await supabase
        .from("documenti")
        .select("storage_path,nome_file,mime_type")
        .eq("id", id)
        .single();
      if (error) throw error;
      const url = await getDocumentoSignedUrl(data.storage_path),
        pdf = data.mime_type === "application/pdf" || /\.pdf$/i.test(data.nome_file);
      set({
        url,
        nome: data.nome_file,
        pdf: pdf ? await (await fetch(url)).blob() : null,
        immagine: !!data.mime_type?.startsWith("image/") || /\.(png|jpe?g|webp|heic)$/i.test(data.nome_file),
      });
    } catch {
      toast.error("Scontrino non disponibile. Controlla la connessione e riprova.");
    } finally {
      B(false);
    }
  };
  return (
    <>
      <button type="button" className="action" disabled={busy} onClick={() => (doc ? set(null) : void apri())}>
        {busy ? "Apro…" : doc ? "Nascondi scontrino" : "Mostra scontrino"}
      </button>
      {doc && (
        <div className="w-full">
          {doc.pdf ? (
            <Suspense fallback={<p role="status">Apro il documento…</p>}>
              <OrderPdfPreview file={doc.pdf} />
            </Suspense>
          ) : doc.immagine ? (
            <img src={doc.url} alt={doc.nome} className="max-h-[70dvh] w-full rounded-lg object-contain" />
          ) : (
            <a className="action" href={doc.url} download={doc.nome}>
              Scarica {doc.nome}
            </a>
          )}
        </div>
      )}
    </>
  );
}
