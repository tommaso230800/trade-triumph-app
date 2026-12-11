import { useMemo, useState } from "react";
import { Apertura } from "@/components/ui/moments";
import { BarChart3, ChevronDown, FileUp, Pencil, PenLine, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatEuro } from "@/lib/format";
import { useClienti } from "@/hooks/useClienti";
import { useEliminaStatistiche, useRipristinaStatistiche, useStatisticheEsterne } from "@/hooks/useStatisticheEsterne";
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
  const { data: clienti } = useClienti(undefined, undefined, { includiEliminati: true });
  const elimina = useEliminaStatistiche();
  const ripristina = useRipristinaStatistiche();
  const [manualeOpen, setManualeOpen] = useState(false);
  const [preselezione, setPreselezione] = useState<string[]>([]);
  const apriManuale = (clienti: string[] = []) => {
    setPreselezione(clienti);
    setManualeOpen(true);
  };
  const [importOpen, setImportOpen] = useState(false);
  const [aperto, setAperto] = useState<string | null>(null);
  const [inModifica, setInModifica] = useState<StatisticaEsterna | null>(null);

  const nomeCliente = useMemo(() => new Map((clienti ?? []).map((c) => [c.id, c.nome])), [clienti]);
  const statAzienda = useMemo(() => (data?.statistiche ?? []).filter((s) => s.azienda_id === azienda.id), [data, azienda.id]);
  const vociAzienda = useMemo(() => (data?.voci ?? []).filter((v) => v.azienda_id === azienda.id), [data, azienda.id]);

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
  const totale = perCliente.reduce((t, c) => t + Number(c.ultima.fatturato), 0);
  const ordiniScalati = vociAzienda.reduce((t, v) => t + v.ordini_app, 0);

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
        <div className="flex w-full gap-2 sm:w-auto">
          <Button variant="outline" className="h-11 flex-1 gap-2 sm:flex-none" onClick={() => apriManuale()}>
            <PenLine className="h-4 w-4" /> A mano
          </Button>
          <Button className="h-11 flex-1 gap-2 sm:flex-none" onClick={() => setImportOpen(true)}>
            <FileUp className="h-4 w-4" /> Importa file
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
      ) : perCliente.length === 0 ? (
        <div className="flex flex-col items-center gap-2 p-6 text-center">
          <BarChart3 className="h-6 w-6 text-muted-foreground" />
          <p className="text-sm font-medium">Nessuna statistica per {azienda.nome}</p>
          <p className="max-w-sm text-xs text-muted-foreground">
            Inserisci a mano il fatturato dei clienti fino a oggi, oppure importa il PDF o l'Excel che ti manda l'azienda.
          </p>
        </div>
      ) : (
        <div className="p-4 sm:p-6">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-xs text-muted-foreground">{aggiornateAl ? `Aggiornate al ${dataBreve(aggiornateAl)}` : ""} · {perCliente.length} {perCliente.length === 1 ? "cliente" : "clienti"}</p>
              <p className="text-3xl font-bold tracking-tight tabular-nums">{formatEuro(totale)}</p>
            </div>
          </div>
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
                        dal {dataBreve(c.ultima.periodo_dal)} al {dataBreve(c.ultima.periodo_al)}
                        {c.crescita != null && c.crescita !== 0 && (
                          <span className={c.crescita > 0 ? "text-success" : "text-destructive"}>
                            {" "}· {c.crescita > 0 ? "+" : ""}{formatEuro(c.crescita)}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-sm font-semibold tabular-nums">{formatEuro(Number(c.ultima.fatturato))}</span>
                    <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")} />
                  </button>
                  {open && (
                    <Apertura className="space-y-2 pb-3">
                      {[...c.storico, ...c.altriPeriodi].map((s) => (
                        <div key={s.id} className="flex items-center gap-2 rounded-lg bg-muted/50 px-3 py-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-xs text-muted-foreground">
                              {dataBreve(s.periodo_dal)} → {dataBreve(s.periodo_al)} · {FONTE[s.fonte ?? "manuale"] ?? s.fonte}
                            </p>
                            <p className="text-sm font-medium tabular-nums">{formatEuro(Number(s.fatturato))}</p>
                          </div>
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
                    </Apertura>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <StatisticheManualeDialog
        open={manualeOpen}
        onOpenChange={setManualeOpen}
        azienda={azienda}
        statistiche={statAzienda}
        preselezionati={preselezione}
      />
      <StatisticheImportDialog open={importOpen} onOpenChange={setImportOpen} azienda={azienda} statistiche={statAzienda} />
      <ModificaStatisticaDialog statistica={inModifica} onClose={() => setInModifica(null)} nomeCliente={inModifica ? nomeCliente.get(inModifica.cliente_id) : undefined} />
    </section>
  );
}
