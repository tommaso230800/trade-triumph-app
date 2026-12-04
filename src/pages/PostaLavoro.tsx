import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle, Archive, Building2, Check, ExternalLink, FileText, Inbox, Loader2, Mail, Paperclip, RefreshCw, RotateCcw, User,
} from "lucide-react";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { ListSkeleton } from "@/components/ui/page-skeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AIImportCanvassDialog } from "@/components/canvass/AIImportCanvassDialog";
import { ImportProductsPDFDialog } from "@/components/aziende/ImportProductsPDFDialog";
import { ImportPDFDialog } from "@/components/ordini/ImportPDFDialog";
import { NuovoOrdineDialog, type OrdinePrefill } from "@/components/ordini/NuovoOrdineDialog";
import { ProformaDialog, type ProformaData } from "@/components/ordini/ProformaDialog";
import { StatisticheImportDialog } from "@/components/statistiche/StatisticheImportDialog";
import { UploadDialog as EstrattoProvvigioniDialog } from "@/components/provvigioni/RiconciliazioneSection";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { formatEuro } from "@/lib/format";
import { useAziende } from "@/hooks/useAziende";
import { useClienti } from "@/hooks/useClienti";
import { useProdotti } from "@/hooks/useProdotti";
import { useCreatePromemoria } from "@/hooks/usePromemoria";
import { useUploadDocumento } from "@/hooks/useDocumenti";
import { useStatisticheEsterne } from "@/hooks/useStatisticheEsterne";
import { usePersistentState } from "@/hooks/usePersistentState";
import {
  type PostaAllegato, type PostaLavoro, fileDaAllegato, useAggiornaPosta, useControllaPosta, usePostaAllegati,
  usePostaLavoro, usePostaLavoroAbilitata, usePostaStato, useRielaboraPosta, useVerificaConfermaPosta,
} from "@/hooks/usePostaLavoro";
import {
  CATEGORIE_POSTA, type CategoriaPosta, type FiltroPosta, STATO_POSTA, type StatoPosta, conteggiPosta, datiPosta,
  filtraPosta, postaNonAttiva, quandoPromemoria, quandoRicevuta,
} from "@/lib/postaLavoro";

const FILTRI: { id: FiltroPosta; label: string }[] = [
  { id: "da_sistemare", label: "Da sistemare" },
  { id: "urgenti", label: "Urgenti" },
  { id: "fatte", label: "Fatte" },
  { id: "tutte", label: "Tutte" },
];
const isFiltro = (v: unknown): v is FiltroPosta => FILTRI.some((f) => f.id === v);
const CATEGORIE_FILTRO = Object.keys(CATEGORIE_POSTA).filter((c) => c !== "da_classificare") as CategoriaPosta[];
const isCategoriaFiltro = (v: unknown): v is CategoriaPosta | "tutte" => v === "tutte" || CATEGORIE_FILTRO.includes(v as CategoriaPosta);

/** Un controllo automatico all'apertura, se l'ultimo è più vecchio di così. */
const CONTROLLO_AUTOMATICO_MS = 2 * 60 * 1000;

const ora = (iso: string) => new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const dimensione = (b: number | null) => (b == null ? "" : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB`);

/** Badge della riga: l'urgenza prevale finché l'email non è chiusa. */
function badgeRiga(p: Pick<PostaLavoro, "stato" | "urgente">) {
  if (p.urgente && p.stato !== "fatta" && p.stato !== "ignorata") return { tone: "warning" as const, label: "Urgente" };
  return STATO_POSTA[(p.stato as StatoPosta)] ?? STATO_POSTA.da_rivedere;
}

/** Allegato su cui lavorare: quello indicato dalla lettura, altrimenti il primo salvato. */
function allegatoPrincipale(allegati: PostaAllegato[], nome: string | null | undefined) {
  const salvati = allegati.filter((a) => a.storage_path);
  return salvati.find((a) => a.nome_file === nome) ?? salvati.find((a) => /pdf/i.test(a.mime_type ?? "")) ?? salvati[0] ?? null;
}

export default function PostaLavoroPage() {
  const { abilitata, casella, isLoading: membroLoading } = usePostaLavoroAbilitata();
  const elenco = usePostaLavoro(abilitata);
  const stato = usePostaStato(abilitata);
  const controlla = useControllaPosta();
  const { data: aziende } = useAziende();
  const { data: clienti } = useClienti();

  const [filtro, setFiltro] = usePersistentState<FiltroPosta>("posta:filtro", "da_sistemare", isFiltro);
  const [categoria, setCategoria] = usePersistentState<CategoriaPosta | "tutte">("posta:categoria", "tutte", isCategoriaFiltro);
  const [searchParams, setSearchParams] = useSearchParams();
  const apertaId = searchParams.get("email");
  const apri = (id: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (id) next.set("email", id); else next.delete("email");
    setSearchParams(next, { replace: !id });
  };

  const aziendeById = useMemo(() => new Map((aziende ?? []).map((a) => [a.id, a.nome])), [aziende]);
  const clientiById = useMemo(() => new Map((clienti ?? []).map((c) => [c.id, c.nome])), [clienti]);

  const righe = useMemo(() => elenco.data ?? [], [elenco.data]);
  const conteggi = useMemo(() => conteggiPosta(righe), [righe]);
  const visibili = useMemo(() => filtraPosta(righe, filtro, categoria), [righe, filtro, categoria]);
  const aperta = righe.find((r) => r.id === apertaId) ?? null;

  const nonAttiva = postaNonAttiva(elenco.error) || postaNonAttiva(stato.error);

  const avviaControllo = (manuale: boolean) => {
    controlla.mutate(undefined, {
      onSuccess: (r) => {
        if (r.nuove > 0) toast.success(r.nuove === 1 ? "1 email nuova letta" : `${r.nuove} email nuove lette`);
        else if (manuale) toast.success("Nessuna email nuova");
        if (r.restanti > 0) toast.message("Altre email in arrivo: le leggo al prossimo controllo.");
      },
      onError: (e) => { if (manuale) toast.error(e instanceof Error ? e.message : "Controllo non riuscito. Riprova."); },
    });
  };

  // Controllo automatico all'apertura della pagina (una volta), se l'ultimo è vecchio.
  const autoFatto = useRef(false);
  useEffect(() => {
    if (!abilitata || autoFatto.current || stato.isLoading || stato.isError || nonAttiva) return;
    autoFatto.current = true;
    const ultimo = stato.data?.ultimo_controllo ? new Date(stato.data.ultimo_controllo).getTime() : 0;
    if (Date.now() - ultimo > CONTROLLO_AUTOMATICO_MS) avviaControllo(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abilitata, stato.isLoading, stato.isError, nonAttiva]);

  if (membroLoading) {
    return <MainLayout><div className="mx-auto max-w-3xl space-y-6"><Skeleton className="h-8 w-48" /><ListSkeleton rows={5} /></div></MainLayout>;
  }

  if (!abilitata) {
    return (
      <MainLayout>
        <div className="mx-auto max-w-3xl space-y-6">
          <h1 className="font-display text-2xl font-bold tracking-tight">Posta di lavoro</h1>
          <div className="space-y-2 rounded-xl border bg-card p-6 text-center shadow-card">
            <Mail className="mx-auto h-6 w-6 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">La lettura della posta di lavoro è attiva solo per il profilo con la casella collegata.</p>
          </div>
        </div>
      </MainLayout>
    );
  }

  const ultimoControllo = stato.data?.ultimo_controllo;
  const sottotitolo = controlla.isPending
    ? "Controllo la casella…"
    : ultimoControllo
      ? `${casella} · controllata ${quandoRicevuta(ultimoControllo) === ora(ultimoControllo) ? `alle ${ora(ultimoControllo)}` : quandoRicevuta(ultimoControllo)}`
      : casella;

  return (
    <MainLayout>
      <div className="mx-auto max-w-3xl space-y-6 pb-16 lg:pb-0">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-tight">Posta di lavoro</h1>
            <p className="truncate text-sm text-muted-foreground">{sottotitolo}</p>
          </div>
          <Button variant="outline" className="hidden min-h-11 lg:inline-flex" disabled={controlla.isPending || nonAttiva} onClick={() => avviaControllo(true)}>
            <RefreshCw className={cn("h-4 w-4", controlla.isPending && "motion-safe:animate-spin")} />
            Controlla posta
          </Button>
        </header>

        {nonAttiva ? (
          <div className="space-y-2 rounded-xl border bg-card p-6 text-center shadow-card">
            <Inbox className="mx-auto h-6 w-6 text-muted-foreground" />
            <p className="text-sm font-semibold">Posta di lavoro non ancora attiva</p>
            <p className="text-sm text-muted-foreground">Si attiva dopo la pubblicazione dell'aggiornamento del database. Fino ad allora qui non arriva nulla.</p>
          </div>
        ) : (
          <>
            {stato.data?.ultimo_errore && (
              <div role="alert" className="flex items-start gap-3 rounded-xl border bg-card p-4 text-sm shadow-card">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="font-medium">L'ultimo controllo non è riuscito</p>
                  <p className="break-words text-muted-foreground">{stato.data.ultimo_errore}</p>
                  <Button variant="outline" size="sm" className="min-h-11" disabled={controlla.isPending} onClick={() => avviaControllo(true)}>Riprova</Button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div role="tablist" aria-label="Filtra email" className="-mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
                {FILTRI.map((f) => (
                  <Button
                    key={f.id}
                    role="tab"
                    aria-selected={filtro === f.id}
                    variant={filtro === f.id ? "default" : "outline"}
                    size="sm"
                    className="h-9 shrink-0 tabular-nums"
                    onClick={() => setFiltro(f.id)}
                  >
                    {f.label}{f.id !== "fatte" && f.id !== "tutte" && conteggi[f.id] > 0 ? ` (${conteggi[f.id]})` : ""}
                  </Button>
                ))}
              </div>
              <Select value={categoria} onValueChange={(v) => setCategoria(v as CategoriaPosta | "tutte")}>
                <SelectTrigger className="h-9 w-full sm:w-48" aria-label="Tipo di email"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="tutte">Tutti i tipi</SelectItem>
                  {CATEGORIE_FILTRO.map((c) => <SelectItem key={c} value={c}>{CATEGORIE_POSTA[c].label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            {elenco.isLoading ? (
              <ListSkeleton rows={6} />
            ) : elenco.isError ? (
              <div className="space-y-3 rounded-xl border bg-card p-6 text-center shadow-card">
                <p className="text-sm font-semibold">Non riesco a caricare la posta</p>
                <p className="text-sm text-muted-foreground">Controlla la connessione e riprova.</p>
                <Button variant="outline" onClick={() => elenco.refetch()}>Riprova</Button>
              </div>
            ) : !visibili.length ? (
              <div className="space-y-3 rounded-xl border bg-card p-6 text-center shadow-card">
                <Inbox className="mx-auto h-6 w-6 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  {!righe.length
                    ? "Nessuna email letta finora. Le email di lavoro in arrivo compaiono qui, già smistate."
                    : filtro === "da_sistemare" && categoria === "tutte"
                      ? "Niente da sistemare: tutte le email di lavoro sono a posto."
                      : "Nessuna email con questo filtro."}
                </p>
                {!righe.length ? (
                  <Button disabled={controlla.isPending} onClick={() => avviaControllo(true)}>Controlla posta</Button>
                ) : filtro !== "tutte" || categoria !== "tutte" ? (
                  <Button variant="outline" onClick={() => { setFiltro("tutte"); setCategoria("tutte"); }}>Mostra tutte</Button>
                ) : null}
              </div>
            ) : (
              <ul className="divide-y rounded-xl border bg-card shadow-card">
                {visibili.map((p) => {
                  const badge = badgeRiga(p);
                  const collegati = [p.azienda_id && aziendeById.get(p.azienda_id), p.cliente_id && clientiById.get(p.cliente_id)].filter(Boolean).join(" · ");
                  return (
                    <li key={p.id}>
                      <button type="button" onClick={() => apri(p.id)} className="block min-h-11 w-full space-y-1 p-4 text-left">
                        <span className="flex items-baseline gap-2">
                          {!p.letta && p.stato !== "ignorata" && <span className="h-2 w-2 shrink-0 self-center rounded-full bg-primary" aria-label="Da leggere" />}
                          <span className={cn("min-w-0 flex-1 truncate text-sm", p.letta || p.stato === "ignorata" ? "font-medium" : "font-semibold")}>
                            {p.mittente_nome || p.mittente_email}
                          </span>
                          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{quandoRicevuta(p.ricevuta_at)}</span>
                        </span>
                        <span className="block truncate text-sm">{p.oggetto || "(senza oggetto)"}</span>
                        {(p.riepilogo || p.anteprima) && (
                          <span className="block line-clamp-2 text-xs text-muted-foreground">{p.riepilogo || p.anteprima}</span>
                        )}
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-xs text-muted-foreground">
                          <StatusBadge tone={badge.tone} label={badge.label} />
                          <span>{CATEGORIE_POSTA[p.categoria as CategoriaPosta]?.breve ?? p.categoria}</span>
                          {collegati && <span className="min-w-0 truncate">{collegati}</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>

      {/* Azione principale a portata di pollice su mobile */}
      {!nonAttiva && (
        <div className="fixed inset-x-4 z-30 lg:hidden" style={{ bottom: "calc(4.5rem + env(safe-area-inset-bottom))" }}>
          <Button className="h-12 w-full shadow-card" disabled={controlla.isPending} onClick={() => avviaControllo(true)}>
            {controlla.isPending ? <Loader2 className="h-4 w-4 motion-safe:animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            {controlla.isPending ? "Controllo…" : "Controlla posta"}
          </Button>
        </div>
      )}

      <DettaglioEmail
        email={aperta}
        caricamento={!!apertaId && elenco.isLoading}
        aziende={aziende ?? []}
        clienti={clienti ?? []}
        onClose={() => apri(null)}
      />
    </MainLayout>
  );
}

type Ente = { id: string; nome: string };

type Azione = "canvass" | "listino" | "ordine" | "statistiche" | "provvigioni" | "promemoria" | null;

function DettaglioEmail({ email, caricamento, aziende, clienti, onClose }: {
  email: PostaLavoro | null;
  caricamento: boolean;
  aziende: (Ente & { citta?: string | null })[];
  clienti: (Ente & { citta?: string | null; azienda?: string | null })[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const aggiorna = useAggiornaPosta();
  const rielabora = useRielaboraPosta();
  const allegati = usePostaAllegati(email?.id ?? null);
  const [azione, setAzione] = useState<Azione>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preparo, setPreparo] = useState(false);

  // Aprire un'email la segna come letta.
  const { mutate: segnaLetta } = aggiorna;
  useEffect(() => {
    if (email && !email.letta) segnaLetta({ id: email.id, letta: true });
  }, [email, segnaLetta]);
  useEffect(() => { setAzione(null); setFile(null); }, [email?.id]);

  const { classificazione, candidati } = datiPosta(email?.dati);
  const principale = allegatoPrincipale(allegati.data ?? [], classificazione.allegato_principale);
  const aziendaNome = email?.azienda_id ? aziende.find((a) => a.id === email.azienda_id)?.nome ?? null : null;

  const chiudiConEsito = async (stato: "fatta" | "ignorata" | "da_rivedere", esito?: string) => {
    if (!email) return;
    const prima = { stato: email.stato as StatoPosta, esito: email.esito };
    try {
      await aggiorna.mutateAsync({ id: email.id, stato, ...(esito !== undefined ? { esito } : {}) });
      const msg = stato === "fatta" ? "Segnata come fatta" : stato === "ignorata" ? "Email archiviata" : "Riaperta";
      toast.success(msg, {
        action: { label: "Annulla", onClick: () => aggiorna.mutate({ id: email.id, stato: prima.stato, esito: prima.esito }) },
      });
      if (stato !== "da_rivedere") onClose();
    } catch {
      toast.error("Non riesco a salvare. Riprova.");
    }
  };

  /** Apre un flusso di importazione con l'allegato principale (se c'è). */
  const avvia = async (a: Exclude<Azione, null>, conAllegato: boolean) => {
    if (conAllegato && principale) {
      setPreparo(true);
      try {
        setFile(await fileDaAllegato(principale));
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Allegato non disponibile. Riprova.");
        setPreparo(false);
        return;
      }
      setPreparo(false);
    } else setFile(null);
    setAzione(a);
  };

  /** Chiusa una finestra di importazione: si propone di chiudere l'email. */
  const fineAzione = (open: boolean) => {
    if (open) return;
    setAzione(null);
    if (email && email.stato !== "fatta") {
      toast("Hai finito con questa email?", { action: { label: "Segna fatta", onClick: () => void chiudiConEsito("fatta") } });
    }
  };

  const aziendeOptions = useMemo(() => [{ value: "__none__", label: "Nessuna azienda" }, ...aziende.map((a) => ({ value: a.id, label: a.nome }))], [aziende]);
  const clientiOptions = useMemo(
    () => [{ value: "__none__", label: "Nessun cliente" }, ...clienti.map((c) => ({ value: c.id, label: c.nome, searchTerms: [c.citta ?? "", c.azienda ?? ""] }))],
    [clienti],
  );

  const cat = (email?.categoria ?? "altro_lavoro") as CategoriaPosta;
  const badge = email ? badgeRiga(email) : null;
  const chiusa = email?.stato === "fatta" || email?.stato === "ignorata";

  return (
    <>
      <Dialog open={!!email || caricamento} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-xl">
          {!email ? (
            <div className="space-y-3" aria-busy="true">
              <DialogHeader><DialogTitle>Email</DialogTitle><DialogDescription className="sr-only">Caricamento</DialogDescription></DialogHeader>
              <Skeleton className="h-5 w-3/4" /><Skeleton className="h-4 w-1/2" /><Skeleton className="h-20 w-full" />
            </div>
          ) : (
            <>
              <DialogHeader className="pr-8 text-left">
                <DialogTitle className="break-words text-base font-semibold">{email.oggetto || "(senza oggetto)"}</DialogTitle>
                <DialogDescription className="break-words">
                  {email.mittente_nome ? `${email.mittente_nome} · ` : ""}{email.mittente_email} · {quandoRicevuta(email.ricevuta_at)}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-6">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {badge && <StatusBadge tone={badge.tone} label={badge.label} />}
                    <Select
                      value={cat}
                      onValueChange={(v) => aggiorna.mutate({ id: email.id, categoria: v }, { onError: () => toast.error("Tipo non salvato. Riprova.") })}
                    >
                      <SelectTrigger className="h-9 w-auto min-w-0 gap-2" aria-label="Tipo di email"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {CATEGORIE_FILTRO.map((c) => <SelectItem key={c} value={c}>{CATEGORIE_POSTA[c].label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  {email.riepilogo && <p className="text-sm">{email.riepilogo}</p>}
                  {email.urgente && email.motivo_urgenza && !chiusa && (
                    <p className="flex items-start gap-2 text-sm text-warning"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{email.motivo_urgenza}</p>
                  )}
                  {email.esito && <p className="text-sm text-muted-foreground">{email.esito}</p>}
                  {email.stato === "errore" && email.errore && <p className="text-sm text-destructive">{email.errore}</p>}
                </div>

                <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                  <div className="space-y-2">
                    <Label className="flex items-center gap-1 text-xs text-muted-foreground"><Building2 className="h-3 w-3" />Azienda</Label>
                    <SearchableSelect
                      options={aziendeOptions}
                      value={email.azienda_id ?? "__none__"}
                      placeholder="Scegli l'azienda"
                      onValueChange={(v) => aggiorna.mutate({ id: email.id, azienda_id: v === "__none__" ? null : v }, { onError: () => toast.error("Azienda non salvata. Riprova.") })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="flex items-center gap-1 text-xs text-muted-foreground"><User className="h-3 w-3" />Cliente</Label>
                    <SearchableSelect
                      options={clientiOptions}
                      value={email.cliente_id ?? "__none__"}
                      placeholder="Scegli il cliente"
                      onValueChange={(v) => aggiorna.mutate({ id: email.id, cliente_id: v === "__none__" ? null : v }, { onError: () => toast.error("Cliente non salvato. Riprova.") })}
                    />
                  </div>
                </div>

                <AzioniCategoria
                  email={email}
                  categoria={cat}
                  candidati={candidati}
                  aziendaNome={aziendaNome}
                  principale={principale}
                  allegatiCaricati={!allegati.isLoading}
                  preparo={preparo}
                  onAvvia={avvia}
                  onChiudi={chiudiConEsito}
                  onPromemoria={() => setAzione("promemoria")}
                />

                <Allegati allegati={allegati.data ?? []} isLoading={allegati.isLoading} isError={allegati.isError} onRetry={() => allegati.refetch()} />

                {(email.corpo || email.anteprima) && (
                  <details className="group">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center text-sm font-semibold">
                      Testo dell'email
                      <span className="ml-auto text-xs font-normal text-muted-foreground group-open:hidden">Mostra</span>
                      <span className="ml-auto hidden text-xs font-normal text-muted-foreground group-open:inline">Nascondi</span>
                    </summary>
                    <p className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-muted/50 p-3 text-sm">{email.corpo || email.anteprima}</p>
                  </details>
                )}
              </div>

              <DialogFooter className="gap-2 sm:gap-2">
                {(email.stato === "errore" || cat === "da_classificare") && (
                  <Button
                    variant="ghost"
                    className="min-h-11"
                    disabled={rielabora.isPending}
                    onClick={() => rielabora.mutate(email.id, {
                      onSuccess: () => toast.success("Email riletta"),
                      onError: (e) => toast.error(e instanceof Error ? e.message : "Nuova lettura non riuscita. Riprova."),
                    })}
                  >
                    <RotateCcw className="h-4 w-4" />Rileggi
                  </Button>
                )}
                {chiusa ? (
                  <Button variant="outline" className="min-h-11" onClick={() => void chiudiConEsito("da_rivedere")}>
                    <RotateCcw className="h-4 w-4" />Riapri
                  </Button>
                ) : (
                  <>
                    <Button variant="ghost" className="min-h-11" onClick={() => void chiudiConEsito("ignorata")}>
                      <Archive className="h-4 w-4" />Archivia
                    </Button>
                    {/* L'azione del tipo di email è quella principale: "fatta" resta secondaria. */}
                    <Button variant={cat === "non_lavoro" ? "default" : "outline"} className="min-h-11" onClick={() => void chiudiConEsito("fatta")}>
                      <Check className="h-4 w-4" />Segna come fatta
                    </Button>
                  </>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {email && azione === "canvass" && (
        <AIImportCanvassDialog
          open
          onOpenChange={fineAzione}
          initialAziendaId={email.azienda_id}
          initialFile={file}
          initialText={file ? null : email.corpo || email.anteprima}
        />
      )}
      {email && azione === "listino" && email.azienda_id && (
        <ImportProductsPDFDialog
          open
          onOpenChange={fineAzione}
          aziendaId={email.azienda_id}
          aziendaNome={aziendaNome ?? ""}
          initialFile={file}
          onImportComplete={() => void qc.invalidateQueries({ queryKey: ["prodotti"] })}
        />
      )}
      {email && azione === "ordine" && (
        <FlussoOrdine
          file={file}
          clienteId={email.cliente_id}
          aziendaId={email.azienda_id}
          onFine={async (ordine) => {
            setAzione(null);
            if (!ordine) return;
            try {
              await aggiorna.mutateAsync({ id: email.id, stato: "fatta", ordine_id: ordine.id, esito: `Ordine ${ordine.codice} creato dall'email` });
            } catch { /* l'ordine è salvato; lo stato dell'email si sistema a mano */ }
          }}
        />
      )}
      {email && azione === "statistiche" && email.azienda_id && (
        <FlussoStatistiche azienda={{ id: email.azienda_id, nome: aziendaNome ?? "" }} file={file} onOpenChange={fineAzione} />
      )}
      {email && azione === "provvigioni" && (
        <EstrattoProvvigioniDialog open onOpenChange={fineAzione} initialFile={file} initialAziendaId={email.azienda_id} />
      )}
      {email && azione === "promemoria" && (
        <PromemoriaDaEmail
          email={email}
          proposta={classificazione.promemoria ?? null}
          onClose={() => setAzione(null)}
          onCreato={(titolo) => void aggiorna.mutateAsync({ id: email.id, stato: "fatta", esito: `Promemoria creato: ${titolo}` }).catch(() => undefined)}
        />
      )}
    </>
  );
}

/** Le azioni proposte per il tipo di email. Nulla si applica senza un tocco dell'agente. */
function AzioniCategoria({ email, categoria, candidati, aziendaNome, principale, allegatiCaricati, preparo, onAvvia, onChiudi, onPromemoria }: {
  email: PostaLavoro;
  categoria: CategoriaPosta;
  candidati: ReturnType<typeof datiPosta>["candidati"];
  aziendaNome: string | null;
  principale: PostaAllegato | null;
  allegatiCaricati: boolean;
  preparo: boolean;
  onAvvia: (a: Exclude<Azione, null>, conAllegato: boolean) => void;
  onChiudi: (stato: "fatta", esito?: string) => Promise<void>;
  onPromemoria: () => void;
}) {
  const upload = useUploadDocumento();
  const serveAzienda = !email.azienda_id && <p className="text-xs text-muted-foreground">Scegli prima l'azienda qui sopra.</p>;
  const btn = "min-h-11 w-full sm:w-auto";

  const archivia = async (tipo: "listino" | "fattura") => {
    if (!principale) return;
    try {
      const f = await fileDaAllegato(principale);
      await upload.mutateAsync({
        file: f,
        entita: email.azienda_id ? "azienda" : email.cliente_id ? "cliente" : "generico",
        entita_id: email.azienda_id ?? email.cliente_id ?? null,
        tipo,
        company_id: email.azienda_id,
        customer_id: email.cliente_id,
        note: `Dalla posta di lavoro: ${email.oggetto ?? ""}`.trim(),
        autoClassify: false,
      });
      await onChiudi("fatta", tipo === "listino" ? `Listino archiviato nei documenti${aziendaNome ? ` di ${aziendaNome}` : ""}` : "Fattura archiviata nei documenti");
    } catch { /* il caricamento mostra già l'errore */ }
  };

  const wrap = (titolo: string, children: React.ReactNode) => (
    <section className="space-y-2" aria-label={titolo}>
      <h3 className="text-sm font-semibold">{titolo}</h3>
      {children}
    </section>
  );
  const attesa = preparo ? <Loader2 className="h-4 w-4 motion-safe:animate-spin" /> : null;

  switch (categoria) {
    case "conferma_ordine":
      return wrap("Conferma d'ordine", <ConfermaOrdine email={email} candidati={candidati} />);
    case "ordine_cliente":
      return wrap("Ordine del cliente", (
        <>
          <p className="text-xs text-muted-foreground">Prepara il modulo d'ordine già compilato: lo controlli e lo salvi tu. Finché non lo salvi non conta.</p>
          <Button className={btn} disabled={preparo || !allegatiCaricati} onClick={() => onAvvia("ordine", !!principale)}>
            {attesa}{principale ? `Prepara ordine da ${principale.nome_file}` : "Prepara ordine"}
          </Button>
        </>
      ));
    case "canvass":
      return wrap("Canvass", (
        <>
          <p className="text-xs text-muted-foreground">Leggo {principale ? "l'allegato" : "il testo dell'email"} e ti mostro il canvass da confermare.</p>
          <Button className={btn} disabled={preparo || !allegatiCaricati} onClick={() => onAvvia("canvass", !!principale)}>{attesa}Crea canvass</Button>
        </>
      ));
    case "listino":
      return wrap("Listino", (
        <>
          <p className="text-xs text-muted-foreground">Il listino si archivia nei documenti dell'azienda. Il confronto mostra i prezzi cambiati: aggiorni il catalogo solo dove scegli tu, i prezzi dei clienti non cambiano.</p>
          {serveAzienda}
          {!principale && allegatiCaricati && <p className="text-xs text-muted-foreground">Nessun allegato leggibile in questa email.</p>}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button className={btn} disabled={!principale || !email.azienda_id || preparo} onClick={() => onAvvia("listino", true)}>{attesa}Confronta col catalogo</Button>
            <Button variant="outline" className={btn} disabled={!principale || !email.azienda_id || upload.isPending} onClick={() => void archivia("listino")}>
              <FileText className="h-4 w-4" />Archivia listino
            </Button>
          </div>
        </>
      ));
    case "provvigioni":
      return wrap("Provvigioni", (
        <>
          <p className="text-xs text-muted-foreground">Carica l'estratto nella riconciliazione provvigioni: lì controlli voce per voce.</p>
          <Button className={btn} disabled={preparo || !allegatiCaricati} onClick={() => onAvvia("provvigioni", !!principale)}>{attesa}Carica estratto provvigioni</Button>
        </>
      ));
    case "fattura":
      return wrap("Fattura", (
        <>
          <p className="text-xs text-muted-foreground">Archivia la fattura nei documenti{aziendaNome ? ` di ${aziendaNome}` : ""}. Scadenze e incassi restano in Provvigioni.</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button className={btn} disabled={!principale || upload.isPending} onClick={() => void archivia("fattura")}><FileText className="h-4 w-4" />Archivia fattura</Button>
            <Button variant="outline" className={btn} asChild><Link to="/provvigioni">Apri Provvigioni</Link></Button>
          </div>
        </>
      ));
    case "statistiche":
      return wrap("Statistiche vendite", (
        <>
          <p className="text-xs text-muted-foreground">I fatturati dell'azienda vanno nelle sue statistiche, mai come ordini.</p>
          {serveAzienda}
          <Button className={btn} disabled={!principale || !email.azienda_id || preparo} onClick={() => onAvvia("statistiche", true)}>{attesa}Importa statistiche</Button>
        </>
      ));
    case "promemoria":
    case "altro_lavoro":
      return wrap(categoria === "promemoria" ? "Da fare" : "Azioni", (
        <Button className={btn} variant={categoria === "promemoria" ? "default" : "outline"} onClick={onPromemoria}>Crea promemoria</Button>
      ));
    default:
      return null;
  }
}

/** Conferma d'ordine: ordine collegato, oppure scelta dell'ordine da confrontare. */
function ConfermaOrdine({ email, candidati }: { email: PostaLavoro; candidati: ReturnType<typeof datiPosta>["candidati"] }) {
  const verifica = useVerificaConfermaPosta();
  const [scelto, setScelto] = useState("");
  const ordini = useQuery({
    queryKey: ["posta_lavoro", "ordini-azienda", email.azienda_id],
    enabled: !email.ordine_id && !!email.azienda_id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ordini")
        .select("id, codice, data_ordine, totale, clienti(nome)")
        .eq("azienda_id", email.azienda_id!)
        .order("data_ordine", { ascending: false })
        .limit(60);
      if (error) throw error;
      return data ?? [];
    },
  });

  const confronta = (ordineId: string) =>
    verifica.mutate({ id: email.id, ordine_id: ordineId }, {
      onSuccess: (r) => (r.perfetta ? toast.success("Conferma allegata: tutto torna") : toast.warning("Conferma allegata: ci sono differenze da controllare")),
      onError: (e) => toast.error(e instanceof Error ? e.message : "Confronto non riuscito. Riprova."),
    });

  if (email.ordine_id) {
    return (
      <Button variant="outline" className="min-h-11 w-full sm:w-auto" asChild>
        <Link to={`/ordini?ordine=${email.ordine_id}`}><ExternalLink className="h-4 w-4" />Apri l'ordine</Link>
      </Button>
    );
  }

  const options = (ordini.data ?? []).map((o) => {
    const cliente = (o.clienti as { nome?: string } | null)?.nome ?? "";
    return { value: o.id, label: `${o.codice} · ${cliente} · ${formatEuro(Number(o.totale))}`, searchTerms: [cliente, o.codice] };
  });

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">Scegli l'ordine a cui appartiene: allego la conferma e controllo righe, quantità e prezzi.</p>
      {candidati.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {candidati.map((c) => (
            <li key={c.ordine_id}>
              <button
                type="button"
                disabled={verifica.isPending}
                onClick={() => confronta(c.ordine_id)}
                className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-sm disabled:opacity-50"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{c.codice}</span>
                  {c.data_ordine && <span className="block text-xs text-muted-foreground">{quandoRicevuta(c.data_ordine)}</span>}
                </span>
                <span className="shrink-0 tabular-nums">{formatEuro(c.totale)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {email.azienda_id ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <SearchableSelect
            className="min-w-0 flex-1"
            options={options}
            value={scelto}
            onValueChange={setScelto}
            placeholder={ordini.isLoading ? "Carico gli ordini…" : candidati.length ? "Un altro ordine" : "Scegli l'ordine"}
            emptyMessage="Nessun ordine di questa azienda"
          />
          <Button className="min-h-11" disabled={!scelto || verifica.isPending} onClick={() => confronta(scelto)}>
            {verifica.isPending && <Loader2 className="h-4 w-4 motion-safe:animate-spin" />}Confronta
          </Button>
        </div>
      ) : (
        !candidati.length && <p className="text-xs text-muted-foreground">Scegli prima l'azienda qui sopra.</p>
      )}
    </div>
  );
}

function Allegati({ allegati, isLoading, isError, onRetry }: { allegati: PostaAllegato[]; isLoading: boolean; isError: boolean; onRetry: () => void }) {
  const [apro, setApro] = useState<string | null>(null);
  if (isLoading) return <Skeleton className="h-11 w-full" />;
  if (isError) {
    return (
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        Allegati non disponibili. <Button variant="outline" size="sm" className="min-h-11" onClick={onRetry}>Riprova</Button>
      </p>
    );
  }
  if (!allegati.length) return null;

  const apri = async (a: PostaAllegato) => {
    setApro(a.id);
    try {
      const f = await fileDaAllegato(a);
      const url = URL.createObjectURL(f);
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener";
      if (!/pdf|image/i.test(f.type)) link.download = a.nome_file;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Allegato non disponibile. Riprova.");
    } finally {
      setApro(null);
    }
  };

  return (
    <section className="space-y-2" aria-label="Allegati">
      <h3 className="text-sm font-semibold">Allegati <span className="font-normal text-muted-foreground tabular-nums">({allegati.length})</span></h3>
      <ul className="divide-y rounded-lg border">
        {allegati.map((a) => (
          <li key={a.id}>
            {a.storage_path ? (
              <button type="button" onClick={() => void apri(a)} disabled={apro === a.id} className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-sm">
                {apro === a.id ? <Loader2 className="h-4 w-4 shrink-0 motion-safe:animate-spin text-muted-foreground" /> : <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" />}
                <span className="min-w-0 flex-1 truncate">{a.nome_file}</span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{dimensione(a.dimensione)}</span>
              </button>
            ) : (
              <div className="flex min-h-11 items-center gap-3 px-3 py-2 text-sm text-muted-foreground">
                <Paperclip className="h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{a.nome_file}</span>
                  {a.saltato_motivo && <span className="block text-xs">{a.saltato_motivo}</span>}
                </span>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Lettura documento → modulo ordine precompilato → proforma. Montato solo quando serve. */
function FlussoOrdine({ file, clienteId, aziendaId, onFine }: {
  file: File | null;
  clienteId: string | null;
  aziendaId: string | null;
  onFine: (ordine: { id: string; codice: string } | null) => void;
}) {
  const { data: clienti } = useClienti();
  const { data: aziende } = useAziende();
  const { data: prodotti, refetch } = useProdotti();
  const [fase, setFase] = useState<"lettura" | "modulo" | "proforma">(file ? "lettura" : "modulo");
  const [prefill, setPrefill] = useState<OrdinePrefill | null>(null);
  const [proforma, setProforma] = useState<ProformaData | null>(null);
  const creato = useRef<{ id: string; codice: string } | null>(null);

  return (
    <>
      {fase === "lettura" && (
        <ImportPDFDialog
          open
          onOpenChange={(o) => { if (!o) onFine(null); }}
          clienti={clienti ?? []}
          aziende={aziende ?? []}
          prodotti={prodotti ?? []}
          onProductsCreated={() => refetch()}
          initialFile={file}
          initialClienteId={clienteId}
          initialAziendaId={aziendaId}
          onReview={(p) => {
            setPrefill(p);
            setFase("modulo");
            toast.message("Controlla i dati letti dal documento", { description: "Correggi quello che serve e salva l'ordine." });
          }}
          onImportComplete={() => { /* con onReview si passa sempre dal modulo d'ordine */ }}
        />
      )}
      <NuovoOrdineDialog
        open={fase === "modulo"}
        onOpenChange={(o) => { if (!o && fase === "modulo") onFine(null); }}
        prefill={prefill}
        clienteIniziale={prefill ? null : clienteId}
        onOrderCreated={(data) => {
          if (data.ordine_id) creato.current = { id: data.ordine_id, codice: data.codice };
          setProforma(data);
          setFase("proforma");
        }}
      />
      <ProformaDialog
        open={fase === "proforma"}
        onOpenChange={(o) => { if (!o) onFine(creato.current); }}
        data={proforma}
      />
    </>
  );
}

function FlussoStatistiche({ azienda, file, onOpenChange }: { azienda: Ente; file: File | null; onOpenChange: (o: boolean) => void }) {
  const { data } = useStatisticheEsterne();
  const statistiche = useMemo(() => (data?.statistiche ?? []).filter((s) => s.azienda_id === azienda.id), [data, azienda.id]);
  return <StatisticheImportDialog open onOpenChange={onOpenChange} azienda={azienda} statistiche={statistiche} initialFile={file} />;
}

/** Promemoria proposto dalla lettura dell'email, da confermare o correggere. */
function PromemoriaDaEmail({ email, proposta, onClose, onCreato }: {
  email: PostaLavoro;
  proposta: NonNullable<ReturnType<typeof datiPosta>["classificazione"]["promemoria"]> | null;
  onClose: () => void;
  onCreato: (titolo: string) => void;
}) {
  const crea = useCreatePromemoria();
  const [titolo, setTitolo] = useState(proposta?.titolo ?? email.oggetto ?? "");
  const [descrizione, setDescrizione] = useState(proposta?.descrizione ?? email.riepilogo ?? "");
  const [quando, setQuando] = useState(quandoPromemoria(proposta?.data, proposta?.ora));
  const [importante, setImportante] = useState(proposta?.priorita === "alta" || email.urgente);

  const salva = async () => {
    if (!titolo.trim() || !quando) return;
    try {
      await crea.mutateAsync({
        titolo: titolo.trim(),
        descrizione: descrizione.trim() || null,
        data_promemoria: new Date(quando).toISOString(),
        priorita: importante ? "alta" : "media",
        cliente_id: email.cliente_id,
        azienda_id: email.azienda_id,
      });
      toast.success("Promemoria creato");
      onCreato(titolo.trim());
      onClose();
    } catch {
      toast.error("Promemoria non salvato. Controlla la connessione e riprova.");
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Nuovo promemoria</DialogTitle>
          <DialogDescription>Proposto dall'email: controlla e salva.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void salva(); }}>
          <div className="space-y-2">
            <Label htmlFor="pe-titolo">Cosa devi fare</Label>
            <Input id="pe-titolo" value={titolo} onChange={(e) => setTitolo(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pe-quando">Quando</Label>
            <Input id="pe-quando" type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pe-note">Note</Label>
            <Textarea id="pe-note" rows={3} value={descrizione} onChange={(e) => setDescrizione(e.target.value)} />
          </div>
          <label htmlFor="pe-importante" className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm">
            Importante
            <Switch id="pe-importante" checked={importante} onCheckedChange={setImportante} />
          </label>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>Annulla</Button>
            <Button type="submit" className="min-h-11" disabled={!titolo.trim() || !quando || crea.isPending}>Salva promemoria</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
