import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronDown, FileCheck2, Files, Bell, ShoppingBag, Inbox, MailOpen, Paperclip, RefreshCw, Search, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ListSkeleton } from "@/components/ui/page-skeleton";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { MailDettaglioVista } from "@/components/mail/MailDettaglioVista";
import { MailOggi } from "@/components/mail/MailOggi";
import { useAgenteEmailAbilitato } from "@/hooks/useAgenteEmail";
import { useAziende } from "@/hooks/useAziende";
import { useClienti } from "@/hooks/useClienti";
import { idMailDaRif, useElencoMail, useIgnoraMail, type FiltriMail } from "@/hooks/useMail";
import { oneOf, usePersistentState } from "@/hooks/usePersistentState";
import { quando } from "@/lib/agenteEmail";
import { CATEGORIE_FILTRO, chiNelCrm, ETICHETTA_CATEGORIA, STATO_MAIL, type MailRiepilogo, type VistaMail } from "@/lib/mail";
import { cn } from "@/lib/utils";

const VISTE: { k: VistaMail; t: string }[] = [
  { k: "oggi", t: "Oggi" },
  { k: "tutte", t: "Tutte" },
  { k: "da_verificare", t: "Da verificare" },
  { k: "da_abbinare", t: "Da abbinare" },
  { k: "collegate", t: "Collegate" },
  { k: "ignorate", t: "Ignorate" },
];
const TUTTE = "tutte";
const VUOTI = { mandante: "", cliente: "", categoria: "", dal: "", al: "" };
type Filtri = typeof VUOTI;
const filtriValidi = (v: unknown): v is Filtri => !!v && typeof v === "object" && Object.keys(VUOTI).every((k) => typeof (v as Record<string, unknown>)[k] === "string");

function RigaMail({ m, attiva, onApri }: { m: MailRiepilogo; attiva: boolean; onApri: () => void }) {
  const s = STATO_MAIL[m.stato];
  return (
    <li>
      <button
        type="button"
        onClick={onApri}
        aria-current={attiva ? "true" : undefined}
        className={cn("w-full min-w-0 space-y-1 px-4 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", attiva && "bg-muted")}
      >
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate text-xs text-muted-foreground">{m.inoltrata_da ? `${m.mittente ?? "N/D"} · inoltrata` : (m.mittente ?? "N/D")}</span>
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{quando(m.ricevuta)}</span>
        </span>
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{m.oggetto}</span>
          {m.allegati > 0 && <Paperclip className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label={`${m.allegati} allegati`} />}
        </span>
        <span className="flex items-center justify-between gap-3">
          <span className="min-w-0 truncate text-xs text-muted-foreground">
            {[...chiNelCrm(m).map((c) => c.etichetta), m.categorie.map((c) => ETICHETTA_CATEGORIA[c]).join(" + ")].join(" · ")}
          </span>
          <StatusBadge tone={s.tone} label={s.label} />
        </span>
      </button>
    </li>
  );
}

export default function Mail() {
  const { abilitato, isLoading: caricaUtente, configurato } = useAgenteEmailAbilitato();
  const [params, setParams] = useSearchParams();
  const id = params.get("id");
  const rif = params.get("rif");
  const [vista, setVista] = usePersistentState<VistaMail>("mail:vista", "oggi", oneOf("oggi", "tutte", "da_verificare", "da_abbinare", "collegate", "ignorate"));
  const [filtri, setFiltri] = usePersistentState<Filtri>("mail:filtri", VUOTI, filtriValidi);
  const [q, setQ] = useState("");
  const [qRitardata, setQRitardata] = useState("");
  const [rifErrore, setRifErrore] = useState<string | null>(null);
  const aziende = useAziende();
  const clienti = useClienti();

  useEffect(() => {
    const t = setTimeout(() => setQRitardata(q), 250);
    return () => clearTimeout(t);
  }, [q]);

  // Arrivo dalla Home ("Conferme da verificare"): vista e categoria dell'indirizzo
  // diventano i filtri dell'elenco, così tornando da una mail l'elenco resta filtrato.
  useEffect(() => {
    const v = params.get("vista");
    const cat = params.get("categoria");
    if (!v && !cat) return;
    if (VISTE.some((x) => x.k === v)) setVista(v as VistaMail);
    else if (cat && vista === "oggi") setVista("tutte");
    if (cat && CATEGORIE_FILTRO.some((x) => x.value === cat)) setFiltri({ ...VUOTI, categoria: cat });
    setQ("");
    const resto = new URLSearchParams(params);
    resto.delete("vista");
    resto.delete("categoria");
    setParams(resto, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  // Arrivo da un ordine o da una notifica: la mail si apre dal suo riferimento.
  useEffect(() => {
    if (!rif || !abilitato) return;
    idMailDaRif(rif)
      .then((trovata) => setParams({ id: trovata }, { replace: true }))
      .catch(() => setRifErrore("La mail di origine non è più disponibile nell'agente email."));
  }, [rif, abilitato, setParams]);

  const f: FiltriMail = { vista, q: qRitardata, ...filtri };
  const periodoErrato = vista !== "oggi" && !!filtri.al && filtri.dal > filtri.al;
  const elenco = useElencoMail(f, abilitato && !periodoErrato);
  const ignoraMail = useIgnoraMail();
  // "Ignora": la mail esce dalle code senza abbinarla a niente; si può annullare dal toast.
  const ignora = (m: MailRiepilogo, si = true) =>
    ignoraMail.mutate({ id: m.id, ignora: si }, {
      onSuccess: () => {
        if (si) toast.success("Mail ignorata", { description: m.oggetto, action: { label: "Annulla", onClick: () => ignora(m, false) } });
        else toast.success("Mail ripristinata");
      },
    });
  const attivi = Object.values(filtri).filter(Boolean).length;
  const apri = (nuovo: string | null) => {
    setParams(nuovo ? { id: nuovo } : {});
    if (nuovo && window.matchMedia("(max-width: 1023px)").matches) window.scrollTo({ top: 0 });
  };
  const c = elenco.data?.conteggi;
  const contatore = (k: VistaMail) => (!c ? null : k === "oggi" ? c.intervento : k === "tutte" ? c.tutte : k === "da_verificare" ? c.da_verificare : k === "da_abbinare" ? c.da_abbinare : k === "collegate" ? c.collegate : (c.ignorate ?? null));
  const cerca = (v: string) => {
    setQ(v);
    // La ricerca vale su tutte le mail: dal riepilogo si passa all'elenco.
    if (v && vista === "oggi") setVista("tutte");
  };
  const opzAziende = useMemo(() => [{ value: TUTTE, label: "Tutte le mandanti" }, ...(aziende.data ?? []).map((a) => ({ value: a.id, label: a.nome }))], [aziende.data]);
  const opzClienti = useMemo(() => [{ value: TUTTE, label: "Tutti i clienti" }, ...(clienti.data ?? []).map((x) => ({ value: x.id, label: x.nome, searchTerms: [x.azienda ?? ""] }))], [clienti.data]);
  const imposta = (k: keyof Filtri, v: string) => setFiltri({ ...filtri, [k]: v === TUTTE ? "" : v });

  if (caricaUtente) {
    return <MainLayout><ListSkeleton rows={6} /></MainLayout>;
  }
  if (!abilitato) {
    return (
      <MainLayout>
        <div className="space-y-6">
          <h1 className="font-display text-2xl font-bold tracking-tight">Mail</h1>
          <div className="flex flex-col items-start gap-2 rounded-xl border bg-card p-4 sm:p-6">
            <MailOpen className="h-5 w-5 text-muted-foreground" aria-hidden />
            <p className="text-base font-semibold">Pagina non disponibile</p>
            <p className="text-sm text-muted-foreground">
              {configurato ? "Le mail lette dall'agente sono visibili solo dal profilo di Tommaso." : "L'agente email non è configurato in questa versione dell'app."}
            </p>
          </div>
        </div>
      </MainLayout>
    );
  }

  const lista = (
    <div className={cn("min-w-0 space-y-4", id && "hidden lg:block")}>
      <div role="tablist" aria-label="Viste" className="grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1 sm:grid-cols-3 lg:grid-cols-2 2xl:grid-cols-3">
        {VISTE.map((v) => {
          const n = contatore(v.k);
          return (
            <button
              key={v.k}
              role="tab"
              type="button"
              aria-selected={vista === v.k}
              onClick={() => { if (v.k === "oggi") setQ(""); setVista(v.k); }}
              className={cn("flex min-h-11 items-center justify-center flex-wrap gap-1 rounded-xl px-1 text-sm font-medium transition-colors", vista === v.k ? "bg-background text-foreground shadow-sm" : "text-muted-foreground")}
            >
              <span>{v.t}</span>
              {n != null && <span className="tabular-nums text-xs text-muted-foreground">{n}</span>}
            </button>
          );
        })}
      </div>

      <div className="space-y-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" value={vista === "oggi" ? "" : q} onChange={(e) => cerca(e.target.value)} placeholder="Cerca nelle mail…" className="h-11 pl-9" inputMode="search" aria-label="Cerca nelle mail" />
        </div>
        <div role="group" aria-label="Categorie rapide" className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2">
          {([
            ["conferma", "Conferme", FileCheck2, "text-emerald-700 dark:text-emerald-300"],
            ["ordine", "Ordini", ShoppingBag, "text-blue-700 dark:text-blue-300"],
            ["documento", "Listini e proposte", Files, "text-violet-700 dark:text-violet-300"],
            ["sollecito", "Solleciti", Bell, "text-amber-700 dark:text-amber-300"],
          ] as const).map(([k, label, Icon, colore]) => {
            const attivo = vista !== "oggi" && filtri.categoria === k;
            return <button type="button" key={k} aria-pressed={attivo}
              className="flex min-h-11 items-center gap-2 rounded-xl border bg-card px-2 py-1 text-left text-sm font-medium aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              onClick={() => { if (vista === "oggi") setVista("tutte"); imposta("categoria", attivo ? "" : k); }}>
              <Icon aria-hidden className={cn("size-4 shrink-0", !attivo && colore)} />{label}
            </button>;
          })}
        </div>
        <Collapsible className={cn(vista === "oggi" && "hidden")}>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" className="group h-11 gap-2 px-2">
              <SlidersHorizontal className="h-4 w-4" />Filtri{attivi ? ` (${attivi})` : ""}
              <ChevronDown className="h-4 w-4 transition-transform duration-200 group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-2 pt-2">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <SearchableSelect options={opzAziende} value={filtri.mandante || TUTTE} onValueChange={(v) => imposta("mandante", v)} placeholder="Mandante" searchPlaceholder="Cerca mandante…" className="h-11" />
              <SearchableSelect options={opzClienti} value={filtri.cliente || TUTTE} onValueChange={(v) => imposta("cliente", v)} placeholder="Cliente" searchPlaceholder="Cerca cliente…" className="h-11" />
              <Select value={filtri.categoria || TUTTE} onValueChange={(v) => imposta("categoria", v)}>
                <SelectTrigger className="h-11" aria-label="Categoria"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={TUTTE}>Tutte le categorie</SelectItem>
                  {CATEGORIE_FILTRO.map((x) => <SelectItem key={x.value} value={x.value}>{x.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1"><Label htmlFor="mail-dal" className="sr-only">Dal</Label><Input id="mail-dal" type="date" value={filtri.dal} onChange={(e) => imposta("dal", e.target.value)} className="h-11" aria-label="Dal" /></div>
                <div className="space-y-1"><Label htmlFor="mail-al" className="sr-only">Al</Label><Input id="mail-al" type="date" value={filtri.al} onChange={(e) => imposta("al", e.target.value)} className="h-11" aria-label="Al" /></div>
              </div>
            </div>
            {attivi > 0 && <Button variant="ghost" size="sm" className="h-11 px-2" onClick={() => setFiltri(VUOTI)}>Togli i filtri</Button>}
          </CollapsibleContent>
        </Collapsible>
      </div>

      {periodoErrato ? (
        <p role="alert" className="text-sm">La data finale precede quella iniziale. Correggi il periodo nei filtri.</p>
      ) : elenco.isLoading ? (
        <ListSkeleton rows={6} />
      ) : elenco.isError ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border bg-card p-4 sm:p-6">
          <p className="text-sm">{(elenco.error as Error).message}</p>
          <Button variant="outline" className="h-11 gap-2" onClick={() => elenco.refetch()}><RefreshCw className="h-4 w-4" />Riprova</Button>
        </div>
      ) : vista === "oggi" ? (
        <MailOggi mail={elenco.data?.mail ?? []} attiva={id} onApri={apri} onIgnora={(m) => ignora(m)} onVista={setVista} />
      ) : !elenco.data?.mail.length ? (
        <div className="flex flex-col items-start gap-2 rounded-xl border bg-card p-4 sm:p-6">
          <Inbox className="h-5 w-5 text-muted-foreground" aria-hidden />
          <p className="text-base font-semibold">{vista === "da_abbinare" || vista === "da_verificare" ? "Niente da sistemare qui" : vista === "ignorate" ? "Nessuna mail ignorata" : "Nessuna mail"}</p>
          <p className="text-sm text-muted-foreground">
            {q || attivi ? "Nessuna mail con questa ricerca o questi filtri." : "Le mail di lavoro lette dall'agente compaiono qui con mandante, cliente e cosa è stato fatto nel CRM."}
          </p>
          {(q || attivi > 0) && <Button variant="outline" className="h-11" onClick={() => { setQ(""); setFiltri(VUOTI); }}>Mostra tutte</Button>}
          {!q && !attivi && <Button asChild variant="outline" className="h-11"><Link to="/impostazioni/agente-email">Stato dell'agente email</Link></Button>}
        </div>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {elenco.data.mail.map((m) => <RigaMail key={m.id} m={m} attiva={m.id === id} onApri={() => apri(m.id)} />)}
        </ul>
      )}
      {!periodoErrato && (elenco.data?.mail.length ?? 0) >= 300 && (
        <p className="text-sm text-muted-foreground">Sono visibili 300 mail. Restringi il periodo per cercare le altre.</p>
      )}
    </div>
  );

  return (
    <MainLayout>
      <div className="min-w-0 space-y-6 animate-fade-in">
        <div className={cn("space-y-1", id && "hidden lg:block")}>
          <h1 className="font-display text-2xl font-bold tracking-tight">Mail</h1>
          {c && vista !== "oggi" && (
            <p className="text-sm text-muted-foreground">
              {c.intervento === 0 ? (
                "Nessuna mail richiede il tuo intervento."
              ) : (
                <>
                  <span className="font-semibold text-foreground tabular-nums">{c.intervento}</span> da sistemare
                  {c.motivi.length > 0 && `: ${c.motivi.map((x) => `${x.n} ${x.etichetta.toLowerCase()}`).join(" · ")}`}
                </>
              )}
            </p>
          )}
        </div>
        {rifErrore && !id && <p role="alert" className="rounded-lg bg-warning/10 p-3 text-sm text-warning">{rifErrore}</p>}

        <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          {lista}
          <div className={cn("min-w-0", !id && "hidden lg:block")}>
            {id ? (
              <div className="lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto">
                <MailDettaglioVista key={id} id={id} onIndietro={() => apri(null)} />
              </div>
            ) : (
              <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed p-6">
                <MailOpen className="h-5 w-5 text-muted-foreground" aria-hidden />
                <p className="text-sm text-muted-foreground">Scegli una mail dall'elenco per vedere testo, allegati e collegamenti.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </MainLayout>
  );
}
