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
import { useDatiImport, type ArticoloRicola, type ClienteRicolaDaCreare, type DatiImport, type OrdineRicola } from "@/lib/datiImport";
import { ScegliFileImport } from "./ScegliFileImport";
import type { AliasClienteCrm } from "@/lib/importOrdiniZuegg";
import {
  PRODOTTO_DA_CREARE,
  abbinaArticoli,
  abbinaClientiRicola,
  chiaveSedeRicola,
  clientiDaCreare,
  daNotaAnnullato,
  fatturatoPerMeseRicola,
  notaAnnullato,
  ordiniAnnullatiDaImport,
  ordiniDaAnnullare,
  ordiniImportatiRicola,
  pianificaOrdiniRicola,
  prodottoNuovo,
  risolviArticoli,
  testataOrdineRicola,
  type AbbinamentoArticolo,
  type ClienteConPiva,
  type EsitoOrdineRicola,
  type OrdineRicolaCrm,
  type OrdineRicolaPianificato,
  type ProdottoRicolaCrm,
  type SceltaArticolo,
} from "@/lib/importOrdiniRicola";

/**
 * Import una tantum degli ordini Ricola 2026 dal portale agenti (08/12/2026),
 * letti dal file che sceglie l'agente,
 * al posto degli ordini Ricola 2026 inseriti a mano (che passano ad "annullato",
 * reversibile). Prima il report in sola lettura, poi tutto con una conferma.
 * Nessuna notifica e nessuna email. Da rimuovere a lavoro finito.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- funzioni non ancora nei tipi generati */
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
  ordiniFile: OrdineRicola[];
  articoliFile: ArticoloRicola[];
  prodotti: ProdottoRicolaCrm[];
  clienti: ClienteConPiva[];
  daCreare: ClienteRicolaDaCreare[];
  alias: AliasClienteCrm[];
  esistenti: OrdineRicolaCrm[];
  /** null: migrazione 0037 non ancora applicata (partirebbero le notifiche). */
  senzaNotifiche: boolean | null;
};

async function caricaStato(aziendaId: string, file: DatiImport["ricola"]): Promise<Stato> {
  const [prodotti, clienti, alias, esistenti, senzaNotifiche] = await Promise.all([
    leggiTutti<ProdottoRicolaCrm>((f, t) =>
      db.from("prodotti").select("id, codice, nome, pezzi_per_cartone, prezzo_listino, prezzo_vendita").eq("azienda_id", aziendaId).is("deleted_at", null).order("id").range(f, t)),
    leggiTutti<ClienteConPiva>((f, t) => db.from("clienti").select("id, nome, citta, partita_iva").is("deleted_at", null).order("id").range(f, t)),
    leggiTutti<AliasClienteCrm>((f, t) =>
      db.from("clienti_alias").select("cliente_id, denominazione_alternativa, azienda_id").order("id").range(f, t)).catch(() => [] as AliasClienteCrm[]),
    leggiTutti<OrdineRicolaCrm>((f, t) =>
      db.from("ordini").select("id, codice, cliente_id, data_ordine, totale, deleted_at, note, status").eq("azienda_id", aziendaId).order("id").range(f, t)),
    db.rpc("import_storico_ordini_pronto").then((r: { data: boolean | null; error: unknown }) => (r.error ? null : r.data === true)),
  ]);
  return { ordiniFile: file.ordini, articoliFile: file.articoli, daCreare: file.clienti, prodotti, clienti, alias, esistenti, senzaNotifiche };
}

const ETICHETTE: Record<Exclude<EsitoOrdineRicola, "pronto" | "gia_presente">, string> = {
  senza_cliente: "Cliente da scegliere",
  articoli_da_sistemare: "Articoli da sistemare",
  solo_promo: "Solo materiale promozionale",
  nel_cestino: "Nel cestino",
};

const somma = (xs: OrdineRicolaPianificato[]) => Math.round(xs.reduce((s, p) => s + p.ordine.totale * 100, 0)) / 100;
const sommaCrm = (xs: OrdineRicolaCrm[]) => Math.round(xs.reduce((s, o) => s + Number(o.totale ?? 0) * 100, 0)) / 100;
const dataIt = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "N/D");
const messaggio = (e: unknown) => (e instanceof Error ? e.message : (e as { message?: string })?.message) ?? "riprova";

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

/** Riga articolo: codice, descrizione, quanto vale nel file. */
function TestaArticolo({ a }: { a: AbbinamentoArticolo }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="min-w-0">
        <span className="tabular-nums">{a.articolo.codice}</span> · {a.articolo.nome}
      </span>
      <span className="shrink-0 text-right text-xs tabular-nums text-muted-foreground">{a.righe} righe · {formatEuro(a.netto)}</span>
    </div>
  );
}

export function ImportOrdiniRicola({ azienda }: { azienda: { id: string; nome: string } }) {
  const dati = useDatiImport("ricola");
  return dati
    ? <PannelloOrdiniRicola azienda={azienda} file={dati} />
    : <ScegliFileImport tipo="ricola" titolo="Import ordini Ricola" nomeFile="Import Ricola 2026" />;
}

function PannelloOrdiniRicola({ azienda, file }: { azienda: { id: string; nome: string }; file: DatiImport["ricola"] }) {
  const qc = useQueryClient();
  const chiaveClienti = `import-ordini-ricola-clienti:${azienda.id}`;
  const chiaveArticoli = `import-ordini-ricola-articoli:${azienda.id}`;
  const [scelte, setScelte] = useState<Record<string, string>>(() => {
    try { return JSON.parse(localStorage.getItem(chiaveClienti) || "{}"); } catch { return {}; }
  });
  const [scelteArticoli, setScelteArticoli] = useState<Record<string, SceltaArticolo>>(() => {
    try { return JSON.parse(localStorage.getItem(chiaveArticoli) || "{}"); } catch { return {}; }
  });
  useEffect(() => {
    try {
      localStorage.setItem(chiaveClienti, JSON.stringify(scelte));
      localStorage.setItem(chiaveArticoli, JSON.stringify(scelteArticoli));
    } catch { /* storage non disponibile */ }
  }, [chiaveClienti, chiaveArticoli, scelte, scelteArticoli]);
  const [conferma, setConferma] = useState(false);
  const [avanzamento, setAvanzamento] = useState<string | null>(null);
  const [rifai, setRifai] = useState(false);
  const [testoRifai, setTestoRifai] = useState("");
  /** Clienti da creare che l'agente preferisce scegliere a mano (nome del cliente nel file). */
  const [nonCreare, setNonCreare] = useState<Set<string>>(new Set());
  const [confermaClienti, setConfermaClienti] = useState(false);

  const { data: stato, isLoading, error, refetch } = useQuery({
    queryKey: ["import-ordini-ricola", azienda.id],
    queryFn: () => caricaStato(azienda.id, file),
  });

  const articoli = useMemo(() => (stato ? abbinaArticoli(stato.articoliFile, stato.ordiniFile, stato.prodotti) : []), [stato]);
  const risolti = useMemo(() => (stato ? risolviArticoli(articoli, scelteArticoli, stato.prodotti) : new Map()), [stato, articoli, scelteArticoli]);
  const abbinamenti = useMemo(
    () => (stato ? abbinaClientiRicola(stato.ordiniFile, stato.clienti, stato.alias, azienda.id) : []),
    [stato, azienda.id],
  );
  const clientiScelti = useMemo(() => {
    const out: Record<string, string | null> = {};
    for (const a of abbinamenti) {
      const k = `${a.cliente}|${a.localita}`;
      // Solo gli abbinamenti sicuri valgono da soli; le proposte vanno confermate dall'agente.
      out[k] = k in scelte ? scelte[k] || null : a.esito === "auto" ? a.clienteId : null;
    }
    return out;
  }, [abbinamenti, scelte]);
  const piano = useMemo(
    () => (stato ? pianificaOrdiniRicola(stato.ordiniFile, { articoli: risolti, clientiScelti, esistenti: stato.esistenti }) : []),
    [stato, risolti, clientiScelti],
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
        <h2 className="text-base font-semibold">Import ordini Ricola</h2>
        <p className="text-sm text-muted-foreground">Non sono riuscito a leggere ordini, clienti e prodotti. Controlla la connessione e riprova.</p>
        <Button variant="outline" className="h-11" onClick={() => refetch()}>Riprova</Button>
      </section>
    );
  }

  const pronti = piano.filter((p) => p.esito === "pronto");
  const presenti = piano.filter((p) => p.esito === "gia_presente");
  const fuori = piano.filter((p) => p.esito !== "pronto" && p.esito !== "gia_presente");
  const daAnnullare = ordiniDaAnnullare(stato.esistenti);
  const importati = ordiniImportatiRicola(stato.esistenti);
  const annullatiPrima = ordiniAnnullatiDaImport(stato.esistenti);

  const sceltaDi = (a: AbbinamentoArticolo) => (a.esito === "codice" ? null : scelteArticoli[a.articolo.codice]);
  const risolto = (a: AbbinamentoArticolo) => risolti.get(a.articolo.codice);
  const daCreare = articoli.filter((a) => {
    const r = risolto(a);
    return r && r !== "salta" && r.prodottoId.startsWith(PRODOTTO_DA_CREARE);
  });
  const daCodificare = articoli.filter((a) => {
    const s = sceltaDi(a);
    return s?.tipo === "prodotto" && !stato.prodotti.find((p) => p.id === s.prodottoId)?.codice;
  });
  const conCodice = articoli.filter((a) => a.esito === "codice");
  // Senza soluzione, tranne quelli in cui l'agente sta scegliendo il prodotto (elenco "Codice da assegnare").
  const daSistemare = articoli.filter((a) => a.righe > 0 && risolto(a) == null && sceltaDi(a)?.tipo !== "prodotto");
  const saltati = articoli.filter((a) => risolto(a) === "salta");
  const senzaCodice = stato.prodotti.filter((p) => !p.codice?.trim());
  const opzioniSenzaCodice = senzaCodice.map((p) => ({ value: p.id, label: p.nome }));
  const nomeProdotto = new Map(stato.prodotti.map((p) => [p.id, p.nome]));

  const mesi = fatturatoPerMeseRicola(piano);
  const opzioniClienti = stato.clienti
    .map((c) => ({ value: c.id, label: c.citta ? `${c.nome} · ${c.citta}` : c.nome }))
    .sort((a, b) => a.label.localeCompare(b.label, "it"));
  const nomeCliente = new Map(stato.clienti.map((c) => [c.id, c.citta ? `${c.nome} · ${c.citta}` : c.nome]));
  const nuovi = clientiDaCreare(stato.daCreare, stato.clienti, clientiScelti).filter((x) => !nonCreare.has(x.dati.nome));
  const sediNuovi = new Set(nuovi.flatMap((x) => x.sediAperte));
  const daCreareDavvero = nuovi.filter((x) => !x.esistente);
  const clientiDaScegliere = abbinamenti.filter((a) => !clientiScelti[`${a.cliente}|${a.localita}`] && !sediNuovi.has(`${a.cliente}|${a.localita}`));
  const clientiAbbinati = abbinamenti.filter((a) => clientiScelti[`${a.cliente}|${a.localita}`]);
  const valoreSedi = (sedi: string[]) => {
    const xs = abbinamenti.filter((a) => sedi.includes(`${a.cliente}|${a.localita}`));
    return { ordini: xs.reduce((s, a) => s + a.ordini, 0), totale: Math.round(xs.reduce((s, a) => s + a.totale * 100, 0)) / 100 };
  };
  const usaCliente = (sedi: string[], id: string) => setScelte((s) => ({ ...s, ...Object.fromEntries(sedi.map((k) => [k, id])) }));

  /** Crea i clienti mancanti con i dati trovati online e li assegna alle loro sedi. Ricontrolla la partita IVA sullo stato di adesso. */
  const creaClienti = async () => {
    setConfermaClienti(false);
    setAvanzamento("Clienti…");
    let fatti = 0;
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Accesso scaduto: rientra e riprova");
      const fresco = await caricaStato(azienda.id, file);
      const nuoveScelte: Record<string, string> = {};
      for (const x of clientiDaCreare(fresco.daCreare, fresco.clienti, clientiScelti).filter((y) => !nonCreare.has(y.dati.nome))) {
        if (x.esistente) { for (const k of x.sediAperte) nuoveScelte[k] = x.esistente.id; continue; }
        setAvanzamento(`Cliente ${fatti + 1}`);
        const d = x.dati;
        const { data, error: e } = await supabase.from("clienti")
          .insert({ nome: d.nome, partita_iva: d.partita_iva, indirizzo: d.indirizzo, cap: d.cap, citta: d.citta, provincia: d.provincia, telefono: d.telefono, user_id: user.id } as never)
          .select("id").single();
        if (e || !data) throw new Error(`${d.nome}: ${e?.message ?? "non salvato"}`);
        for (const k of x.sediAperte) nuoveScelte[k] = (data as { id: string }).id;
        fatti++;
      }
      setScelte((s) => ({ ...s, ...nuoveScelte }));
      toast.success(`${fatti} clienti creati e abbinati alle loro sedi.`);
    } catch (e) {
      toast.error(`Creazione clienti interrotta dopo ${fatti}: ${messaggio(e)}. Puoi ripremere: quelli già creati si riconoscono dalla partita IVA.`);
    } finally {
      setAvanzamento(null);
      await qc.invalidateQueries();
      void refetch();
    }
  };
  const gruppiFuori = (Object.keys(ETICHETTE) as (keyof typeof ETICHETTE)[])
    .map((e) => ({ e, lista: fuori.filter((p) => p.esito === e) }))
    .filter((g) => g.lista.length);
  const scegliArticolo = (codice: string, s: SceltaArticolo) => setScelteArticoli((x) => ({ ...x, [codice]: s }));

  const importa = async () => {
    setConferma(false);
    setAvanzamento("Controllo…");
    let fatti = 0;
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Accesso scaduto: rientra e riprova");
      let fresco = await caricaStato(azienda.id, file);
      if (fresco.senzaNotifiche !== true) throw new Error("manca l'aggiornamento del database per le notifiche (migrazione 0037)");

      // 1. Prodotti: crea quelli nuovi, assegna il codice Ricola a quelli scelti che non l'hanno.
      const abb = abbinaArticoli(fresco.articoliFile, fresco.ordiniFile, fresco.prodotti);
      for (const a of abb) {
        if (a.esito === "codice") continue;
        const s = scelteArticoli[a.articolo.codice] ?? (a.esito === "nuovo" ? { tipo: "nuovo" as const, pezzi: a.pezziLetti } : null);
        if (s?.tipo === "nuovo" && s.pezzi && s.pezzi > 0 && a.righe > 0) {
          setAvanzamento(`Prodotto ${a.articolo.codice}`);
          const { error: e } = await supabase.from("prodotti")
            .insert({ ...prodottoNuovo(a.articolo, s.pezzi), azienda_id: azienda.id, user_id: user.id } as never);
          if (e) throw new Error(`prodotto ${a.articolo.codice}: ${e.message}`);
        } else if (s?.tipo === "prodotto") {
          const p = fresco.prodotti.find((x) => x.id === s.prodottoId);
          if (p && !p.codice?.trim()) {
            setAvanzamento(`Codice ${a.articolo.codice}`);
            const { error: e } = await supabase.from("prodotti").update({ codice: a.articolo.codice } as never).eq("id", p.id);
            if (e) throw new Error(`codice ${a.articolo.codice} a ${p.nome}: ${e.message}`);
          }
        }
      }

      // 2. Ordini Ricola 2026 inseriti a mano: annullati, con lo stato di prima nella nota.
      fresco = await caricaStato(azienda.id, file);
      const vecchi = ordiniDaAnnullare(fresco.esistenti);
      for (const [i, o] of vecchi.entries()) {
        setAvanzamento(`Annullo ${i + 1} di ${vecchi.length}`);
        const { error: e } = await db.from("ordini").update({ status: "annullato", note: notaAnnullato(o.status, o.note) }).eq("id", o.id);
        if (e) throw new Error(`annullamento ordine ${o.codice ?? o.id}: ${e.message}`);
      }

      // 3. Ordini del portale, sullo stato di adesso: quelli già importati si saltano.
      const art = risolviArticoli(abbinaArticoli(fresco.articoliFile, fresco.ordiniFile, fresco.prodotti), scelteArticoli, fresco.prodotti);
      const daFare = pianificaOrdiniRicola(fresco.ordiniFile, { articoli: art, clientiScelti, esistenti: fresco.esistenti }).filter((p) => p.esito === "pronto");
      if (daFare.some((p) => p.righe.some((r) => r.prodotto_id.startsWith(PRODOTTO_DA_CREARE)))) throw new Error("un prodotto nuovo non risulta creato");
      for (const p of daFare) {
        setAvanzamento(`Ordine ${fatti + 1} di ${daFare.length}`);
        const { data: ordine, error: e1 } = await supabase.from("ordini")
          .insert({ ...testataOrdineRicola(p), azienda_id: azienda.id, user_id: user.id } as never)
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
      toast.success(`Ricola: ${vecchi.length} ordini annullati, ${fatti} importati dal portale.`);
    } catch (e) {
      toast.error(`Import interrotto dopo ${fatti} ordini: ${messaggio(e)}. Puoi rilanciarlo: riparte da dove si è fermato.`);
    } finally {
      setAvanzamento(null);
      invalidaVociStatistiche();
      await qc.invalidateQueries();
      void refetch();
    }
  };

  /** Elimina DEFINITIVAMENTE gli ordini importati e riporta quelli annullati allo stato di prima. Prodotti e codici restano. */
  const annullaImport = async () => {
    setRifai(false);
    setTestoRifai("");
    setAvanzamento("Annullamento…");
    try {
      const fresco = await caricaStato(azienda.id, file);
      const ids = ordiniImportatiRicola(fresco.esistenti).map((o) => o.id);
      for (let i = 0; i < ids.length; i += 100) {
        const blocco = ids.slice(i, i + 100);
        setAvanzamento(`Annullamento ${Math.min(i + 100, ids.length)} di ${ids.length}`);
        const r1 = await db.from("order_email_sends").delete().in("ordine_id", blocco);
        if (r1.error) throw r1.error;
        const r2 = await db.from("commission_receipts").delete().eq("source", "ordine").in("source_id", blocco);
        if (r2.error) throw r2.error;
        for (let giro = 0; giro < 2; giro++) {
          const r3 = await db.from("ordini").delete().in("id", blocco);
          if (r3.error) throw r3.error;
        }
      }
      const daRipristinare = ordiniAnnullatiDaImport(fresco.esistenti);
      for (const [i, o] of daRipristinare.entries()) {
        setAvanzamento(`Ripristino ${i + 1} di ${daRipristinare.length}`);
        const prima = daNotaAnnullato(o.note)!;
        // Prima lo stato, con la nota "[Import storico]" ancora presente (niente notifica), poi la nota originale.
        const r1 = await db.from("ordini").update({ status: prima.status }).eq("id", o.id);
        if (r1.error) throw r1.error;
        const r2 = await db.from("ordini").update({ note: prima.note }).eq("id", o.id);
        if (r2.error) throw r2.error;
      }
      setScelte({});
      setScelteArticoli({});
      toast.success(`Import annullato: ${ids.length} ordini eliminati, ${daRipristinare.length} ripristinati.`);
    } catch (e) {
      toast.error(`Annullamento interrotto: ${messaggio(e)}. Puoi ripremere: riparte da dove si è fermato.`);
    } finally {
      setAvanzamento(null);
      invalidaVociStatistiche();
      await qc.invalidateQueries();
      void refetch();
    }
  };

  const pezziInput = (a: AbbinamentoArticolo) => {
    const s = scelteArticoli[a.articolo.codice];
    const v = s?.tipo === "nuovo" ? s.pezzi : a.pezziLetti;
    return (
      <label className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
        Pezzi per {a.articolo.unita === "CT" ? "cartone" : "unità"}
        <Input
          type="number"
          inputMode="numeric"
          min={1}
          className="h-11 w-24 text-right tabular-nums"
          value={v ?? ""}
          onChange={(e) => scegliArticolo(a.articolo.codice, { tipo: "nuovo", pezzi: Number(e.target.value) || null })}
          aria-label={`Pezzi per ${a.articolo.nome}`}
        />
      </label>
    );
  };

  return (
    <section className="space-y-6 rounded-xl border bg-card p-4 shadow-card sm:p-6">
      <div className="space-y-2">
        <h2 className="text-base font-semibold">Import ordini Ricola</h2>
        <p className="text-xs text-muted-foreground">
          Portale Ricola, ordini dal 15/01 al 30/11/2026: {stato.ordiniFile.length} ordini, {formatEuro(somma(piano))}. Netti di ogni riga, articoli abbinati per codice.
          Sostituiscono gli ordini Ricola 2026 inseriti a mano, che passano ad annullato.
        </p>
      </div>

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
        <h3 className="text-sm font-medium">Articoli</h3>
        {daSistemare.length > 0 && (
          <Elenco titolo={`Da sistemare: ${daSistemare.length}`} aperto>
            {daSistemare.map((a) => (
              <li key={a.articolo.codice} className="space-y-2">
                <TestaArticolo a={a} />
                <p className="text-xs text-muted-foreground">{a.motivo}</p>
                {a.esito === "proposta" && a.prodotto && (
                  <Button variant="outline" size="sm" className="h-auto min-h-11 w-full justify-start whitespace-normal text-left" onClick={() => scegliArticolo(a.articolo.codice, { tipo: "prodotto", prodottoId: a.prodotto!.id })}>
                    È {a.prodotto.nome}: assegna il codice
                  </Button>
                )}
                {a.esito === "proposta" && (
                  <Button variant="ghost" size="sm" className="h-11 w-full justify-start" onClick={() => scegliArticolo(a.articolo.codice, { tipo: "nuovo", pezzi: a.pezziLetti })}>
                    No, crea un prodotto nuovo
                  </Button>
                )}
                {(a.esito === "nuovo" || scelteArticoli[a.articolo.codice]?.tipo === "nuovo") && pezziInput(a)}
              </li>
            ))}
          </Elenco>
        )}
        {daCodificare.length > 0 && (
          <Elenco titolo={`Codice da assegnare a prodotti esistenti: ${daCodificare.length}`}>
            {daCodificare.map((a) => {
              const s = scelteArticoli[a.articolo.codice];
              return (
                <li key={a.articolo.codice} className="space-y-2">
                  <TestaArticolo a={a} />
                  <SearchableSelect
                    options={opzioniSenzaCodice}
                    value={s?.tipo === "prodotto" ? s.prodottoId : ""}
                    onValueChange={(v) => scegliArticolo(a.articolo.codice, { tipo: "prodotto", prodottoId: v })}
                    placeholder="Prodotto Ricola senza codice"
                    searchPlaceholder="Cerca prodotto…"
                    emptyMessage="Nessun prodotto senza codice"
                    className="h-11"
                  />
                  <Button variant="ghost" size="sm" className="h-11 w-full justify-start" onClick={() => scegliArticolo(a.articolo.codice, { tipo: "nuovo", pezzi: a.pezziLetti })}>
                    Crea invece un prodotto nuovo
                  </Button>
                </li>
              );
            })}
          </Elenco>
        )}
        {daCreare.length > 0 && (
          <Elenco titolo={`Prodotti nuovi da creare: ${daCreare.length}`}>
            {daCreare.map((a) => (
              <li key={a.articolo.codice} className="space-y-2">
                <TestaArticolo a={a} />
                {pezziInput(a)}
                {senzaCodice.length > 0 && (
                  <Button variant="ghost" size="sm" className="h-11 w-full justify-start" onClick={() => scegliArticolo(a.articolo.codice, { tipo: "prodotto", prodottoId: "" })}>
                    È un prodotto già nel catalogo senza codice
                  </Button>
                )}
              </li>
            ))}
          </Elenco>
        )}
        {saltati.length > 0 && (
          <Elenco titolo={`Materiale promozionale a 0 €, non importato: ${saltati.length}`}>
            {saltati.map((a) => (
              <li key={a.articolo.codice} className="space-y-2">
                <TestaArticolo a={a} />
                <Button variant="ghost" size="sm" className="h-11 w-full justify-start" onClick={() => scegliArticolo(a.articolo.codice, { tipo: "nuovo", pezzi: a.pezziLetti })}>
                  Crea il prodotto e importa anche queste righe a 0 €
                </Button>
              </li>
            ))}
          </Elenco>
        )}
        {conCodice.length > 0 && (
          <Elenco titolo={`Stesso codice nel catalogo: ${conCodice.length}`}>
            {conCodice.map((a) => (
              <li key={a.articolo.codice} className="space-y-1">
                <TestaArticolo a={a} />
                <p className="text-xs text-muted-foreground">→ {a.prodotto?.nome}</p>
              </li>
            ))}
          </Elenco>
        )}
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-medium">Clienti</h3>
        {nuovi.length > 0 && (
          <Elenco titolo={`Non nel CRM, dati trovati online: ${nuovi.length}`} aperto>
            {nuovi.map((x) => {
              const v = valoreSedi(x.sediAperte);
              const d = x.dati;
              return (
                <li key={d.nome} className="space-y-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 font-medium">{d.nome}</span>
                    <span className="shrink-0 text-right text-xs tabular-nums text-muted-foreground">{v.ordini} ord. · {formatEuro(v.totale)}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    <span className="tabular-nums">P.IVA {d.partita_iva ?? "N/D"}</span> · {[d.indirizzo, [d.cap, d.citta].filter(Boolean).join(" "), d.provincia].filter(Boolean).join(", ")}
                    {d.telefono ? ` · ${d.telefono}` : ""}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {x.sediAperte.length > 1 ? `${x.sediAperte.length} sedi di consegna (${x.sediAperte.map((k) => k.split("|")[1]).join(", ")}) · ` : ""}Fonte: {d.fonte}
                  </p>
                  {x.esistente ? (
                    <Button variant="outline" size="sm" className="h-auto min-h-11 w-full justify-start whitespace-normal text-left" onClick={() => usaCliente(x.sediAperte, x.esistente!.id)}>
                      Stessa partita IVA già nel CRM: usa {x.esistente.nome}
                    </Button>
                  ) : (
                    <Button variant="ghost" size="sm" className="h-11 w-full justify-start text-muted-foreground" onClick={() => setNonCreare((s) => new Set(s).add(d.nome))}>
                      Già nel CRM con altro nome: scelgo io
                    </Button>
                  )}
                </li>
              );
            })}
            {daCreareDavvero.length > 0 && (
              <li>
                <Button className="h-11 w-full sm:w-auto" disabled={!!avanzamento} onClick={() => setConfermaClienti(true)}>
                  {avanzamento?.startsWith("Client") ? `Creazione in corso: ${avanzamento}` : `Crea ${daCreareDavvero.length} clienti`}
                </Button>
              </li>
            )}
          </Elenco>
        )}
        {clientiDaScegliere.length > 0 && (
          <Elenco titolo={`Da scegliere o confermare: ${clientiDaScegliere.length}`} aperto>
            {clientiDaScegliere.map((a) => {
              const k = `${a.cliente}|${a.localita}`;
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
        {clientiAbbinati.length > 0 && (
          <Elenco titolo={`Abbinati: ${clientiAbbinati.length}`}>
            {clientiAbbinati.map((a) => {
              const k = `${a.cliente}|${a.localita}`;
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
                    <span className="min-w-0">{p.ordine.numero} · {dataIt(p.ordine.data)} · {p.ordine.destinatario}</span>
                    <span className="shrink-0 text-right tabular-nums">{formatEuro(p.ordine.totale)}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">{p.dettaglio}</p>
                </li>
              ))}
            </Elenco>
          ))}
        </div>
      )}

      {daAnnullare.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Ordini inseriti a mano che passano ad annullato</h3>
          <Elenco titolo={`${daAnnullare.length} ordini · ${formatEuro(sommaCrm(daAnnullare))}`}>
            {[...daAnnullare].sort((x, y) => (x.data_ordine ?? "").localeCompare(y.data_ordine ?? "")).map((o) => (
              <li key={o.id} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0">{o.codice ?? "N/D"} · {dataIt(o.data_ordine)} · {nomeCliente.get(o.cliente_id ?? "") ?? "N/D"}</span>
                <span className="shrink-0 text-right tabular-nums">{formatEuro(Number(o.totale ?? 0))}</span>
              </li>
            ))}
          </Elenco>
          <p className="text-xs text-muted-foreground">Restano nel CRM come annullati (fuori dalle statistiche), con lo stato di prima scritto nella nota.</p>
        </div>
      )}

      <div className="space-y-2">
        <h3 className="text-sm font-medium">Fatturato Ricola 2026 per mese, come apparirà nelle statistiche</h3>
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
      </div>

      {stato.senzaNotifiche !== true && (
        <p className="text-sm text-warning">
          In attesa dell'aggiornamento del database (migrazione 0037 in Lovable): senza, ogni ordine importato manderebbe una notifica push. L'import resta bloccato.
        </p>
      )}

      {(pronti.length > 0 || daAnnullare.length > 0) && (
        <Button className="h-11 w-full sm:w-auto" disabled={!!avanzamento || stato.senzaNotifiche !== true || !pronti.length} onClick={() => setConferma(true)}>
          {avanzamento && !/^(Annullamento|Ripristino|Client)/.test(avanzamento)
            ? `Import in corso: ${avanzamento}`
            : `Importa ${pronti.length} ordini · ${formatEuro(somma(pronti))}`}
        </Button>
      )}

      {(importati.length > 0 || annullatiPrima.length > 0) && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Rifai da capo</h3>
          <p className="text-xs text-muted-foreground">
            {importati.length} ordini creati da questo import ({formatEuro(sommaCrm(importati))}) e {annullatiPrima.length} annullati. Annullando, i primi si eliminano
            definitivamente e i secondi tornano com'erano. Prodotti creati e codici assegnati restano.
          </p>
          <Button variant="outline" className="h-11 w-full border-destructive/40 text-destructive sm:w-auto" disabled={!!avanzamento} onClick={() => setRifai(true)}>
            {avanzamento?.startsWith("Annullamento") || avanzamento?.startsWith("Ripristino") ? avanzamento : "Annulla import e rifai"}
          </Button>
        </div>
      )}

      <AlertDialog open={rifai} onOpenChange={(v) => { setRifai(v); if (!v) setTestoRifai(""); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Annullare l'import degli ordini Ricola?</AlertDialogTitle>
            <AlertDialogDescription>
              {importati.length} ordini importati ({formatEuro(sommaCrm(importati))}) spariscono per sempre, anche dal cestino, con righe e provvigioni.
              {annullatiPrima.length ? ` ${annullatiPrima.length} ordini inseriti a mano tornano allo stato di prima.` : ""} Per confermare scrivi RIFAI.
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

      <AlertDialog open={confermaClienti} onOpenChange={setConfermaClienti}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Creare {daCreareDavvero.length} clienti?</AlertDialogTitle>
            <AlertDialogDescription>
              {daCreareDavvero.map((x) => x.dati.nome).join(", ")}. Con ragione sociale, partita IVA e indirizzo trovati online (N/D dove non trovati):
              controllali nella scheda cliente. Ogni cliente viene abbinato alle sue sedi di consegna nel file Ricola.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">Annulla</AlertDialogCancel>
            <Button className="h-11" onClick={creaClienti}>Crea</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={conferma} onOpenChange={setConferma}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Importare gli ordini Ricola?</AlertDialogTitle>
            <AlertDialogDescription>
              {daAnnullare.length ? `Annullo ${daAnnullare.length} ordini Ricola 2026 inseriti a mano (${formatEuro(sommaCrm(daAnnullare))}). ` : ""}
              {daCreare.length ? `Creo ${daCreare.length} prodotti nuovi. ` : ""}
              {daCodificare.length ? `Assegno il codice Ricola a ${daCodificare.length} prodotti già nel catalogo (${daCodificare.map((a) => {
                const s = scelteArticoli[a.articolo.codice];
                return s?.tipo === "prodotto" ? nomeProdotto.get(s.prodottoId) : "";
              }).filter(Boolean).join(", ")}). ` : ""}
              Inserisco {pronti.length} ordini per {formatEuro(somma(pronti))}, con le righe e i netti del portale.
              {fuori.length ? ` ${fuori.length} restano fuori finché non sistemi quanto indicato.` : ""} Nessuna notifica e nessuna email.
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
