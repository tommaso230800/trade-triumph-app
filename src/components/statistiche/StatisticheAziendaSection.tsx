import { useMemo, useState } from "react";
import { BarChart3, ChevronDown, FileText, FileUp, Pencil, PenLine, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatEuro } from "@/lib/format";
import { useClienti } from "@/hooks/useClienti";
import { useAnnullaImportFatture, useCreaOrdiniDaFatture, useEliminaStatistiche, useRiattivaProgressivo, useRipristinaStatistiche, useStatisticheEsterne } from "@/hooks/useStatisticheEsterne";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { dataIt, formatCentesimi, centesimi } from "@/lib/fattureEsterne";
import { FattureImportDialog } from "./FattureImportDialog";
import { IMPORT_INCORPORATO } from "@/lib/fattureIncorporate";
import { FattureMensiliPanel } from "./FattureMensiliPanel";
import { gruppiStatistiche, type StatisticaEsterna } from "@/lib/statisticheEsterne";
import { StatisticheManualeDialog } from "./StatisticheManualeDialog";
import { StatisticheImportDialog } from "./StatisticheImportDialog";
import { ModificaStatisticaDialog } from "./ModificaStatisticaDialog";
import { dataBreve } from "./formatStatistiche";


const FONTE: Record<string, string> = { manuale: "a mano", pdf: "da PDF", excel: "da Excel" };

/**
 * Statistiche fornite dall'azienda: fatturato progressivo per cliente.
 * Inserimento a mano o da PDF/Excel letto con l'AI (sempre con revisione).
 * Non crea ordini: i valori entrano in statistiche e provvigioni come voci
 * "da statistiche".
 */
export function StatisticheAziendaSection({ azienda }: { azienda: { id: string; nome: string; provvigione_percentuale?: number | null } }) {
  const { data, isLoading, isError, refetch } = useStatisticheEsterne();
  const { data: clienti } = useClienti();
  const elimina = useEliminaStatistiche();
  const ripristina = useRipristinaStatistiche();
  const [manualeOpen, setManualeOpen] = useState(false);
  const [preselezione, setPreselezione] = useState<string[]>([]);
  const apriManuale = (clienti: string[] = []) => {
    setPreselezione(clienti);
    setManualeOpen(true);
  };
  const [importOpen, setImportOpen] = useState(false);
  const [fattureOpen, setFattureOpen] = useState(false);
  const [daAnnullare, setDaAnnullare] = useState<string | null>(null);
  const annullaImport = useAnnullaImportFatture();
  const creaOrdini = useCreaOrdiniDaFatture();
  const [confermaOrdini, setConfermaOrdini] = useState(false);
  const [avanzamento, setAvanzamento] = useState<{ fatti: number; totali: number } | null>(null);
  const riattiva = useRiattivaProgressivo();
  const [aperto, setAperto] = useState<string | null>(null);
  const [inModifica, setInModifica] = useState<StatisticaEsterna | null>(null);

  const nomeCliente = useMemo(() => new Map((clienti ?? []).map((c) => [c.id, c.nome])), [clienti]);
  const statAzienda = useMemo(() => (data?.statistiche ?? []).filter((s) => s.azienda_id === azienda.id), [data, azienda.id]);
  const vociAzienda = useMemo(() => (data?.voci ?? []).filter((v) => v.azienda_id === azienda.id), [data, azienda.id]);
  const fattureAzienda = useMemo(() => (data?.fatture ?? []).filter((f) => f.azienda_id === azienda.id), [data, azienda.id]);
  const senzaOrdine = useMemo(() => fattureAzienda.filter((f) => !f.ordine_id), [fattureAzienda]);
  const avviaCreazioneOrdini = () => {
    setConfermaOrdini(false);
    setAvanzamento({ fatti: 0, totali: senzaOrdine.length });
    creaOrdini.mutate(
      { aziendaId: azienda.id, fatture: fattureAzienda, onProgress: (fatti, totali) => setAvanzamento({ fatti, totali }) },
      {
        onSuccess: (r) => {
          if (r.errori.length) toast.error(`Creati ${r.creati} ordini su ${r.previsti}. Non riusciti: ${r.errori.length}. Tocca di nuovo per completare.`);
          else toast.success(`Creati ${r.creati} ordini dalle fatture (senza prodotti)`);
        },
        onSettled: () => setAvanzamento(null),
      },
    );
  };
  const importAzienda = useMemo(
    () => (data?.importi ?? []).filter((i) => i.azienda_id === azienda.id).sort((a, b) => b.periodo_al.localeCompare(a.periodo_al)),
    [data, azienda.id],
  );

  // Per cliente: il periodo più recente e la sua cronologia.
  const perCliente = useMemo(() => {
    const ultimiGruppi = new Map<string, StatisticaEsterna[]>();
    for (const g of gruppiStatistiche(statAzienda)) {
      const prev = ultimiGruppi.get(g[0].cliente_id);
      const fine = g[g.length - 1].periodo_al;
      if (!prev || fine > prev[prev.length - 1].periodo_al) ultimiGruppi.set(g[0].cliente_id, g);
    }
    return [...ultimiGruppi.entries()]
      .map(([clienteId, storico]) => {
        const ultima = storico[storico.length - 1];
        const precedente = storico.length > 1 ? storico[storico.length - 2] : null;
        return {
          clienteId,
          nome: nomeCliente.get(clienteId) ?? ultima.nome_cliente_documento ?? "Cliente",
          ultima,
          crescita: precedente ? Number(ultima.fatturato) - Number(precedente.fatturato) : null,
          storico: [...storico].reverse(),
          altriPeriodi: statAzienda.filter((s) => s.cliente_id === clienteId && s.periodo_dal !== ultima.periodo_dal),
        };
      })
      .sort((a, b) => Number(b.ultima.fatturato) - Number(a.ultima.fatturato));
  }, [statAzienda, nomeCliente]);

  const aggiornateAl = perCliente.reduce<string | null>((m, c) => (!m || c.ultima.periodo_al > m ? c.ultima.periodo_al : m), null);
  const attivi = perCliente.filter((c) => (c.ultima.stato ?? "attiva") === "attiva");
  const totale = attivi.reduce((t, c) => t + Number(c.ultima.fatturato), 0);
  const ordiniScalati = vociAzienda.filter((v) => v.tipo === "progressivo").reduce((t, v) => t + v.ordini_app, 0);
  const fattureScalate = vociAzienda.filter((v) => v.tipo === "progressivo").reduce((t, v) => t + (v.fatture_app ?? 0), 0);

  const eliminaConAnnulla = (righe: StatisticaEsterna[], etichetta: string) => {
    elimina.mutate(
      righe.map((r) => r.id),
      {
        onSuccess: () =>
          toast(etichetta, {
            action: { label: "Annulla", onClick: () => ripristina.mutate(righe) },
          }),
      },
    );
  };

  return (
    <section className="rounded-xl border bg-card shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b p-4 sm:p-6">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">Statistiche dell'azienda</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Fatturato per cliente fornito da {azienda.nome}. Entra in statistiche e provvigioni, non crea ordini.
          </p>
        </div>
        <div className="grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto">
          <Button variant="outline" className="h-11 gap-2 px-2 sm:px-4" onClick={() => apriManuale()}>
            <PenLine className="h-4 w-4 shrink-0" /> A mano
          </Button>
          <Button variant="outline" className="h-11 gap-2 px-2 sm:px-4" onClick={() => setFattureOpen(true)}>
            <FileText className="h-4 w-4 shrink-0" /> Fatture
          </Button>
          <Button className="h-11 gap-2 px-2 sm:px-4" onClick={() => setImportOpen(true)}>
            <FileUp className="h-4 w-4 shrink-0" /> Da file
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-2 p-4 sm:p-6">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : isError ? (
        <div className="space-y-3 p-4 text-sm sm:p-6">
          <p>Statistiche non disponibili in questo momento.</p>
          <Button variant="outline" className="h-11" onClick={() => refetch()}>Riprova</Button>
        </div>
      ) : perCliente.length === 0 && fattureAzienda.length === 0 ? (
        <div className="flex flex-col items-center gap-2 p-6 text-center">
          <BarChart3 className="h-6 w-6 text-muted-foreground" />
          <p className="text-sm font-medium">Nessuna statistica per {azienda.nome}</p>
          <p className="max-w-sm text-xs text-muted-foreground">
            Inserisci a mano il fatturato dei clienti fino a oggi, oppure importa il PDF o l'Excel che ti manda l'azienda.
          </p>
        </div>
      ) : (
        <div className="space-y-6 p-4 sm:p-6">
          {fattureAzienda.length > 0 && (
            <div className="space-y-4">
              <h3 className="text-base font-semibold">Fatture storiche per mese</h3>
              {senzaOrdine.length > 0 ? (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
                  <p className="min-w-0 flex-1 text-sm">
                    {avanzamento
                      ? `Creazione ordini: ${avanzamento.fatti} di ${avanzamento.totali}…`
                      : `${senzaOrdine.length} fatture senza ordine. Puoi creare un ordine per ciascuna, senza prodotti.`}
                  </p>
                  <Button className="h-11" disabled={!!avanzamento} onClick={() => setConfermaOrdini(true)}>
                    Crea gli ordini
                  </Button>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">Ogni fattura ha il suo ordine (senza prodotti): nei totali contano gli ordini.</p>
              )}
              <FattureMensiliPanel aziendaId={azienda.id} chiaveFiltri={`fatture-azienda-${azienda.id}`} />
              <ul className="space-y-2">
                {importAzienda.map((imp) => (
                  <li key={imp.id} className="flex items-center gap-3 rounded-lg bg-muted/50 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-muted-foreground">
                        Import {dataIt(imp.periodo_dal)} → {dataIt(imp.periodo_al)}
                        {imp.sostituisce_ordini ? " · sostituisce gli ordini dell'app" : ""}
                      </p>
                      <p className="text-sm font-medium tabular-nums">
                        {fattureAzienda.filter((f) => f.import_id === imp.id).length} fatture ·{" "}
                        {formatCentesimi(fattureAzienda.filter((f) => f.import_id === imp.id).reduce((t, f) => t + (centesimi(f.importo) ?? 0), 0))}
                      </p>
                    </div>
                    {imp.id === IMPORT_INCORPORATO ? (
                      <span className="max-w-32 text-right text-xs text-muted-foreground">Incorporate nell'app, in sola lettura</span>
                    ) : (
                      <Button variant="ghost" className="h-11 text-destructive" onClick={() => setDaAnnullare(imp.id)}>
                        Annulla import
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {perCliente.length > 0 && (
          <div>
          <h3 className="text-base font-semibold">Progressivi</h3>
          <div className="mt-2 flex items-end justify-between gap-3">
            <div>
              <p className="text-xs text-muted-foreground">{aggiornateAl ? `Aggiornati al ${dataBreve(aggiornateAl)}` : ""} · {attivi.length} attivi{perCliente.length > attivi.length ? ` · ${perCliente.length - attivi.length} sostituiti dalle fatture` : ""}</p>
              <p className="text-3xl font-bold tracking-tight tabular-nums">{formatEuro(totale)}</p>
            </div>
          </div>
          {fattureScalate > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              Comprende {formatEuro(fattureScalate)} già presenti come fatture storiche: non vengono contati due volte.
            </p>
          )}
          {ordiniScalati > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              Comprende {formatEuro(ordiniScalati)} di ordini già inseriti nell'app: non vengono contati due volte.
            </p>
          )}

          <ul className="mt-4 divide-y">
            {perCliente.map((c) => {
              const open = aperto === c.clienteId;
              return (
                <li key={c.clienteId}>
                  <button
                    type="button"
                    className="flex min-h-14 w-full items-center gap-3 py-2 text-left"
                    aria-expanded={open}
                    onClick={() => setAperto(open ? null : c.clienteId)}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{c.nome}</span>
                      <span className="block text-xs text-muted-foreground">
                        {(c.ultima.stato ?? "attiva") === "sostituita" && <span className="text-success">Sostituito dalle fatture · </span>}
                        dal {dataBreve(c.ultima.periodo_dal)} al {dataBreve(c.ultima.periodo_al)}
                        {c.crescita != null && c.crescita !== 0 && (
                          <span className={c.crescita > 0 ? "text-success" : "text-destructive"}>
                            {" "}· {c.crescita > 0 ? "+" : ""}{formatEuro(c.crescita)}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className={cn("shrink-0 text-right text-sm font-semibold tabular-nums", (c.ultima.stato ?? "attiva") === "sostituita" && "text-muted-foreground line-through")}>{formatEuro(Number(c.ultima.fatturato))}</span>
                    <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")} />
                  </button>
                  {open && (
                    <div className="space-y-2 pb-3">
                      {[...c.storico, ...c.altriPeriodi].map((s) => (
                        <div key={s.id} className="flex items-center gap-2 rounded-lg bg-muted/50 px-3 py-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-xs text-muted-foreground">
                              {dataBreve(s.periodo_dal)} → {dataBreve(s.periodo_al)} · {FONTE[s.fonte ?? "manuale"] ?? s.fonte}
                            </p>
                            <p className="text-sm font-medium tabular-nums">{formatEuro(Number(s.fatturato))}</p>
                            {s.stato === "sostituita" && <p className="text-xs text-muted-foreground">{s.nota_sostituzione ?? "Sostituito dalle fatture"}{s.sostituita_il ? ` · ${dataIt(s.sostituita_il.slice(0, 10))}` : ""}</p>}
                          </div>
                          {s.stato === "sostituita" && s.sostituita_da_import !== IMPORT_INCORPORATO && (
                            <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="Fai contare di nuovo il progressivo" onClick={() => riattiva.mutate(s.id, { onSuccess: () => toast.success("Progressivo di nuovo attivo") })}>
                              <RotateCcw className="h-4 w-4" />
                            </Button>
                          )}
                          <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="Modifica statistica" onClick={() => setInModifica(s)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-11 w-11 text-destructive"
                            aria-label="Elimina statistica"
                            onClick={() => eliminaConAnnulla([s], `Statistica del ${dataBreve(s.periodo_al)} eliminata`)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      ))}
                      <Button
                        variant="outline"
                        className="h-11 w-full"
                        onClick={() => apriManuale([c.clienteId])}
                      >
                        Aggiorna con una nuova data
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          </div>
          )}
        </div>
      )}

      <StatisticheManualeDialog
        open={manualeOpen}
        onOpenChange={setManualeOpen}
        azienda={azienda}
        statistiche={statAzienda}
        preselezionati={preselezione}
      />
      <FattureImportDialog open={fattureOpen} onOpenChange={setFattureOpen} azienda={azienda} statistiche={data?.statistiche ?? []} fattureEsistenti={data?.fatture ?? []} />
      <AlertDialog open={confermaOrdini} onOpenChange={setConfermaOrdini}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Creare {senzaOrdine.length} ordini?</AlertDialogTitle>
            <AlertDialogDescription>
              Un ordine per fattura, senza prodotti: data e importo della fattura, stato completato e verificato, nota con numero,
              scadenza e pagamento. Nessuna email all'azienda e nessuna notifica. Il fatturato non cambia: le fatture diventano ordini,
              non si sommano.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction onClick={avviaCreazioneOrdini}>Crea gli ordini</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={!!daAnnullare} onOpenChange={(v) => !v && setDaAnnullare(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Annullare l'import delle fatture?</AlertDialogTitle>
            <AlertDialogDescription>
              Le fatture di questo import vengono tolte e i progressivi che avevano sostituito tornano a contare. Puoi reimportarle quando vuoi.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>No</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                daAnnullare &&
                annullaImport.mutate(daAnnullare, {
                  onSuccess: (r) => toast.success(`Import annullato: ${r.fatture_rimosse} fatture tolte, ${r.progressivi_riattivati} progressivi riattivati`),
                  onSettled: () => setDaAnnullare(null),
                })
              }
            >
              Annulla import
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <StatisticheImportDialog open={importOpen} onOpenChange={setImportOpen} azienda={azienda} statistiche={statAzienda} />
      <ModificaStatisticaDialog statistica={inModifica} onClose={() => setInModifica(null)} nomeCliente={inModifica ? nomeCliente.get(inModifica.cliente_id) : undefined} />
    </section>
  );
}
