import { useMemo, useState } from "react";
import { Apertura } from "@/components/ui/moments";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { it } from "date-fns/locale";
import { ChevronDown, GitMerge, RotateCcw, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useClienti } from "@/hooks/useClienti";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { formatEuro } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  STATO_FUSIONE, confrontoPerAnnoMandante, messaggioErroreFusione, riferimentiLeggibili,
  type EsitoFusione, type FusioneCliente, type RiepilogoCliente,
} from "@/lib/fusioneClienti";

// Tabella e funzioni arrivano con la migrazione 0054 (non ancora nei tipi generati).
const db = supabase as unknown as {
  from: (t: string) => {
    select: (c: string) => {
      order: (c: string, o: { ascending: boolean }) => {
        limit: (n: number) => Promise<{ data: unknown; error: { message: string } | null }>;
      };
    };
  };
  rpc: (f: string, a?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
};

function useFusioni() {
  return useQuery({
    queryKey: ["clienti-fusioni"],
    queryFn: async (): Promise<FusioneCliente[] | null> => {
      const { data, error } = await db.from("clienti_fusioni").select("*").order("eseguita_at", { ascending: false }).limit(50);
      if (error) {
        // Migrazione non ancora applicata: il pannello lo dice invece di mostrare un errore.
        if (/clienti_fusioni|relation|schema cache/i.test(error.message ?? "")) return null;
        throw error;
      }
      return (data ?? []) as FusioneCliente[];
    },
  });
}

function TabellaConfronto({ tenuto, unito, dopo }: { tenuto?: RiepilogoCliente; unito?: RiepilogoCliente; dopo?: RiepilogoCliente }) {
  const righe = confrontoPerAnnoMandante(tenuto?.ordini, unito?.ordini, dopo?.ordini ?? null);
  if (righe.length === 0) return <p className="text-xs text-muted-foreground">Nessun ordine collegato.</p>;
  return (
    <div className="space-y-1">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-3 text-xs text-muted-foreground">
        <span>Anno · mandante</span>
        <span className="text-right">Prima</span>
        <span className="text-right">{dopo ? "Dopo" : "Ordini"}</span>
      </div>
      {righe.map((r) => (
        <div key={r.chiave} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-x-3 text-sm">
          <span className="min-w-0 truncate">{r.anno} · {r.azienda}</span>
          <span className="text-right tabular-nums">{formatEuro(r.prima)}</span>
          <span className={cn("text-right tabular-nums", !r.ok && "font-semibold text-destructive")}>
            {r.dopo === null ? r.ordiniPrima : formatEuro(r.dopo)}
          </span>
        </div>
      ))}
    </div>
  );
}

function SchedaRiepilogo({ titolo, r }: { titolo: string; r?: RiepilogoCliente }) {
  if (!r) return null;
  const rif = riferimentiLeggibili(r.riferimenti);
  return (
    <div className="min-w-0 space-y-2 rounded-lg border border-border p-3">
      <p className="text-xs text-muted-foreground">{titolo}</p>
      <p className="truncate text-sm font-semibold">{r.nome}{r.eliminato ? " · nel cestino" : ""}</p>
      <p className="text-xs text-muted-foreground">
        {[r.insegna, r.partita_iva ? `P.IVA ${r.partita_iva}` : null, r.citta].filter(Boolean).join(" · ") || "Nessun dato fiscale"}
      </p>
      <p className="text-xs text-muted-foreground">
        {rif.length === 0 ? "Nessun record collegato" : rif.slice(0, 6).map((x) => `${x.nome} ${x.n}`).join(" · ")}
      </p>
    </div>
  );
}

function RigaFusione({ f, onAnnulla, annullando }: { f: FusioneCliente; onAnnulla: (f: FusioneCliente) => void; annullando: boolean }) {
  const [aperta, setAperta] = useState(false);
  const stato = STATO_FUSIONE[f.stato] ?? STATO_FUSIONE.errore;
  const titolo = f.nome_unito ? `${f.nome_unito} → ${f.nome_tenuto}` : f.nome_tenuto ?? "Controllo doppioni";
  return (
    <div className="py-3">
      <button
        type="button"
        onClick={() => setAperta((v) => !v)}
        className="flex min-h-11 w-full items-center gap-3 text-left"
        aria-expanded={aperta}
      >
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{titolo}</p>
          <p className="text-xs text-muted-foreground">
            {format(new Date(f.eseguita_at), "d MMM yyyy, HH:mm", { locale: it })}
            {f.origine === "dueci_0054" ? " · automatica DUECI" : ""}
          </p>
        </div>
        <StatusBadge tone={stato.tone} label={stato.label} />
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200", aperta && "rotate-180")} />
      </button>
      {aperta && (
        <Apertura className="space-y-3 pt-2">
          {f.note && <p className="text-sm text-muted-foreground break-words">{f.note}</p>}
          {(f.prima?.tenuto || f.prima?.unito) && (
            <div className="grid gap-2 sm:grid-cols-2">
              <SchedaRiepilogo titolo="Resta" r={f.prima?.tenuto} />
              <SchedaRiepilogo titolo="Unito e spostato nel cestino" r={f.prima?.unito} />
            </div>
          )}
          {f.stato === "completata" || f.stato === "annullata" ? (
            <TabellaConfronto tenuto={f.prima?.tenuto} unito={f.prima?.unito} dopo={f.dopo?.tenuto} />
          ) : null}
          {f.stato === "completata" && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="flex-1 text-xs text-muted-foreground">
                Spostati {f.spostamenti?.length ?? 0} record
                {f.rimossi?.length ? ` · ${f.rimossi.length} doppioni tolti e conservati nel registro` : ""}
              </p>
              <Button variant="outline" size="sm" className="min-h-11" disabled={annullando} onClick={() => onAnnulla(f)}>
                <RotateCcw className="mr-2 h-4 w-4" />Annulla fusione
              </Button>
            </div>
          )}
        </Apertura>
      )}
    </div>
  );
}

/**
 * Diagnostica → Clienti doppi. Registro delle fusioni (con prima/dopo per anno e
 * mandante) e strumento per unire due anagrafiche con anteprima obbligatoria.
 */
export function FusioniClientiPanel() {
  const qc = useQueryClient();
  const { data: fusioni, isLoading, isError, refetch } = useFusioni();
  const { data: clienti = [] } = useClienti(undefined, undefined, { includiEliminati: true });
  const [tenere, setTenere] = useState("");
  const [unire, setUnire] = useState("");
  const [anteprima, setAnteprima] = useState<EsitoFusione | null>(null);
  const [conferma, setConferma] = useState(false);
  const [daAnnullare, setDaAnnullare] = useState<FusioneCliente | null>(null);

  const opzioni = useMemo(
    () => clienti.map((c) => {
      const eliminato = Boolean((c as { deleted_at?: string | null }).deleted_at);
      return {
        value: c.id,
        label: `${c.nome}${c.citta ? ` · ${c.citta}` : ""}${eliminato ? " · nel cestino" : ""}`,
        searchTerms: [c.azienda ?? "", c.partita_iva ?? ""],
        eliminato,
      };
    }),
    [clienti],
  );
  const opzioniTenere = opzioni.filter((o) => !o.eliminato && o.value !== unire);
  const opzioniUnire = opzioni.filter((o) => o.value !== tenere);

  const aggiorna = () => {
    qc.invalidateQueries({ queryKey: ["clienti-fusioni"] });
    qc.invalidateQueries({ queryKey: ["clienti"] });
    qc.invalidateQueries({ queryKey: ["ordini"] });
  };

  const prova = useMutation({
    mutationFn: async () => {
      const { data, error } = await db.rpc("unisci_clienti", { p_tenere: tenere, p_unire: unire, p_esegui: false });
      if (error) throw error;
      return data as EsitoFusione;
    },
    onSuccess: setAnteprima,
    onError: (e) => toast.error(messaggioErroreFusione(e)),
  });

  const esegui = useMutation({
    mutationFn: async () => {
      const { data, error } = await db.rpc("unisci_clienti", { p_tenere: tenere, p_unire: unire, p_esegui: true });
      if (error) throw error;
      return data as EsitoFusione;
    },
    onSuccess: (r) => {
      aggiorna();
      setAnteprima(null);
      setConferma(false);
      if (r.esito === "completata") {
        setTenere(""); setUnire("");
        toast.success(`Clienti uniti: spostati ${r.spostati ?? 0} record, totali verificati.`);
      } else if (r.esito === "gia_fusa") {
        toast.info("Questi due clienti erano già stati uniti.");
      } else {
        toast.warning(r.motivi?.join(" ") ?? "Fusione non eseguita.");
      }
    },
    onError: (e) => { setConferma(false); toast.error(messaggioErroreFusione(e)); },
  });

  const annulla = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.rpc("annulla_fusione_clienti", { p_fusione: id });
      if (error) throw error;
    },
    onSuccess: () => { aggiorna(); setDaAnnullare(null); toast.success("Fusione annullata: i due clienti sono tornati separati."); },
    onError: (e) => { setDaAnnullare(null); toast.error(messaggioErroreFusione(e)); },
  });

  const conflitto = anteprima?.esito === "conflitto";

  return (
    <Card className="p-4 sm:p-6">
      <div className="space-y-6">
        <header className="space-y-1">
          <h2 className="text-base font-semibold">Clienti doppi</h2>
          <p className="text-sm text-muted-foreground">
            Unisce due anagrafiche dello stesso cliente. Ordini, documenti, note e prezzi passano al cliente che resta; l'altro va nel cestino. Si può annullare.
          </p>
        </header>

        {fusioni === null ? (
          <p className="text-sm text-muted-foreground">La funzione di fusione si attiva con la migrazione 0054.</p>
        ) : (
          <>
            <section className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="min-w-0 space-y-1">
                  <p className="text-xs text-muted-foreground">Cliente da tenere</p>
                  <SearchableSelect options={opzioniTenere} value={tenere} onValueChange={(v) => { setTenere(v); setAnteprima(null); }}
                    placeholder="Scegli il cliente" searchPlaceholder="Nome, insegna o P.IVA" className="min-h-11" />
                </div>
                <div className="min-w-0 space-y-1">
                  <p className="text-xs text-muted-foreground">Doppione da unire</p>
                  <SearchableSelect options={opzioniUnire} value={unire} onValueChange={(v) => { setUnire(v); setAnteprima(null); }}
                    placeholder="Scegli il doppione" searchPlaceholder="Nome, insegna o P.IVA" className="min-h-11" />
                </div>
              </div>
              {!anteprima ? (
                <Button className="min-h-11 w-full sm:w-auto" disabled={!tenere || !unire || prova.isPending} onClick={() => prova.mutate()}>
                  <Users className="mr-2 h-4 w-4" />{prova.isPending ? "Controllo…" : "Confronta"}
                </Button>
              ) : (
                <div className="space-y-3">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <SchedaRiepilogo titolo="Resta" r={anteprima.prima?.tenuto} />
                    <SchedaRiepilogo titolo="Da unire" r={anteprima.prima?.unito} />
                  </div>
                  {conflitto ? (
                    <p className="rounded-lg bg-warning/10 p-3 text-sm text-warning">{anteprima.motivi?.join(" ")}</p>
                  ) : (
                    <TabellaConfronto tenuto={anteprima.prima?.tenuto} unito={anteprima.prima?.unito} />
                  )}
                  <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <Button variant="ghost" className="min-h-11" onClick={() => setAnteprima(null)}>Cambia scelta</Button>
                    {!conflitto && (
                      <Button className="min-h-11" disabled={esegui.isPending} onClick={() => setConferma(true)}>
                        <GitMerge className="mr-2 h-4 w-4" />Unisci
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </section>

            <section className="space-y-1">
              <h3 className="text-sm font-semibold">Registro</h3>
              {isLoading ? (
                <div className="space-y-2 py-2">{[0, 1].map((i) => <Skeleton key={i} className="h-11 w-full rounded-lg" />)}</div>
              ) : isError ? (
                <div className="flex items-center gap-3 py-2">
                  <p className="flex-1 text-sm text-muted-foreground">Registro non disponibile al momento.</p>
                  <Button variant="outline" size="sm" className="min-h-11" onClick={() => refetch()}>Riprova</Button>
                </div>
              ) : !fusioni?.length ? (
                <p className="py-2 text-sm text-muted-foreground">Nessuna fusione eseguita.</p>
              ) : (
                <div className="divide-y divide-border">
                  {fusioni.map((f) => (
                    <RigaFusione key={f.id} f={f} onAnnulla={setDaAnnullare} annullando={annulla.isPending} />
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>

      <AlertDialog open={conferma} onOpenChange={(o) => !esegui.isPending && setConferma(o)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unire i due clienti?</AlertDialogTitle>
            <AlertDialogDescription>
              «{anteprima?.prima?.unito?.nome}» confluisce in «{anteprima?.prima?.tenuto?.nome}». Totali per anno e mandante vengono ricontrollati prima di salvare; se non tornano non cambia nulla. Puoi annullare dal registro.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={esegui.isPending}>Indietro</AlertDialogCancel>
            <AlertDialogAction disabled={esegui.isPending} onClick={(e) => { e.preventDefault(); esegui.mutate(); }}>
              {esegui.isPending ? "Unione…" : "Unisci"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!daAnnullare} onOpenChange={(o) => !o && !annulla.isPending && setDaAnnullare(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Annullare la fusione?</AlertDialogTitle>
            <AlertDialogDescription>
              «{daAnnullare?.nome_unito}» torna un cliente separato con i record che aveva. Quanto inserito dopo la fusione resta su «{daAnnullare?.nome_tenuto}».
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={annulla.isPending}>Indietro</AlertDialogCancel>
            <AlertDialogAction disabled={annulla.isPending} onClick={(e) => { e.preventDefault(); if (daAnnullare) annulla.mutate(daAnnullare.id); }}>
              {annulla.isPending ? "Annullo…" : "Annulla fusione"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
