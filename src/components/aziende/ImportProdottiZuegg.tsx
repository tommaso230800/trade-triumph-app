import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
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
import { isCodiceDuplicato, messaggioCodiceDuplicato, normCodiceProdotto } from "@/lib/codiceProdotto";
import { useDatiImport, type RigaProdottoZuegg } from "@/lib/datiImport";
import {
  classificaRighe,
  gruppoPezzi,
  nuoviProdotti,
  type AliasProdotto,
  type Brand,
  type ProdottoEsistente,
  type ReportImport,
} from "@/lib/importProdottiZuegg";

/**
 * Import una tantum dei prodotti Zuegg/Skipper verificati dall'agente
 * (03/12/2026), letti dal file che sceglie lui, senza doppioni. Prima mostra il report in sola lettura
 * (righe A già presenti, B da abbinare, C nuove, doppioni già nel catalogo);
 * importa solo dopo la conferma esplicita. Si può rilanciare: le righe già
 * importate diventano A e non si inseriscono di nuovo. Da rimuovere a lavoro
 * finito.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- tabelle e funzioni non ancora nei tipi generati */
const db = supabase as unknown as {
  from: (t: string) => any;
  rpc: (f: string, a?: Record<string, unknown>) => any;
};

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
  zuegg: { id: string; nome: string }[];
  prodotti: ProdottoEsistente[];
  alias: AliasProdotto[];
  aliasDisponibile: boolean;
  brands: Brand[];
  /** null: funzione non ancora nel database (migrazione da applicare). */
  blocco: boolean | null;
  /** Doppioni di codice tra i prodotti attivi delle ALTRE aziende (bloccano l'indice unico). */
  doppiAltre: { azienda: string; codice: string; n: number }[];
};

async function caricaStato(aziendaId: string): Promise<Stato> {
  const [zuegg, prodotti, aliasRes, brands, bloccoRes, tutti, aziende] = await Promise.all([
    leggiTutti<{ id: string; nome: string }>((f, t) =>
      db.from("aziende").select("id, nome").ilike("nome", "%zuegg%").is("deleted_at", null).order("id").range(f, t)),
    leggiTutti<ProdottoEsistente>((f, t) =>
      db.from("prodotti").select("id, nome, codice, formato, brand_id, pezzi_per_cartone, prezzo_listino, deleted_at")
        .eq("azienda_id", aziendaId).order("id").range(f, t)),
    leggiTutti<AliasProdotto>((f, t) =>
      db.from("prodotti_alias").select("prodotto_id, codice_fornitore").eq("azienda_id", aziendaId).order("id").range(f, t))
      .then((alias) => ({ alias, ok: true }), () => ({ alias: [] as AliasProdotto[], ok: false })),
    leggiTutti<Brand>((f, t) => db.from("brands").select("id, name, azienda_id").order("id").range(f, t)),
    db.rpc("stato_blocco_codici_prodotti").then((r: { data: boolean | null; error: unknown }) => (r.error ? null : !!r.data)),
    leggiTutti<{ azienda_id: string; codice: string | null }>((f, t) =>
      db.from("prodotti").select("azienda_id, codice").neq("azienda_id", aziendaId).is("deleted_at", null)
        .not("codice", "is", null).order("id").range(f, t)),
    leggiTutti<{ id: string; nome: string }>((f, t) => db.from("aziende").select("id, nome").order("id").range(f, t)),
  ]);
  const conta = new Map<string, { azienda_id: string; codice: string; n: number }>();
  for (const p of tutti) {
    const k = normCodiceProdotto(p.codice);
    if (!k) continue;
    const key = `${p.azienda_id}|${k}`;
    const g = conta.get(key) ?? { azienda_id: p.azienda_id, codice: p.codice!, n: 0 };
    g.n++;
    conta.set(key, g);
  }
  const nomi = new Map(aziende.map((a) => [a.id, a.nome]));
  const doppiAltre = [...conta.values()].filter((g) => g.n > 1)
    .map((g) => ({ azienda: nomi.get(g.azienda_id) ?? "Azienda sconosciuta", codice: g.codice, n: g.n }));
  return { zuegg, prodotti, alias: aliasRes.alias, aliasDisponibile: aliasRes.ok, brands, blocco: bloccoRes, doppiAltre };
}

const CAMPI: Record<string, string> = { codice: "codice", formato: "formato", brand_id: "marchio", prezzo_listino: "listino a pezzo" };

const nomeProdotto = (p: ProdottoEsistente) => `${p.codice ? `[${p.codice}] ` : ""}${p.nome}`;

function Elenco({ titolo, children, aperto = false }: { titolo: string; children: React.ReactNode; aperto?: boolean }) {
  return (
    <Collapsible defaultOpen={aperto}>
      <CollapsibleTrigger className="group flex min-h-11 w-full items-center justify-between gap-2 text-left text-sm font-medium">
        {titolo}
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="space-y-2 pb-2 text-sm">{children}</ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

type Props = {
  azienda: { id: string; nome: string };
  /** Apre "Unifica prodotti" con i prodotti già selezionati. */
  onUnifica: (ids: string[]) => void;
};

/** Senza file non mostra nulla: la scelta del file è nel riquadro degli ordini Zuegg. */
export function ImportProdottiZuegg(props: Props) {
  const dati = useDatiImport("zuegg");
  return dati ? <PannelloProdottiZuegg {...props} prodottiFile={dati.prodotti} /> : null;
}

function PannelloProdottiZuegg({ azienda, onUnifica, prodottiFile }: Props & { prodottiFile: RigaProdottoZuegg[] }) {
  const qc = useQueryClient();
  const [pezziExtra, setPezziExtra] = useState<Record<string, string>>({});
  const [conferma, setConferma] = useState(false);
  const [inCorso, setInCorso] = useState(false);

  const { data: stato, isLoading, error, refetch } = useQuery({
    queryKey: ["import-prodotti-zuegg", azienda.id],
    queryFn: () => caricaStato(azienda.id),
  });

  const pezziValidi = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(pezziExtra)) {
      const n = Number(v);
      if (Number.isInteger(n) && n > 0) out[k] = n;
    }
    return out;
  }, [pezziExtra]);

  const report: ReportImport | null = useMemo(
    () => (stato ? classificaRighe(prodottiFile, stato.prodotti, stato.alias, { aziendaId: azienda.id, brands: stato.brands, pezziExtra: pezziValidi }) : null),
    [stato, azienda.id, pezziValidi, prodottiFile],
  );

  const gruppiSenzaPezzi = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of report?.senzaPezzi ?? []) m.set(gruppoPezzi(c.riga), (m.get(gruppoPezzi(c.riga)) ?? 0) + 1);
    // anche i gruppi appena compilati restano visibili per poterli correggere
    for (const c of report?.C ?? []) if (pezziValidi[gruppoPezzi(c.riga)]) m.set(gruppoPezzi(c.riga), (m.get(gruppoPezzi(c.riga)) ?? 0) + 1);
    return [...m.entries()];
  }, [report, pezziValidi]);

  if (isLoading) {
    return (
      <section className="space-y-3 rounded-xl border bg-card p-4 shadow-card sm:p-6">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-16 w-full" />
      </section>
    );
  }
  if (error || !stato || !report) {
    return (
      <section className="space-y-3 rounded-xl border bg-card p-4 shadow-card sm:p-6">
        <h2 className="text-base font-semibold">Import prodotti Zuegg</h2>
        <p className="text-sm text-muted-foreground">Non sono riuscito a leggere il catalogo. Controlla la connessione e riprova.</p>
        <Button variant="outline" className="h-11" onClick={() => refetch()}>Riprova</Button>
      </section>
    );
  }

  const doppiZuegg = report.doppioniCodice.length + report.doppioniNome.length;
  const tuttoFatto = report.A.length === prodottiFile.length && doppiZuegg === 0 && stato.blocco === true;
  if (tuttoFatto) return null;

  const piuZuegg = stato.zuegg.length !== 1;
  const daFare = report.C.length + report.B.length;

  const importa = async () => {
    setConferma(false);
    setInCorso(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Accesso scaduto: rientra e riprova.");
      // Si ricontrolla tutto sul catalogo di adesso: niente doppioni anche se nel frattempo è cambiato qualcosa.
      const fresco = await caricaStato(azienda.id);
      if (fresco.zuegg.length !== 1) throw new Error(`Trovate ${fresco.zuegg.length} aziende Zuegg: import fermato.`);
      const r = classificaRighe(prodottiFile, fresco.prodotti, fresco.alias, { aziendaId: azienda.id, brands: fresco.brands, pezziExtra: pezziValidi });
      const nuovi = nuoviProdotti(r, fresco.brands, azienda.id);
      let inseriti = 0;
      for (let i = 0; i < nuovi.length; i += 50) {
        const blocco = nuovi.slice(i, i + 50).map((p) => ({ ...p, azienda_id: azienda.id, user_id: user.id }));
        const { error: e } = await supabase.from("prodotti").insert(blocco);
        if (e) throw isCodiceDuplicato(e) ? new Error(messaggioCodiceDuplicato()) : e;
        inseriti += blocco.length;
      }
      let aggiornati = 0;
      for (const b of r.B) {
        const { error: e } = await supabase.from("prodotti").update(b.aggiorna as never).eq("id", b.prodotto.id).is("deleted_at", null);
        if (e) throw isCodiceDuplicato(e) ? new Error(messaggioCodiceDuplicato(b.riga.codice)) : e;
        aggiornati++;
      }
      await qc.invalidateQueries({ queryKey: ["prodotti"] });
      await refetch();
      toast.success(`Zuegg: ${inseriti} prodotti nuovi, ${aggiornati} completati col codice, ${r.A.length} già presenti. Nessun doppione.`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : (e as { message?: string })?.message;
      toast.error(`Import interrotto. ${msg ?? "Riprova"}. Puoi rilanciarlo: i prodotti già inseriti non si duplicano.`);
      await qc.invalidateQueries({ queryKey: ["prodotti"] });
      void refetch();
    } finally {
      setInCorso(false);
    }
  };

  const attivaBlocco = async () => {
    const { data, error: e } = await db.rpc("attiva_blocco_codici_prodotti");
    if (e) {
      toast.error("Blocco non attivato: il database non è ancora aggiornato. Riprova più tardi.");
    } else if (data === "attivato" || data === "attivo") {
      toast.success("Blocco doppioni attivo: ogni codice può esistere una sola volta per azienda.");
    } else {
      toast.error("Ci sono ancora codici doppi: uniscili con Unifica prodotti, poi riprova.");
    }
    void refetch();
  };

  return (
    <section className="space-y-6 rounded-xl border bg-card p-4 shadow-card sm:p-6">
      <div className="space-y-2">
        <h2 className="text-base font-semibold">Import prodotti Zuegg</h2>
        <p className="text-xs text-muted-foreground">File scelto: {prodottiFile.length} righe. Nessun ordine viene creato.</p>
      </div>

      {piuZuegg ? (
        <div className="space-y-2">
          <p className="text-sm font-medium text-destructive">
            {stato.zuegg.length === 0 ? "Nessuna azienda Zuegg attiva trovata." : `Ci sono ${stato.zuegg.length} aziende Zuegg: import fermato.`}
          </p>
          <ul className="space-y-1 text-sm">
            {stato.zuegg.map((a) => <li key={a.id}>{a.nome} <span className="text-xs text-muted-foreground">({a.id.slice(0, 8)})</span></li>)}
          </ul>
        </div>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-3">
            {[
              { k: "A · già presenti", v: report.A.length },
              { k: "B · da abbinare", v: report.B.length },
              { k: "C · nuovi", v: report.C.length + report.senzaPezzi.length },
            ].map((x) => (
              <div key={x.k} className="space-y-1">
                <dt className="text-xs text-muted-foreground">{x.k}</dt>
                <dd className="text-3xl font-bold tracking-tight tabular-nums">{x.v}</dd>
              </div>
            ))}
          </dl>

          <div className="space-y-2">
            {report.B.length > 0 && (
              <Elenco titolo={`Da abbinare (B): ${report.B.length}`} aperto>
                {report.B.map((b) => (
                  <li key={b.riga.codice} className="space-y-1">
                    <p>{b.riga.nome} <span className="text-xs text-muted-foreground">{b.riga.codice}</span></p>
                    <p className="text-xs text-muted-foreground">
                      → al prodotto esistente "{b.prodotto.nome}": {Object.keys(b.aggiorna).map((k) => CAMPI[k] ?? k).join(", ")}
                    </p>
                  </li>
                ))}
              </Elenco>
            )}
            {report.daDecidere.length > 0 && (
              <Elenco titolo={`Da decidere a mano (non importati): ${report.daDecidere.length}`} aperto>
                {report.daDecidere.map((d) => (
                  <li key={d.riga.codice} className="space-y-1">
                    <p>{d.riga.nome} <span className="text-xs text-muted-foreground">{d.riga.codice}</span></p>
                    <p className="text-xs text-muted-foreground">Somiglia a: {d.candidati.map((p) => p.nome).join(" · ")}</p>
                  </li>
                ))}
              </Elenco>
            )}
            {report.C.length > 0 && (
              <Elenco titolo={`Nuovi con pezzi per cartone: ${report.C.length}`}>
                {report.C.map((c) => (
                  <li key={c.riga.codice} className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0">{c.riga.nome} <span className="text-xs text-muted-foreground">{c.riga.codice}</span></span>
                    <span className="shrink-0 text-right text-xs tabular-nums text-muted-foreground">{c.pezzi} pz · {formatEuro(c.prezzo ?? 0)}/pz</span>
                  </li>
                ))}
              </Elenco>
            )}
            {report.A.length > 0 && (
              <Elenco titolo={`Già presenti (A): ${report.A.length}`}>
                {report.A.map((a) => (
                  <li key={a.riga.codice}>
                    {a.riga.nome} <span className="text-xs text-muted-foreground">{a.riga.codice}{a.via === "alias" ? " · da corrispondenze" : ""}</span>
                  </li>
                ))}
              </Elenco>
            )}
            {report.nelCestino.length > 0 && (
              <Elenco titolo={`Stesso codice nel cestino: ${report.nelCestino.length}`}>
                {report.nelCestino.map((x) => <li key={x.riga.codice}>{nomeProdotto(x.prodotto)}</li>)}
              </Elenco>
            )}
          </div>

          {gruppiSenzaPezzi.length > 0 && (
            <div className="space-y-3">
              <div className="space-y-1">
                <h3 className="text-sm font-medium">Senza pezzi per cartone: {report.senzaPezzi.length}</h3>
                <p className="text-xs text-muted-foreground">
                  Restano fuori finché non indichi i pezzi: il listino è a pezzo e non va inventato. Quando li sai, scrivili qui e rilancia l'import.
                </p>
              </div>
              <ul className="space-y-2">
                {gruppiSenzaPezzi.map(([g, n]) => (
                  <li key={g} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 text-sm">{g} <span className="text-xs text-muted-foreground tabular-nums">({n})</span></span>
                    <Input
                      inputMode="numeric"
                      className="h-11 w-24 text-right tabular-nums"
                      placeholder="pz"
                      aria-label={`Pezzi per cartone ${g}`}
                      value={pezziExtra[g] ?? ""}
                      onChange={(e) => setPezziExtra((s) => ({ ...s, [g]: e.target.value.replace(/\D/g, "") }))}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="space-y-2">
            <h3 className="text-sm font-medium">Doppioni già nel catalogo Zuegg: {doppiZuegg}</h3>
            {doppiZuegg === 0 ? (
              <p className="text-xs text-muted-foreground">Nessun codice o nome ripetuto tra i prodotti attivi.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {[...report.doppioniCodice.map((g) => ({ tipo: "stesso codice", g })), ...report.doppioniNome.map((g) => ({ tipo: "stesso nome", g }))].map(({ tipo, g }) => (
                  <li key={`${tipo}-${g.map((p) => p.id).join()}`} className="flex items-center justify-between gap-3">
                    <span className="min-w-0">
                      {g.map(nomeProdotto).join(" · ")} <span className="text-xs text-muted-foreground">({tipo})</span>
                    </span>
                    <Button variant="outline" size="sm" className="h-11 shrink-0" onClick={() => onUnifica(g.map((p) => p.id))}>Unifica</Button>
                  </li>
                ))}
              </ul>
            )}
            {!stato.aliasDisponibile && (
              <p className="text-xs text-muted-foreground">Rubrica corrispondenze prodotti non presente nel database: controllati solo i codici del catalogo.</p>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-medium">Blocco doppioni</h3>
            {stato.blocco === true ? (
              <p className="text-xs text-muted-foreground">Attivo: ogni codice può esistere una sola volta tra i prodotti di un'azienda.</p>
            ) : stato.blocco === null ? (
              <p className="text-xs text-muted-foreground">In attesa dell'aggiornamento del database (migrazione 0036 da applicare in Lovable).</p>
            ) : doppiZuegg > 0 || stato.doppiAltre.length > 0 ? (
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Non attivo: prima vanno uniti i codici doppi con Unifica prodotti.</p>
                {stato.doppiAltre.length > 0 && (
                  <ul className="space-y-1 text-xs text-muted-foreground">
                    {stato.doppiAltre.map((d) => <li key={`${d.azienda}-${d.codice}`}>{d.azienda}: codice {d.codice} su {d.n} prodotti</li>)}
                  </ul>
                )}
              </div>
            ) : (
              <Button variant="outline" className="h-11" onClick={attivaBlocco}>Attiva blocco doppioni</Button>
            )}
          </div>

          {daFare > 0 && (
            <Button className="h-11 w-full sm:w-auto" disabled={inCorso} onClick={() => setConferma(true)}>
              {inCorso ? "Import in corso…" : `Importa ${report.C.length} nuovi${report.B.length ? ` e completa ${report.B.length}` : ""}`}
            </Button>
          )}
        </>
      )}

      <AlertDialog open={conferma} onOpenChange={setConferma}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Importare i prodotti Zuegg?</AlertDialogTitle>
            <AlertDialogDescription>
              Inserisco {report.C.length} prodotti nuovi{report.B.length ? ` e aggiungo il codice a ${report.B.length} ${report.B.length === 1 ? "prodotto esistente" : "prodotti esistenti"}` : ""}.
              {" "}{report.A.length} già presenti non si toccano{report.senzaPezzi.length ? `, ${report.senzaPezzi.length} senza pezzi per cartone restano fuori` : ""}.
              Nessun ordine viene creato.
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
