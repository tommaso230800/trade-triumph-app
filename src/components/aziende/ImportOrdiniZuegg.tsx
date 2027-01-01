import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { formatEuro } from "@/lib/format";
import { invalidaVociStatistiche } from "@/lib/statisticheLoader";
import { useDatiImport, type OrdineZuegg } from "@/lib/datiImport";
import { ScegliFileImport } from "./ScegliFileImport";
import {
  abbinaClienti,
  chiaveSede,
  fatturatoPerMese,
  ordiniDaQuestoImport,
  pianificaOrdini,
  testataOrdine,
  type AliasClienteCrm,
  type ClienteCrm,
  type EsitoOrdine,
  type OrdineCrm,
  type OrdinePianificato,
  type ProdottoCrm,
} from "@/lib/importOrdiniZuegg";

/**
 * Import una tantum degli ordini Zuegg 2026 verificati dall'agente
 * (03/12/2026), letti dal file che sceglie lui. Prima il report in sola lettura (clienti, prodotti, ordini già
 * presenti, fatturato per mese come apparirà nelle statistiche), poi l'import
 * solo dopo la conferma. Rilanciabile: gli ordini già importati si saltano.
 * Da rimuovere a lavoro finito.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- tabelle e funzioni non ancora nei tipi generati */
const db = supabase as unknown as { from: (t: string) => any; rpc: (f: string, a?: Record<string, unknown>) => any };

async function leggiTutti<T>(build: (from: number, to: number) => any): Promise<T[]> {
  /* eslint-enable @typescript-eslint/no-explicit-any */
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return out;
  }
}

type Stato = {
  ordiniFile: OrdineZuegg[];
  zuegg: { id: string; nome: string }[];
  prodotti: ProdottoCrm[];
  clienti: ClienteCrm[];
  alias: AliasClienteCrm[];
  esistenti: OrdineCrm[];
  /** null: migrazione 0037 non ancora applicata (partirebbero le notifiche). */
  senzaNotifiche: boolean | null;
};

async function caricaStato(aziendaId: string, ordiniFile: OrdineZuegg[]): Promise<Stato> {
  const [zuegg, prodotti, clienti, alias, esistenti, senzaNotifiche] = await Promise.all([
    leggiTutti<{ id: string; nome: string }>((f, t) =>
      db.from("aziende").select("id, nome").ilike("nome", "%zuegg%").is("deleted_at", null).order("id").range(f, t)),
    leggiTutti<ProdottoCrm>((f, t) =>
      db.from("prodotti").select("id, codice, nome, pezzi_per_cartone").eq("azienda_id", aziendaId).is("deleted_at", null).order("id").range(f, t)),
    leggiTutti<ClienteCrm>((f, t) => db.from("clienti").select("id, nome, citta").is("deleted_at", null).order("id").range(f, t)),
    leggiTutti<AliasClienteCrm>((f, t) =>
      db.from("clienti_alias").select("cliente_id, denominazione_alternativa, azienda_id").order("id").range(f, t)).catch(() => [] as AliasClienteCrm[]),
    leggiTutti<OrdineCrm>((f, t) =>
      db.from("ordini").select("id, codice, cliente_id, data_ordine, totale, deleted_at, note").eq("azienda_id", aziendaId).order("id").range(f, t)),
    db.rpc("import_storico_ordini_pronto").then((r: { data: boolean | null; error: unknown }) => (r.error ? null : r.data === true)),
  ]);
  return { ordiniFile, zuegg, prodotti, clienti, alias, esistenti, senzaNotifiche };
}

const ETICHETTE: Record<Exclude<EsitoOrdine, "pronto" | "gia_presente">, string> = {
  senza_cliente: "Cliente da scegliere",
  prodotto_mancante: "Prodotti non nel catalogo",
  pezzi_mancanti: "Pezzi per cartone da indicare",
  possibile_doppione: "Possibili doppioni di ordini inseriti a mano",
  nel_cestino: "Nel cestino",
};

const somma = (xs: OrdinePianificato[]) => Math.round(xs.reduce((s, p) => s + p.ordine.totale * 100, 0)) / 100;
const dataIt = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

function Elenco({ titolo, children, aperto = false }: { titolo: string; children: React.ReactNode; aperto?: boolean }) {
  return (
    <Collapsible defaultOpen={aperto}>
      <CollapsibleTrigger className="group flex min-h-11 w-full items-center justify-between gap-2 text-left text-sm font-medium">
        {titolo}
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="space-y-3 pb-2 text-sm">{children}</ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

export function ImportOrdiniZuegg({ azienda }: { azienda: { id: string; nome: string } }) {
  const dati = useDatiImport("zuegg");
  return dati
    ? <PannelloOrdiniZuegg azienda={azienda} ordiniFile={dati.ordini} />
    : <ScegliFileImport tipo="zuegg" titolo="Import prodotti e ordini Zuegg" nomeFile="Import Zuegg 2026" />;
}

function PannelloOrdiniZuegg({ azienda, ordiniFile }: { azienda: { id: string; nome: string }; ordiniFile: OrdineZuegg[] }) {
  const qc = useQueryClient();
  const chiaveScelte = `import-ordini-zuegg-clienti:${azienda.id}`;
  const [scelte, setScelte] = useState<Record<string, string>>(() => {
    try { return JSON.parse(localStorage.getItem(chiaveScelte) || "{}"); } catch { return {}; }
  });
  useEffect(() => {
    try { localStorage.setItem(chiaveScelte, JSON.stringify(scelte)); } catch { /* storage non disponibile */ }
  }, [chiaveScelte, scelte]);
  const [comunque, setComunque] = useState<Set<string>>(new Set());
  const [conferma, setConferma] = useState(false);
  const [avanzamento, setAvanzamento] = useState<string | null>(null);
  const [rifai, setRifai] = useState(false);
  const [testoRifai, setTestoRifai] = useState("");

  const { data: stato, isLoading, error, refetch } = useQuery({
    queryKey: ["import-ordini-zuegg", azienda.id],
    // I dati del file restano in memoria: mai nella copia locale dell'app.
    queryFn: () => caricaStato(azienda.id, ordiniFile),
  });

  const abbinamenti = useMemo(
    () => (stato ? abbinaClienti(stato.ordiniFile, stato.clienti, stato.alias, azienda.id) : []),
    [stato, azienda.id],
  );
  const clientiScelti = useMemo(() => {
    const out: Record<string, string | null> = {};
    for (const a of abbinamenti) {
      const k = chiaveSede(a);
      // Solo gli abbinamenti sicuri valgono da soli; le proposte vanno confermate dall'agente.
      out[k] = k in scelte ? scelte[k] || null : a.esito === "auto" ? a.clienteId : null;
    }
    return out;
  }, [abbinamenti, scelte]);
  const piano = useMemo(
    () => (stato ? pianificaOrdini(stato.ordiniFile, { prodotti: stato.prodotti, clientiScelti, esistenti: stato.esistenti, importaComunque: comunque }) : []),
    [stato, clientiScelti, comunque],
  );

  if (isLoading) {
    return (
      <section className="space-y-3 rounded-xl border bg-card p-4 shadow-card sm:p-6">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-16 w-full" />
      </section>
    );
  }
  if (error || !stato) {
    return (
      <section className="space-y-3 rounded-xl border bg-card p-4 shadow-card sm:p-6">
        <h2 className="text-base font-semibold">Import ordini Zuegg</h2>
        <p className="text-sm text-muted-foreground">Non sono riuscito a leggere ordini, clienti e prodotti. Controlla la connessione e riprova.</p>
        <Button variant="outline" className="h-11" onClick={() => refetch()}>Riprova</Button>
      </section>
    );
  }

  const pronti = piano.filter((p) => p.esito === "pronto");
  const presenti = piano.filter((p) => p.esito === "gia_presente");
  const fuori = piano.filter((p) => p.esito !== "pronto" && p.esito !== "gia_presente");
  const importati = ordiniDaQuestoImport(stato.esistenti, stato.ordiniFile);
  const totaleImportati = Math.round(importati.reduce((s, o) => s + Number(o.totale ?? 0) * 100, 0)) / 100;

  /** Elimina DEFINITIVAMENTE gli ordini di questo import (righe comprese) e azzera le scelte, per rifare da capo. */
  const annullaImport = async () => {
    setRifai(false);
    setTestoRifai("");
    setAvanzamento("Annullamento…");
    try {
      const fresco = await caricaStato(azienda.id, ordiniFile);
      const ids = ordiniDaQuestoImport(fresco.esistenti, fresco.ordiniFile).map((o) => o.id);
      for (let i = 0; i < ids.length; i += 100) {
        const blocco = ids.slice(i, i + 100);
        setAvanzamento(`Annullamento ${Math.min(i + 100, ids.length)} di ${ids.length}`);
        // Prima ciò che blocca l'eliminazione (registro email, incassi provvigione), poi l'ordine:
        // due cancellazioni = cestino e poi eliminazione definitiva. Le righe se ne vanno con l'ordine.
        const r1 = await db.from("order_email_sends").delete().in("ordine_id", blocco);
        if (r1.error) throw r1.error;
        const r2 = await db.from("commission_receipts").delete().eq("source", "ordine").in("source_id", blocco);
        if (r2.error) throw r2.error;
        for (let giro = 0; giro < 2; giro++) {
          const r3 = await db.from("ordini").delete().in("id", blocco);
          if (r3.error) throw r3.error;
        }
      }
      setScelte({});
      setComunque(new Set());
      toast.success(`Import annullato: ${ids.length} ordini eliminati. Puoi rifarlo da capo.`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : (e as { message?: string })?.message;
      toast.error(`Annullamento interrotto: ${msg ?? "riprova"}. Puoi ripremere: riparte da dove si è fermato.`);
    } finally {
      setAvanzamento(null);
      invalidaVociStatistiche();
      await qc.invalidateQueries();
      void refetch();
    }
  };

  const piuZuegg = stato.zuegg.length !== 1;
  const mesi = fatturatoPerMese(piano);
  const sospesi = stato.ordiniFile.filter((o) => o.status === "stand_by");
  const opzioniClienti = stato.clienti
    .map((c) => ({ value: c.id, label: c.citta ? `${c.nome} · ${c.citta}` : c.nome }))
    .sort((a, b) => a.label.localeCompare(b.label, "it"));
  const nomeCliente = new Map(stato.clienti.map((c) => [c.id, c.citta ? `${c.nome} · ${c.citta}` : c.nome]));
  const daScegliere = abbinamenti.filter((a) => !clientiScelti[chiaveSede(a)]);
  const abbinati = abbinamenti.filter((a) => !daScegliere.includes(a));
  const gruppiFuori = (Object.keys(ETICHETTE) as (keyof typeof ETICHETTE)[])
    .map((e) => ({ e, lista: fuori.filter((p) => p.esito === e) }))
    .filter((g) => g.lista.length);

  const importa = async () => {
    setConferma(false);
    setAvanzamento("Controllo…");
    let fatti = 0;
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Accesso scaduto: rientra e riprova");
      // Ricontrollo sullo stato di adesso: niente doppioni anche se nel frattempo è cambiato qualcosa.
      const fresco = await caricaStato(azienda.id, ordiniFile);
      if (fresco.zuegg.length !== 1) throw new Error(`trovate ${fresco.zuegg.length} aziende Zuegg`);
      if (fresco.senzaNotifiche !== true) throw new Error("manca l'aggiornamento del database per le notifiche (migrazione 0037)");
      const daFare = pianificaOrdini(fresco.ordiniFile, { prodotti: fresco.prodotti, clientiScelti, esistenti: fresco.esistenti, importaComunque: comunque })
        .filter((p) => p.esito === "pronto");
      for (const p of daFare) {
        setAvanzamento(`${fatti + 1} di ${daFare.length}`);
        const { data: ordine, error: e1 } = await supabase.from("ordini")
          .insert({ ...testataOrdine(p), azienda_id: azienda.id, user_id: user.id } as never)
          .select("id").single();
        if (e1 || !ordine) throw new Error(`ordine ${p.ordine.numero}: ${e1?.message ?? "non salvato"}`);
        const { error: e2 } = await supabase.from("ordini_righe")
          .insert(p.righe.map((r) => ({ ...r, ordine_id: (ordine as { id: string }).id, user_id: user.id })) as never);
        if (e2) {
          // Mai un ordine senza righe: si toglie del tutto (prima nel cestino, poi definitivo).
          for (let i = 0; i < 2; i++) await supabase.from("ordini").delete().eq("id", (ordine as { id: string }).id);
          throw new Error(`righe dell'ordine ${p.ordine.numero}: ${e2.message}`);
        }
        fatti++;
      }
      toast.success(`Zuegg: ${fatti} ordini importati. Statistiche aggiornate.`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : (e as { message?: string })?.message;
      toast.error(`Import interrotto dopo ${fatti} ordini: ${msg ?? "riprova"}. Puoi rilanciarlo: quelli già importati si saltano.`);
    } finally {
      setAvanzamento(null);
      invalidaVociStatistiche();
      await qc.invalidateQueries();
      void refetch();
    }
  };

  return (
    <section className="space-y-6 rounded-xl border bg-card p-4 shadow-card sm:p-6">
      <div className="space-y-2">
        <h2 className="text-base font-semibold">Import ordini Zuegg</h2>
        <p className="text-xs text-muted-foreground">
          File scelto: {stato.ordiniFile.length} ordini, {formatEuro(somma(piano))}. Prezzi netti di ogni riga, pezzi per cartone presi dai prodotti nell'app.
        </p>
      </div>

      {piuZuegg ? (
        <p className="text-sm font-medium text-destructive">
          {stato.zuegg.length === 0 ? "Nessuna azienda Zuegg attiva trovata." : `Ci sono ${stato.zuegg.length} aziende Zuegg (${stato.zuegg.map((a) => a.nome).join(", ")}): import fermato.`}
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-3">
            {[
              { k: "Da importare", v: pronti.length, e: somma(pronti) },
              { k: "Già nel CRM", v: presenti.length, e: somma(presenti) },
              { k: "Fuori", v: fuori.length, e: somma(fuori) },
            ].map((x) => (
              <div key={x.k} className="space-y-1">
                <dt className="text-xs text-muted-foreground">{x.k}</dt>
                <dd className="text-3xl font-bold tracking-tight tabular-nums">{x.v}</dd>
                <dd className="text-xs tabular-nums text-muted-foreground">{formatEuro(x.e)}</dd>
              </div>
            ))}
          </dl>

          <div className="space-y-2">
            <h3 className="text-sm font-medium">Clienti</h3>
            {daScegliere.length > 0 && (
              <Elenco titolo={`Da scegliere o confermare: ${daScegliere.length}`} aperto>
                {daScegliere.map((a) => {
                  const k = chiaveSede(a);
                  return (
                    <li key={k} className="space-y-2">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0">{a.cliente} <span className="text-xs text-muted-foreground">{a.localita} · {a.motivo}</span></span>
                        <span className="shrink-0 text-right text-xs tabular-nums text-muted-foreground">{a.ordini} ord. · {formatEuro(a.totale)}</span>
                      </div>
                      <SearchableSelect
                        options={opzioniClienti}
                        value={clientiScelti[k] ?? ""}
                        onValueChange={(v) => setScelte((s) => ({ ...s, [k]: v }))}
                        placeholder="Scegli il cliente del CRM"
                        searchPlaceholder="Cerca cliente…"
                        emptyMessage="Nessun cliente"
                        className="h-11"
                      />
                      {a.esito === "proposta" && a.clienteId && (
                        <Button variant="outline" size="sm" className="h-11 w-full justify-start" onClick={() => setScelte((s) => ({ ...s, [k]: a.clienteId! }))}>
                          Conferma: {nomeCliente.get(a.clienteId) ?? "N/D"}
                        </Button>
                      )}
                    </li>
                  );
                })}
              </Elenco>
            )}
            {abbinati.length > 0 && (
              <Elenco titolo={`Abbinati: ${abbinati.length}`}>
                {abbinati.map((a) => {
                  const k = chiaveSede(a);
                  return (
                    <li key={k} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0">{a.cliente} <span className="text-xs text-muted-foreground">{a.localita}</span></span>
                        <span className="shrink-0 text-right text-xs tabular-nums text-muted-foreground">{a.ordini} ord. · {formatEuro(a.totale)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="min-w-0 text-xs text-muted-foreground">→ {nomeCliente.get(clientiScelti[k] ?? "") ?? "N/D"}</span>
                        <Button variant="ghost" size="sm" className="h-11 shrink-0" onClick={() => setScelte((s) => ({ ...s, [k]: "" }))}>Cambia</Button>
                      </div>
                    </li>
                  );
                })}
              </Elenco>
            )}
          </div>

          {gruppiFuori.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-medium">Ordini che restano fuori</h3>
              {gruppiFuori.map(({ e, lista }) => (
                <Elenco key={e} titolo={`${ETICHETTE[e]}: ${lista.length} · ${formatEuro(somma(lista))}`} aperto={e !== "senza_cliente" && lista.length <= 5}>
                  {lista.map((p) => (
                    <li key={p.ordine.numero} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0">{p.ordine.numero} · {dataIt(p.ordine.data)} · {p.ordine.cliente}</span>
                        <span className="shrink-0 text-right tabular-nums">{formatEuro(p.ordine.totale)}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">{p.dettaglio}</p>
                      {e === "possibile_doppione" && (
                        <Button variant="outline" size="sm" className="h-11" onClick={() => setComunque((s) => new Set(s).add(p.ordine.numero))}>
                          Non è un doppione: importa
                        </Button>
                      )}
                    </li>
                  ))}
                </Elenco>
              ))}
            </div>
          )}

          <div className="space-y-2">
            <h3 className="text-sm font-medium">Fatturato Zuegg per mese, come apparirà nelle statistiche</h3>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground">
                  <th className="py-1 text-left font-normal">Mese</th>
                  <th className="py-1 text-right font-normal">Entra</th>
                  <th className="py-1 text-right font-normal">Fuori</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {mesi.filter((m) => m.ordini > 0).map((m) => (
                  <tr key={m.mese}>
                    <td className="py-1">{m.mese}</td>
                    <td className="py-1 text-right">{formatEuro(m.entrano)}</td>
                    <td className="py-1 text-right text-muted-foreground">{m.fuori ? formatEuro(m.fuori) : "—"}</td>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td className="py-1">Anno</td>
                  <td className="py-1 text-right">{formatEuro(Math.round(mesi.reduce((s, m) => s + m.entrano * 100, 0)) / 100)}</td>
                  <td className="py-1 text-right text-muted-foreground">{formatEuro(Math.round(mesi.reduce((s, m) => s + m.fuori * 100, 0)) / 100)}</td>
                </tr>
              </tbody>
            </table>
            <p className="text-xs text-muted-foreground">
              Contano tutti gli ordini tranne lo stand-by{sospesi.length ? ` (${sospesi.map((o) => `${o.numero} ${o.cliente}, ${formatEuro(o.totale)}`).join("; ")})` : ""}.
            </p>
          </div>

          {stato.senzaNotifiche !== true && (
            <p className="text-sm text-warning">
              In attesa dell'aggiornamento del database (migrazione 0037 in Lovable): senza, ogni ordine importato manderebbe una notifica push. L'import resta bloccato.
            </p>
          )}

          {pronti.length > 0 && (
            <Button className="h-11 w-full sm:w-auto" disabled={!!avanzamento || stato.senzaNotifiche !== true} onClick={() => setConferma(true)}>
              {avanzamento ? `Import in corso: ${avanzamento}` : `Importa ${pronti.length} ordini · ${formatEuro(somma(pronti))}`}
            </Button>
          )}
        </>
      )}

      {importati.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Rifai da capo</h3>
          <p className="text-xs text-muted-foreground">
            {importati.length} ordini creati da questo import ({formatEuro(totaleImportati)}). Annullando si eliminano definitivamente, con righe e provvigioni,
            e si azzerano le scelte dei clienti. Gli ordini inseriti a mano non si toccano.
          </p>
          <Button variant="outline" className="h-11 w-full border-destructive/40 text-destructive sm:w-auto" disabled={!!avanzamento} onClick={() => setRifai(true)}>
            {avanzamento?.startsWith("Annullamento") ? avanzamento : "Annulla import e rifai"}
          </Button>
        </div>
      )}

      <AlertDialog open={rifai} onOpenChange={(v) => { setRifai(v); if (!v) setTestoRifai(""); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Annullare l'import degli ordini Zuegg?</AlertDialogTitle>
            <AlertDialogDescription>
              {importati.length} ordini importati ({formatEuro(totaleImportati)}) spariscono per sempre, anche dal cestino, con righe e provvigioni.
              Poi potrai rifare l'import da capo. Per confermare scrivi RIFAI.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input className="h-11" value={testoRifai} onChange={(e) => setTestoRifai(e.target.value)} placeholder="RIFAI" aria-label="Scrivi RIFAI per confermare" autoCapitalize="characters" />
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">Annulla</AlertDialogCancel>
            <Button variant="destructive" className="h-11" disabled={testoRifai.trim().toUpperCase() !== "RIFAI"} onClick={annullaImport}>
              Elimina e rifai
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={conferma} onOpenChange={setConferma}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Importare gli ordini Zuegg?</AlertDialogTitle>
            <AlertDialogDescription>
              Inserisco {pronti.length} ordini per {formatEuro(somma(pronti))}, con le righe prodotto e i prezzi netti del file.
              {presenti.length ? ` ${presenti.length} già nel CRM non si toccano.` : ""}
              {fuori.length ? ` ${fuori.length} restano fuori finché non sistemi quanto indicato.` : ""} Nessuna notifica e nessuna email all'azienda.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">Annulla</AlertDialogCancel>
            <Button className="h-11" onClick={importa}>Importa</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
