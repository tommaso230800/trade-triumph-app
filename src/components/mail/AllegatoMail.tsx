import { useEffect, useState } from "react";
import { Download, FileText, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { OrderPdfPreview } from "@/components/ordini/OrderPdfPreview";
import { scaricaAllegatoMail } from "@/hooks/useMail";
import type { AllegatoMail } from "@/lib/mail";

const kb = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString("it-IT", { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(n / 1000)).toLocaleString("it-IT")} kB`);
const TIPO_DOC: Record<string, string> = { conferma: "Conferma", proforma: "Proforma", ordine: "Ordine", listino: "Listino", fattura: "Fattura" };

const ePdf = (a: Pick<AllegatoMail, "mime" | "nome">) => a.mime === "application/pdf" || /\.pdf$/i.test(a.nome);
const eImmagine = (a: Pick<AllegatoMail, "mime">) => /^image\/(png|jpeg|gif|webp)$/i.test(a.mime);

/** Riga di un allegato: nome, cosa ha letto il bot (tipo, numero, data) e se è leggibile. */
export function RigaAllegato({ a, onApri, attivo }: { a: AllegatoMail; onApri: () => void; attivo?: boolean }) {
  const meta = [a.tipo ? (TIPO_DOC[a.tipo] ?? a.tipo) : null, a.numero ? `n. ${a.numero}` : null, a.data ? a.data.split("-").reverse().join("/") : null, kb(a.dimensione)].filter(Boolean).join(" · ");
  return (
    <button
      type="button"
      onClick={onApri}
      aria-pressed={attivo}
      className="flex min-h-11 w-full min-w-0 items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-primary"
    >
      <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{a.nome}</span>
        <span className="block truncate text-xs text-muted-foreground">{meta}</span>
        {!a.leggibile && <span className="block text-xs text-warning">Il bot non è riuscito a leggerlo{a.motivo ? `: ${a.motivo}` : ""}</span>}
      </span>
    </button>
  );
}

/** Anteprima in app di un allegato della mail (PDF e immagini); gli altri formati si scaricano. */
export function AnteprimaAllegato({ mailId, a }: { mailId: string; a: AllegatoMail }) {
  const [stato, setStato] = useState<{ blob: Blob; url: string } | "caricamento" | "errore">("caricamento");
  const [tentativo, setTentativo] = useState(0);

  useEffect(() => {
    let annullato = false;
    let url: string | null = null;
    setStato("caricamento");
    scaricaAllegatoMail(mailId, a.indice)
      .then((blob) => {
        if (annullato) return;
        url = URL.createObjectURL(blob);
        setStato({ blob, url });
      })
      .catch(() => !annullato && setStato("errore"));
    return () => {
      annullato = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [mailId, a.indice, tentativo]);

  if (stato === "caricamento") return <Skeleton className="h-64 w-full rounded-lg" />;
  if (stato === "errore") {
    return (
      <div role="alert" className="space-y-2 text-sm">
        <p>Allegato non caricato. Controlla la connessione.</p>
        <Button variant="outline" className="h-11 gap-2" onClick={() => setTentativo((t) => t + 1)}><RefreshCw className="h-4 w-4" />Riprova</Button>
      </div>
    );
  }
  const scarica = () => {
    const link = document.createElement("a");
    link.href = stato.url;
    link.download = a.nome;
    link.click();
  };
  return (
    <div className="space-y-2">
      {ePdf(a) ? (
        <OrderPdfPreview file={stato.blob} />
      ) : eImmagine(a) ? (
        <img src={stato.url} alt={a.nome} className="max-h-[70dvh] w-full rounded-lg object-contain" />
      ) : (
        <p className="text-sm text-muted-foreground">Anteprima non disponibile per questo formato: scaricalo per aprirlo.</p>
      )}
      <Button variant="outline" className="h-11 w-full gap-2" onClick={scarica}><Download className="h-4 w-4" />Scarica</Button>
    </div>
  );
}

export function CaricamentoInline({ testo }: { testo: string }) {
  return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />{testo}</p>;
}
