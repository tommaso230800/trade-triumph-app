import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ArrowUpRight, CircleCheck, CircleAlert, Archive, Download, FileText, Loader2, MailOpen, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { OrderPdfPreview } from "@/components/ordini/OrderPdfPreview";
import { getDocumentoSignedUrl, TIPO_LABEL, type DocumentoTipo } from "@/hooks/useDocumenti";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

/** Riga restituita da public.documenti_email_scheda (migrazione 0058). */
export type DocumentoEmail = {
  id: string;
  tipo: string;
  numero_documento: string | null;
  data_documento: string | null;
  nome_file: string;
  titolo: string | null;
  storage_path: string;
  mime_type: string | null;
  stato: "collegato" | "da_verificare" | "da_abbinare" | "archiviato";
  versione_di: string | null;
  created_at: string;
  cliente_id: string | null;
  cliente_nome: string | null;
  azienda_id: string | null;
  azienda_nome: string | null;
  ordine_id: string | null;
  ordine_codice: string | null;
  totale: number;
};

const PAGINA = 30;

const STATO: Record<DocumentoEmail["stato"], { label: string; cls: string }> = {
  collegato: { label: "Sull'ordine", cls: "bg-success/10 text-success" },
  da_abbinare: { label: "Da abbinare", cls: "bg-warning/10 text-warning" },
  da_verificare: { label: "Da verificare", cls: "bg-warning/10 text-warning" },
  archiviato: { label: "Archiviato", cls: "bg-muted text-muted-foreground" },
};

const dataIt = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : null);
const tipoLabel = (t: string) => TIPO_LABEL[t as DocumentoTipo] ?? t;
const ePdf = (d: DocumentoEmail) => d.mime_type === "application/pdf" || /\.pdf$/i.test(d.nome_file);
const eImmagine = (d: DocumentoEmail) => (d.mime_type ?? "").startsWith("image/") || /\.(png|jpe?g|webp|heic)$/i.test(d.nome_file);

/** Documenti arrivati per email di un cliente o di un'azienda: filtrati, deduplicati e paginati nel database. */
export function useDocumentiEmailScheda(filtro: { clienteId?: string; aziendaId?: string }) {
  const { clienteId, aziendaId } = filtro;
  return useInfiniteQuery({
    queryKey: ["documenti-email-scheda", clienteId ?? null, aziendaId ?? null],
    enabled: !!(clienteId || aziendaId),
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      // Funzione nuova (0058): il client generato non la conosce ancora.
      const { data, error } = await (supabase.rpc as unknown as (
        fn: string,
        args: Record<string, unknown>,
      ) => Promise<{ data: DocumentoEmail[] | null; error: { code?: string; message: string } | null }>)(
        "documenti_email_scheda",
        { p_cliente: clienteId ?? null, p_azienda: aziendaId ?? null, p_limite: PAGINA, p_offset: pageParam },
      );
      if (error) throw error;
      return { righe: data ?? [], offset: pageParam as number };
    },
    getNextPageParam: (ultima) => {
      const totale = Number(ultima.righe[0]?.totale ?? 0);
      const prossimo = ultima.offset + PAGINA;
      return ultima.righe.length === PAGINA && prossimo < totale ? prossimo : undefined;
    },
  });
}

type Anteprima = { doc: DocumentoEmail; url: string; blob: Blob | null };

/**
 * Sezione "Documenti da email" della scheda cliente o azienda: conferme,
 * proforma, fatture, listini arrivati per posta. Ogni documento una sola volta,
 * con tipo, numero, data, cliente, mandante, ordine e stato; anteprima e
 * download privati (il file passa dall'accesso autenticato).
 */
export function DocumentiEmail({ clienteId, aziendaId }: { clienteId?: string; aziendaId?: string }) {
  const q = useDocumentiEmailScheda({ clienteId, aziendaId });
  const [cerca, setCerca] = useState("");
  const [apertura, setApertura] = useState<string | null>(null);
  const [anteprima, setAnteprima] = useState<Anteprima | null>(null);
  useEffect(() => () => { if (anteprima?.url.startsWith("blob:")) URL.revokeObjectURL(anteprima.url); }, [anteprima]);

  const righe = q.data?.pages.flatMap((p) => p.righe) ?? [];
  const testo = cerca.trim().toLocaleLowerCase("it");
  const visibili = !testo ? righe : righe.filter(d => [
    d.nome_file, d.titolo, d.numero_documento, d.ordine_codice, d.cliente_nome, d.azienda_nome,
    tipoLabel(d.tipo), dataIt(d.data_documento), STATO[d.stato]?.label,
  ].join(" ").toLocaleLowerCase("it").includes(testo));
  const totale = Number(q.data?.pages[0]?.righe[0]?.totale ?? 0);

  const apri = async (d: DocumentoEmail) => {
    setApertura(d.id);
    try {
      const url = await getDocumentoSignedUrl(d.storage_path);
      const response = ePdf(d) ? await fetch(url) : null;
      if (response && !response.ok) throw new Error("PDF non disponibile");
      const blob = response ? await response.blob() : null;
      setAnteprima({ doc: d, url, blob });
    } catch (e) {
      toast.error(e instanceof Error && /OneDrive/.test(e.message) ? e.message : "Documento non disponibile. Controlla la connessione e riprova.");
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

  if (q.isLoading) {
    return (
      <div className="space-y-2" aria-label="Caricamento documenti" role="status">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}
      </div>
    );
  }
  if (q.isError) {
    return (
      <div role="alert" className="space-y-2 text-sm">
        <p>Documenti da email non caricati. Controlla la connessione e riprova.</p>
        <Button variant="outline" className="h-11 gap-2" onClick={() => q.refetch()}><RefreshCw className="h-4 w-4" />Riprova</Button>
      </div>
    );
  }
  if (righe.length === 0) {
    return (
      <div className="flex flex-col items-start gap-2 py-4 text-sm">
        <MailOpen className="h-5 w-5 text-muted-foreground" />
        <p className="text-muted-foreground">Nessun documento arrivato per email. Conferme, proforma e listini letti dalla posta compaiono qui.</p>
        <Button asChild variant="outline" className="h-11 gap-2"><Link to="/mail">Apri Mail <ArrowUpRight className="h-4 w-4" /></Link></Button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground tabular-nums">{totale.toLocaleString("it-IT")} {totale === 1 ? "documento" : "documenti"}</p>
      <input type="search" aria-label="Cerca nei documenti caricati" placeholder="Cerca nei documenti caricati"
        value={cerca} onChange={e => setCerca(e.target.value)}
        className="min-h-11 w-full rounded-xl border bg-background px-3 text-base" />
      {testo && <p role="status" className="text-sm">{visibili.length} risultati su {righe.length} documenti caricati</p>}
      <ul className="space-y-2">
        {visibili.map((d) => {
          const controparte = clienteId ? d.azienda_nome : d.cliente_nome;
          const meta = [dataIt(d.data_documento ?? d.created_at), controparte, d.ordine_codice].filter(Boolean).join(" · ");
          const Icon = d.stato === "collegato" ? CircleCheck : d.stato === "archiviato" ? Archive : CircleAlert;
          const stato = STATO[d.stato] ?? STATO.archiviato;
          return (
            <li key={d.id}>
              <button
                type="button"
                onClick={() => apri(d)}
                disabled={apertura !== null}
                className="flex min-h-11 w-full min-w-0 items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {apertura === d.id ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" /> : <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {tipoLabel(d.tipo)}{d.numero_documento ? ` ${d.numero_documento}` : ""}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">{meta || d.nome_file}</span>
                </span>
                <span className={cn("inline-flex items-center gap-1 shrink-0 rounded-full px-2 py-0.5 text-xs font-medium", stato.cls)}><Icon aria-hidden className="size-3" />{stato.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {q.hasNextPage && (
        <Button variant="outline" className="h-11 w-full" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
          {q.isFetchingNextPage ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Mostra altri
        </Button>
      )}

      <Dialog open={!!anteprima} onOpenChange={(v) => !v && setAnteprima(null)}>
        <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
          {anteprima && (
            <>
              <DialogHeader>
                <DialogTitle className="truncate pr-8">
                  {tipoLabel(anteprima.doc.tipo)}{anteprima.doc.numero_documento ? ` ${anteprima.doc.numero_documento}` : ""}
                </DialogTitle>
                <DialogDescription className="truncate">{anteprima.doc.nome_file}</DialogDescription>
              </DialogHeader>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                <div><dt className="text-xs text-muted-foreground">Data</dt><dd className="tabular-nums">{dataIt(anteprima.doc.data_documento) ?? "N/D"}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Stato</dt><dd>{(STATO[anteprima.doc.stato] ?? STATO.archiviato).label}</dd></div>
                <div className="min-w-0"><dt className="text-xs text-muted-foreground">Cliente</dt><dd className="break-words">{anteprima.doc.cliente_id ? <Link className="text-primary underline-offset-2 hover:underline" to={`/clienti/${anteprima.doc.cliente_id}`}>{anteprima.doc.cliente_nome ?? "Cliente"}</Link> : "N/D"}</dd></div>
                <div className="min-w-0"><dt className="text-xs text-muted-foreground">Mandante</dt><dd className="break-words">{anteprima.doc.azienda_id ? <Link className="text-primary underline-offset-2 hover:underline" to={`/aziende/${anteprima.doc.azienda_id}`}>{anteprima.doc.azienda_nome ?? "Azienda"}</Link> : "N/D"}</dd></div>
                <div className="col-span-2 min-w-0">
                  <dt className="text-xs text-muted-foreground">Ordine</dt>
                  <dd>
                    {anteprima.doc.ordine_id ? (
                      <Link className="text-primary underline-offset-2 hover:underline" to={`/ordini?ordine=${anteprima.doc.ordine_id}&storico=1`}>{anteprima.doc.ordine_codice ?? "Apri ordine"}</Link>
                    ) : (
                      <span>Non ancora abbinato · <Link className="text-primary underline-offset-2 hover:underline" to="/mail">abbina da Mail</Link></span>
                    )}
                  </dd>
                </div>
              </dl>
              {anteprima.blob ? (
                <OrderPdfPreview file={anteprima.blob} />
              ) : eImmagine(anteprima.doc) ? (
                <img src={anteprima.url} alt={anteprima.doc.nome_file} className="max-h-[70dvh] w-full object-contain" />
              ) : (
                <p className="text-sm text-muted-foreground">Anteprima non disponibile per questo formato: scaricalo per aprirlo.</p>
              )}
              <Button variant="outline" className="h-11 w-full gap-2" onClick={() => scarica(anteprima)}>
                <Download className="h-4 w-4" />Scarica
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
