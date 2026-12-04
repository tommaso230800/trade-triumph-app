import { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { subYears } from "date-fns";
import { AlertTriangle, FileUp, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { cn } from "@/lib/utils";
import { formatEuro } from "@/lib/format";
import { parseLocalDate, toLocalISODate } from "@/lib/periodRange";
import { useClienti } from "@/hooks/useClienti";
import { useSalvaStatistiche, type NuovaStatistica } from "@/hooks/useStatisticheEsterne";
import { abbinaCliente, inizioAnno, leggiImporto, periodoSovrapposto, type StatisticaEsterna } from "@/lib/statisticheEsterne";
import { dataBreve } from "./formatStatistiche";
import { cancellaBozza, leggiBozza, salvaBozza } from "./bozzeStatistiche";

type RigaAI = {
  cliente_nome?: string | null;
  citta?: string | null;
  partita_iva?: string | null;
  codice_cliente?: string | null;
  fatturato?: number | string | null;
  fatturato_anno_precedente?: number | string | null;
};
type RispostaAI = { periodo_dal?: string | null; periodo_al?: string | null; righe?: RigaAI[]; note?: string | null };

type RigaRevisione = {
  key: string;
  nomeDoc: string;
  citta: string | null;
  fatturato: string;
  precedente: number | null;
  clienteId: string;
  sicurezza: "esatto" | "probabile" | "nessuno" | "scelto";
  includi: boolean;
};

const isoValida = (v: unknown): string | null =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && parseLocalDate(v) ? v : null;
const soloCifre = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

/** Importazione da PDF o Excel: l'AI legge il file, l'app abbina i clienti,
 *  tu controlli e correggi tutto prima di salvare. Nessun ordine creato. */
export function StatisticheImportDialog({
  open,
  onOpenChange,
  azienda,
  statistiche,
  initialFile,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  azienda: { id: string; nome: string };
  statistiche: StatisticaEsterna[];
  /** File già scelto (es. allegato di un'email): la lettura parte all'apertura. */
  initialFile?: File | null;
}) {
  const oggi = toLocalISODate(new Date());
  const { data: clienti } = useClienti();
  const salva = useSalvaStatistiche();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fase, setFase] = useState<"file" | "lettura" | "revisione">("file");
  const [errore, setErrore] = useState<string | null>(null);
  const [fonte, setFonte] = useState<"pdf" | "excel">("pdf");
  const [nomeFile, setNomeFile] = useState("");
  const [dal, setDal] = useState(inizioAnno(oggi));
  const [al, setAl] = useState(oggi);
  const [dateTrovate, setDateTrovate] = useState(true);
  const [notaAI, setNotaAI] = useState<string | null>(null);
  const [righe, setRighe] = useState<RigaRevisione[]>([]);
  const [anchePrecedente, setAnchePrecedente] = useState(true);

  type BozzaImport = { dal: string; al: string; fonte: "pdf" | "excel"; nomeFile: string; notaAI: string | null; dateTrovate: boolean; anchePrecedente: boolean; righe: RigaRevisione[] };

  useEffect(() => {
    if (!open) {
      setFase("file");
      setErrore(null);
      setRighe([]);
      setNotaAI(null);
      return;
    }
    // Revisione lasciata a metà o non salvata: si riprende da dove eri.
    const b = leggiBozza<BozzaImport>("import", azienda.id);
    if (b && b.righe.length > 0) {
      setDal(b.dal);
      setAl(b.al);
      setFonte(b.fonte);
      setNomeFile(b.nomeFile);
      setNotaAI(b.notaAI);
      setDateTrovate(b.dateTrovate);
      setAnchePrecedente(b.anchePrecedente);
      setRighe(b.righe);
      setFase("revisione");
      toast.info("Ripresa la revisione non ancora salvata");
    }
  }, [open, azienda.id]);

  useEffect(() => {
    if (open && fase === "revisione" && righe.length > 0) {
      salvaBozza<BozzaImport>("import", azienda.id, { dal, al, fonte, nomeFile, notaAI, dateTrovate, anchePrecedente, righe });
    }
  }, [open, fase, dal, al, fonte, nomeFile, notaAI, dateTrovate, anchePrecedente, righe, azienda.id]);

  const opzioniClienti = useMemo(
    () => [
      { value: "", label: "Non importare" },
      ...(clienti ?? []).map((c) => ({ value: c.id, label: c.citta ? `${c.nome} · ${c.citta}` : c.nome, searchTerms: [c.partita_iva ?? ""] })),
    ],
    [clienti],
  );

  const avviatoDaIniziale = useRef<File | null>(null);
  useEffect(() => {
    if (!open || !initialFile || avviatoDaIniziale.current === initialFile || fase !== "file") return;
    avviatoDaIniziale.current = initialFile;
    void leggiFile(initialFile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFile, fase]);

  const leggiFile = async (file: File) => {
    setErrore(null);
    setNomeFile(file.name);
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    setFonte(isPdf ? "pdf" : "excel");
    if (file.size > 15 * 1024 * 1024) return setErrore("File troppo grande (massimo 15 MB).");
    setFase("lettura");
    try {
      let body: Record<string, string>;
      if (isPdf) {
        const pdfBase64 = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
          r.onerror = () => reject(new Error("File non leggibile"));
          r.readAsDataURL(file);
        });
        body = { pdfBase64, aziendaNome: azienda.nome };
      } else {
        const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
        const parti = wb.SheetNames.map((n) => {
          const csv = XLSX.utils.sheet_to_csv(wb.Sheets[n], { FS: " | ", blankrows: false });
          return csv.trim() ? `### Foglio: ${n}\n${csv}` : "";
        }).filter(Boolean);
        if (parti.length === 0) throw new Error("Il file è vuoto.");
        body = { sheetText: parti.join("\n\n"), aziendaNome: azienda.nome };
      }
      const { data, error } = await supabase.functions.invoke("parse-statistiche", { body });
      if (error) throw new Error("Lettura non riuscita: controlla la connessione e riprova.");
      if (!data?.success) throw new Error(data?.error || "Non sono riuscito a leggere le statistiche.");
      prepara(data.data as RispostaAI);
    } catch (e) {
      setFase("file");
      setErrore(e instanceof Error ? e.message : "Lettura non riuscita.");
    }
  };

  const prepara = (r: RispostaAI) => {
    const al0 = isoValida(r.periodo_al);
    const dal0 = isoValida(r.periodo_dal);
    const fine = al0 && al0 <= oggi ? al0 : oggi;
    setAl(fine);
    setDal(dal0 && dal0 <= fine ? dal0 : inizioAnno(fine));
    setDateTrovate(!!al0);
    setNotaAI(r.note?.trim() || null);
    const elenco = (clienti ?? []).map((c) => ({ id: c.id, nome: c.nome, citta: c.citta, piva: soloCifre(c.partita_iva) }));
    const out: RigaRevisione[] = (r.righe ?? [])
      .filter((x) => (x.cliente_nome ?? "").trim())
      .map((x, i) => {
        const piva = soloCifre(x.partita_iva);
        const perPiva = piva.length >= 11 ? elenco.find((c) => c.piva === piva) : undefined;
        const esito = perPiva
          ? { cliente: perPiva, sicurezza: "esatto" as const }
          : abbinaCliente(x.cliente_nome!, elenco, x.citta);
        const fatt = leggiImporto(x.fatturato ?? null);
        return {
          key: `${i}-${x.cliente_nome}`,
          nomeDoc: x.cliente_nome!.trim(),
          citta: x.citta?.trim() || null,
          fatturato: fatt == null ? "" : fatt.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
          precedente: leggiImporto(x.fatturato_anno_precedente ?? null),
          clienteId: esito.cliente?.id ?? "",
          sicurezza: esito.sicurezza,
          includi: !!esito.cliente && fatt != null,
        };
      });
    setRighe(out);
    setFase("revisione");
    if (out.length === 0) setErrore("Nel file non ho trovato fatturati per cliente. Puoi inserirli a mano.");
  };

  const aggiorna = (key: string, campi: Partial<RigaRevisione>) =>
    setRighe((prev) => prev.map((r) => (r.key === key ? { ...r, ...campi } : r)));

  const incluse = righe.filter((r) => r.includi);
  const doppioni = useMemo(() => {
    const visti = new Map<string, number>();
    incluse.forEach((r) => r.clienteId && visti.set(r.clienteId, (visti.get(r.clienteId) ?? 0) + 1));
    return new Set([...visti.entries()].filter(([, n]) => n > 1).map(([id]) => id));
  }, [incluse]);
  const daVerificare = incluse.filter((r) => r.sicurezza === "probabile").length;
  const nonAbbinate = righe.filter((r) => !r.clienteId).length;
  const totale = incluse.reduce((t, r) => t + (leggiImporto(r.fatturato) ?? 0), 0);
  const conPrecedente = incluse.some((r) => r.precedente != null && r.precedente > 0);

  const conferma = async () => {
    if (!dal || !al || al < dal) return toast.error("Controlla le date del periodo.");
    if (al > oggi) return toast.error("La data «fino al» non può essere nel futuro.");
    if (incluse.length === 0) return toast.error("Nessuna riga da importare.");
    if (doppioni.size > 0) return toast.error("Lo stesso cliente è abbinato a più righe: correggi gli abbinamenti evidenziati.");
    const importId = crypto.randomUUID();
    const nuove: NuovaStatistica[] = [];
    for (const r of incluse) {
      const n = leggiImporto(r.fatturato);
      if (!r.clienteId) return toast.error(`Scegli il cliente per «${r.nomeDoc}» o escludilo.`);
      if (n == null || n < 0) return toast.error(`Fatturato non valido per «${r.nomeDoc}».`);
      if (periodoSovrapposto(statistiche, r.clienteId, azienda.id, dal, al)) {
        return toast.error(`«${r.nomeDoc}» ha già statistiche con un'altra data di inizio: allinea la data «dal».`);
      }
      nuove.push({
        azienda_id: azienda.id,
        cliente_id: r.clienteId,
        periodo_dal: dal,
        periodo_al: al,
        fatturato: Math.round(n * 100) / 100,
        fonte,
        import_id: importId,
        nome_cliente_documento: r.nomeDoc,
        note: nomeFile ? `File: ${nomeFile}` : null,
      });
      if (anchePrecedente && r.precedente != null && r.precedente > 0) {
        const pDal = toLocalISODate(subYears(parseLocalDate(dal)!, 1));
        const pAl = toLocalISODate(subYears(parseLocalDate(al)!, 1));
        if (!periodoSovrapposto(statistiche, r.clienteId, azienda.id, pDal, pAl)) {
          nuove.push({
            azienda_id: azienda.id,
            cliente_id: r.clienteId,
            periodo_dal: pDal,
            periodo_al: pAl,
            fatturato: Math.round(r.precedente * 100) / 100,
            fonte,
            import_id: importId,
            nome_cliente_documento: r.nomeDoc,
            note: nomeFile ? `File: ${nomeFile} (anno precedente)` : "Anno precedente",
          });
        }
      }
    }
    try {
      await salva.mutateAsync(nuove);
    } catch {
      return; // messaggio già mostrato; i dati restano nella finestra e nella bozza
    }
    cancellaBozza("import", azienda.id);
    toast.success(`Importate le statistiche di ${incluse.length} ${incluse.length === 1 ? "cliente" : "clienti"}`);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92dvh] w-full max-w-3xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b px-4 py-4 text-left sm:px-6">
          <DialogTitle>Importa statistiche · {azienda.nome}</DialogTitle>
          <DialogDescription>PDF o Excel dell'azienda. L'AI li legge, tu controlli prima di salvare. Non crea ordini.</DialogDescription>
        </DialogHeader>

        {fase === "file" && (
          <div className="space-y-4 p-4 sm:p-6">
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.xlsx,.xls,.csv,application/pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void leggiFile(f);
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex min-h-40 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-6 text-center transition-colors duration-150 hover:bg-muted/40"
            >
              <FileUp className="h-6 w-6 text-muted-foreground" />
              <span className="text-sm font-medium">Scegli il file delle statistiche</span>
              <span className="text-xs text-muted-foreground">PDF, Excel o CSV · massimo 15 MB</span>
            </button>
            {errore && (
              <p className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {errore}
              </p>
            )}
          </div>
        )}

        {fase === "lettura" && (
          <div className="space-y-3 p-4 sm:p-6" aria-live="polite">
            <p className="text-sm text-muted-foreground">Sto leggendo «{nomeFile}»…</p>
            <Skeleton className="h-11 w-full" />
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16 w-full" />)}
          </div>
        )}

        {fase === "revisione" && (
          <>
            <div className="space-y-3 border-b px-4 py-3 sm:px-6">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Fatturato dal</Label>
                  <Input type="date" className="h-11" value={dal} max={al} onChange={(e) => e.target.value && setDal(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">fino al</Label>
                  <Input type="date" className="h-11" value={al} min={dal} max={oggi} onChange={(e) => e.target.value && setAl(e.target.value)} />
                </div>
              </div>
              {!dateTrovate && <p className="text-xs text-warning">Nel file non ho trovato la data di aggiornamento: controlla «fino al».</p>}
              {notaAI && <p className="text-xs text-muted-foreground">Nota della lettura: {notaAI}</p>}
              <p className="text-xs text-muted-foreground">
                {righe.length} righe lette · {incluse.length} da importare
                {daVerificare > 0 && <span className="text-warning"> · {daVerificare} abbinamenti da verificare</span>}
                {nonAbbinate > 0 && <span> · {nonAbbinate} senza cliente</span>}
              </p>
            </div>

            <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3 sm:px-6">
              {righe.map((r) => {
                const doppio = r.includi && doppioni.has(r.clienteId);
                return (
                  <li
                    key={r.key}
                    className={cn(
                      "rounded-xl border p-3",
                      !r.includi && "opacity-60",
                      doppio ? "border-destructive" : r.includi && r.sicurezza === "probabile" ? "border-warning" : "",
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <Checkbox
                        className="mt-1 h-5 w-5"
                        checked={r.includi}
                        disabled={!r.clienteId}
                        onCheckedChange={(v) => aggiorna(r.key, { includi: !!v })}
                        aria-label={`Importa ${r.nomeDoc}`}
                      />
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="min-w-0 break-words text-sm font-medium">
                            {r.nomeDoc}
                            {r.citta && <span className="font-normal text-muted-foreground"> · {r.citta}</span>}
                          </p>
                          {r.precedente != null && r.precedente > 0 && (
                            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">anno prec. {formatEuro(r.precedente)}</span>
                          )}
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_9rem]">
                          <SearchableSelect
                            options={opzioniClienti}
                            value={r.clienteId}
                            onValueChange={(v) => aggiorna(r.key, { clienteId: v, sicurezza: v ? "scelto" : "nessuno", includi: !!v && leggiImporto(r.fatturato) != null })}
                            placeholder="Scegli il cliente"
                            searchPlaceholder="Cerca cliente…"
                            emptyMessage="Nessun cliente"
                          />
                          <div className="relative">
                            <Input
                              inputMode="decimal"
                              className="h-11 pr-7 text-right tabular-nums"
                              value={r.fatturato}
                              onChange={(e) => aggiorna(r.key, { fatturato: e.target.value })}
                              aria-label={`Fatturato di ${r.nomeDoc}`}
                            />
                            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">€</span>
                          </div>
                        </div>
                        {doppio ? (
                          <p className="text-xs text-destructive">Questo cliente è abbinato anche a un'altra riga.</p>
                        ) : r.sicurezza === "probabile" && r.includi ? (
                          <p className="text-xs text-warning">Abbinamento probabile: verifica che sia il cliente giusto.</p>
                        ) : !r.clienteId ? (
                          <p className="text-xs text-muted-foreground">Nessun cliente corrispondente: sceglilo o lascia la riga esclusa.</p>
                        ) : null}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="space-y-2 border-t px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
              {conPrecedente && (
                <label className="flex min-h-11 items-center gap-3 text-sm">
                  <Checkbox className="h-5 w-5" checked={anchePrecedente} onCheckedChange={(v) => setAnchePrecedente(!!v)} />
                  Importa anche lo stesso periodo dell'anno prima ({dataBreve(toLocalISODate(subYears(parseLocalDate(dal) ?? new Date(), 1)))} → {dataBreve(toLocalISODate(subYears(parseLocalDate(al) ?? new Date(), 1)))})
                </label>
              )}
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">{incluse.length} {incluse.length === 1 ? "cliente" : "clienti"}</p>
                  <p className="text-base font-semibold tabular-nums">{formatEuro(totale)}</p>
                </div>
                <Button variant="outline" className="h-11 gap-2" onClick={() => { cancellaBozza("import", azienda.id); setRighe([]); setFase("file"); }}>
                  <RotateCcw className="h-4 w-4" /> <span className="max-[359px]:sr-only">Altro file</span>
                </Button>
                <Button className="h-11" onClick={conferma} disabled={salva.isPending || incluse.length === 0}>
                  Salva
                </Button>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
