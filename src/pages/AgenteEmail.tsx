import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowUpRight, Inbox, Link2, Mail, Play, RefreshCw, RotateCcw, ShieldCheck } from "lucide-react";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ListSkeleton } from "@/components/ui/page-skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { CorreggiDialog } from "@/components/agente-email/CorreggiDialog";
import {
  useAgenteEmailAbilitato, useAnteprimaAgente, useAzioneAgente, useCampioni, useCodaAgente, useElementiAgente, useLottiProva, useStatoAgente,
} from "@/hooks/useAgenteEmail";
import { CATEGORIA_EMAIL, STATO_CASELLA, TIPO_ELEMENTO, linkElemento, quando, type Anteprima, type StatoAgente, type VoceCoda } from "@/lib/agenteEmail";
import { TitoloAccento } from "@/components/ui/titolo-accento";

function Vuoto({ icona: Icona, titolo, testo, azione }: { icona: typeof Inbox; titolo: string; testo: string; azione?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-xl border bg-card p-4 sm:p-6">
      <Icona className="h-5 w-5 text-muted-foreground" aria-hidden />
      <p className="text-base font-semibold">{titolo}</p>
      <p className="text-sm text-muted-foreground">{testo}</p>
      {azione}
    </div>
  );
}

function Errore({ messaggio, riprova }: { messaggio: string; riprova: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl border bg-card p-4 sm:p-6">
      <p className="text-sm">{messaggio}</p>
      <Button variant="outline" className="h-11 gap-2" onClick={riprova}><RefreshCw className="h-4 w-4" />Riprova</Button>
    </div>
  );
}

const PROCEDURA = (casella: string, variabile: string) =>
  `Per collegare ${casella}: accedi a quell'account Google, attiva la verifica in due passaggi, apri myaccount.google.com/apppasswords e crea una password per le app chiamata "Agente AMG". Copiala nella variabile ${variabile} del servizio agente-email su Railway (Variables). Non inviarla in chat e non scriverla nell'app.`;

function Caselle({ stato }: { stato: StatoAgente }) {
  const attiva = useAzioneAgente((v: { indirizzo: string }) => `/caselle/${encodeURIComponent(v.indirizzo)}`);
  const [conferma, setConferma] = useState<string | null>(null);
  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold">Caselle</h2>
      <div className="divide-y rounded-xl border bg-card">
        {stato.caselle.map((c) => {
          const s = STATO_CASELLA[c.stato] ?? STATO_CASELLA.non_collegata;
          const variabile = c.indirizzo.startsWith("tommaso") ? "GMAIL_APP_PASSWORD_TOMMASO" : "GMAIL_APP_PASSWORD_AGENZIA";
          return (
            <div key={c.indirizzo} className="space-y-2 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{c.indirizzo}</p>
                  <div className="mt-1"><StatusBadge tone={s.tone} label={c.password_presente ? s.label : "Da collegare"} /></div>
                </div>
                <Switch
                  aria-label={`Lettura continua di ${c.indirizzo}`}
                  checked={c.attiva}
                  disabled={!c.password_presente || attiva.isPending}
                  onCheckedChange={(v) => (v ? setConferma(c.indirizzo) : attiva.mutate({ indirizzo: c.indirizzo, attiva: false }))}
                />
              </div>
              {!c.password_presente ? (
                <p className="text-xs text-muted-foreground">{PROCEDURA(c.indirizzo, variabile)}</p>
              ) : (
                <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs text-muted-foreground sm:grid-cols-3">
                  <div><dt className="inline">Lettura dal </dt><dd className="inline text-foreground">{c.lettura_dal ? quando(c.lettura_dal) : "alla prima attivazione"}</dd></div>
                  <div><dt className="inline">Ultimo controllo riuscito </dt><dd className="inline text-foreground">{quando(c.ultimo_ok)}</dd></div>
                  <div><dt className="inline">Prossimo </dt><dd className="inline text-foreground">{c.attiva && !stato.in_pausa ? quando(c.prossima_esecuzione) : "—"}</dd></div>
                </dl>
              )}
              {c.password_forma === "sospetta" && (
                <p className="rounded-lg bg-warning/10 p-3 text-xs text-warning">
                  La variabile {variabile} su Railway non ha la forma di una password per le app (16 lettere generate da Google): sembra la password dell'account, che Gmail rifiuta. {PROCEDURA(c.indirizzo, variabile)}
                </p>
              )}
              {c.ultimo_errore && (
                <p className="text-xs text-destructive">Ultimo errore ({quando(c.ultimo_errore_at)}): {c.ultimo_errore}</p>
              )}
            </div>
          );
        })}
      </div>
      <AlertDialog open={!!conferma} onOpenChange={(v) => !v && setConferma(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Attivare la lettura continua?</AlertDialogTitle>
            <AlertDialogDescription>
              Da questo momento l'agente legge {conferma} ogni {stato.intervallo_minuti} minuti, in sola lettura: le email già presenti prima di adesso non vengono elaborate.
              {stato.modalita_prova ? " Con la modalità prova attiva gli elementi vengono solo simulati e non entrano nel CRM." : " Gli ordini completi vengono creati nel CRM."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction onClick={() => conferma && attiva.mutate({ indirizzo: conferma, attiva: true })}>Attiva</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function Controlli({ stato }: { stato: StatoAgente }) {
  const imposta = useAzioneAgente("/impostazioni");
  const esegui = useAzioneAgente("/esegui", "Controllo completato");
  const [ora, setOra] = useState(stato.ora_richiamo);
  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold">Funzionamento</h2>
      <div className="divide-y rounded-xl border bg-card">
        <label className="flex min-h-11 items-center justify-between gap-3 p-4">
          <span className="min-w-0">
            <span className="block text-sm">In funzione</span>
            <span className="block text-xs text-muted-foreground">{stato.in_pausa ? "In pausa: nessuna lettura delle caselle" : `Controlla ogni ${stato.intervallo_minuti} minuti anche con l'app chiusa`}</span>
          </span>
          <Switch checked={!stato.in_pausa} disabled={imposta.isPending} onCheckedChange={(v) => imposta.mutate({ in_pausa: !v })} />
        </label>
        <label className="flex min-h-11 items-center justify-between gap-3 p-4">
          <span className="min-w-0">
            <span className="block text-sm">Modalità prova</span>
            <span className="block text-xs text-muted-foreground">Mostra cosa creerebbe, senza scrivere nel CRM</span>
          </span>
          <Switch checked={stato.modalita_prova} disabled={imposta.isPending} onCheckedChange={(v) => imposta.mutate({ modalita_prova: v })} />
        </label>
        {stato.ai && (
          <div className="flex min-h-11 items-center justify-between gap-3 p-4">
            <span className="min-w-0">
              <span className="block text-sm">AI per i casi dubbi</span>
              <span className="block break-words text-xs text-muted-foreground">
                {stato.ai.attiva
                  ? stato.ai.ultimo_errore && stato.ai.ultimo_errore_at && Date.now() - new Date(stato.ai.ultimo_errore_at).getTime() < 86_400_000
                    ? `Ultimo problema: ${stato.ai.ultimo_errore}`
                    : "Propone mandante, cliente o scadenza con la frase della mail: confermi tu"
                  : "Non attiva: il bot usa solo le regole. Si attiva con la chiave sul server"}
              </span>
            </span>
            <StatusBadge tone={stato.ai.attiva ? "success" : "neutral"} label={stato.ai.attiva ? "Attiva" : "Spenta"} />
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <Label htmlFor="ora-richiamo" className="block text-sm font-normal">Ora dei promemoria</Label>
            <span className="block text-xs text-muted-foreground">Quando ricordarti una scadenza letta in una email (distinta dalla scadenza stessa)</span>
          </div>
          <div className="flex items-center gap-2">
            <Input id="ora-richiamo" type="time" className="h-11 w-28" value={ora} onChange={(e) => setOra(e.target.value)} />
            <Button variant="outline" className="h-11" disabled={ora === stato.ora_richiamo || imposta.isPending} onClick={() => imposta.mutate({ ora_richiamo: ora })}>Salva</Button>
          </div>
        </div>
      </div>
      <Button variant="outline" className="h-11 w-full gap-2 sm:w-auto" disabled={esegui.isPending} onClick={() => esegui.mutate()}>
        <RefreshCw className="h-4 w-4" />Controlla adesso
      </Button>
    </section>
  );
}

function RigaVoce({ v, onCorreggi }: { v: VoceCoda; onCorreggi?: (v: VoceCoda) => void }) {
  const scarta = useAzioneAgente((x: { chiave: string }) => `/azioni/${encodeURIComponent(x.chiave)}/scarta`, "Voce archiviata");
  const riprova = useAzioneAgente((x: { id: string }) => `/messaggi/${x.id}/riprova`, "Nuovo tentativo avviato");
  const link = linkElemento(v);
  const tone = v.stato === "errore" ? "danger" : v.stato === "in_coda" ? "warning" : v.stato === "simulata" ? "info" : "success";
  const etichetta = v.stato === "errore" ? "Errore" : v.stato === "in_coda" ? "Da verificare" : v.stato === "simulata" ? "Simulato" : "Creato, da controllare";
  return (
    <div className="space-y-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="min-w-0 text-xs text-muted-foreground">{TIPO_ELEMENTO[v.tipo] ?? v.tipo} · {quando(v.ricevuta)}</p>
        <StatusBadge tone={tone} label={etichetta} />
      </div>
      <p className="break-words text-sm font-semibold">{v.titolo}</p>
      {v.da_verificare && <p className="break-words text-sm text-warning">{v.da_verificare}</p>}
      <p className="break-words text-xs text-muted-foreground">
        Da email · {v.mittente ?? "mittente sconosciuto"} · {v.oggetto ?? "(senza oggetto)"}
        {v.mandante?.nome ? ` · ${v.mandante.nome}` : ""}{v.grossista?.nome ? ` · ${v.grossista.nome}` : ""}{v.lotto ? " · prova" : ""}
      </p>
      <div className="flex flex-wrap gap-2">
        {link && <Button asChild size="sm" className="h-11 gap-1"><Link to={link}>Apri<ArrowUpRight className="h-4 w-4" /></Link></Button>}
        {onCorreggi && <Button size="sm" variant="outline" className="h-11" onClick={() => onCorreggi(v)}>{v.abbinare?.length ? `Abbina ${v.abbinare.length} prodott${v.abbinare.length === 1 ? "o" : "i"}` : "Correggi"}</Button>}
        {v.stato === "errore" && v.tipo === "messaggio" && <Button size="sm" variant="outline" className="h-11" onClick={() => riprova.mutate({ id: v.messaggio_id })}>Riprova</Button>}
        {v.chiave && v.stato !== "applicata" && <Button size="sm" variant="ghost" className="h-11" onClick={() => scarta.mutate({ chiave: v.chiave! })}>Archivia</Button>}
      </div>
    </div>
  );
}

function Coda() {
  const coda = useCodaAgente();
  const [voce, setVoce] = useState<VoceCoda | null>(null);
  if (coda.isLoading) return <ListSkeleton rows={3} />;
  if (coda.isError) return <Errore messaggio={(coda.error as Error).message} riprova={() => coda.refetch()} />;
  if (!coda.data?.length) return <Vuoto icona={ShieldCheck} titolo="Niente da verificare" testo="Quando un'email non basta per creare un elemento certo (grossista non riconosciuto, prodotto ambiguo, allegato illeggibile) compare qui con il dato mancante." />;
  return (
    <>
      <div className="divide-y rounded-xl border bg-card">{coda.data.map((v, i) => <RigaVoce key={v.chiave ?? `m${v.messaggio_id}-${i}`} v={v} onCorreggi={setVoce} />)}</div>
      <CorreggiDialog key={voce?.messaggio_id ?? "-"} voce={voce} onClose={() => setVoce(null)} />
    </>
  );
}

function Creati() {
  const el = useElementiAgente();
  if (el.isLoading) return <ListSkeleton rows={3} />;
  if (el.isError) return <Errore messaggio={(el.error as Error).message} riprova={() => el.refetch()} />;
  if (!el.data?.length) return <Vuoto icona={Inbox} titolo="Ancora nessun elemento da email" testo="Ordini, conferme, promemoria e documenti creati dall'agente compaiono qui e nelle rispettive pagine, con l'indicazione Da email." />;
  return <div className="divide-y rounded-xl border bg-card">{el.data.map((v) => <RigaVoce key={v.chiave} v={{ ...v, correggibile: [], candidati: null, errore: null, categoria: null, correzioni: null }} />)}</div>;
}

function RisultatoAnteprima({ r }: { r: Anteprima }) {
  const a = r.analisi;
  return (
    <div className="space-y-2 p-4">
      <p className="text-xs text-muted-foreground">{r.nome}{r.ricevuta ? ` · ${quando(r.ricevuta)}` : ""}</p>
      <p className="break-words text-sm font-semibold">{r.oggetto ?? "(senza oggetto)"}</p>
      {r.errore && <p className="text-sm text-destructive">{r.errore}</p>}
      {a && (
        <>
          <p className="text-xs text-muted-foreground">
            {CATEGORIA_EMAIL[a.categoria] ?? a.categoria}
            {a.mittenteEffettivo ? ` · da ${a.mittenteEffettivo}` : ""}{a.inoltratoDa ? ` (inoltrata da ${a.inoltratoDa})` : ""}
            {a.mandante ? ` · mandante ${a.mandante.nome}` : ""}{a.grossista ? ` · grossista ${a.grossista.nome}` : ""}
          </p>
          {a.azioni.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nessun elemento: {a.categoria === "personale" || a.categoria === "pubblicita" ? "email non di lavoro" : "solo informativa"}.</p>
          ) : (
            <ul className="space-y-2">
              {a.azioni.map((z) => (
                <li key={z.chiave} className="rounded-lg bg-muted/50 p-3 text-sm">
                  <span className="block break-words">{z.titolo}</span>
                  <span className="block text-xs text-muted-foreground">{z.soloCoda ? "Resterebbe in Da verificare" : `Comparirebbe in ${z.dove}`}</span>
                  {z.daVerificare && <span className="block break-words text-xs text-warning">{z.daVerificare}</span>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function AnteprimaTab({ stato }: { stato: StatoAgente }) {
  const campioni = useCampioni();
  const anteprima = useAnteprimaAgente();
  const [scelti, setScelti] = useState<string[]>([]);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Mostra cosa capirebbe e cosa creerebbe l'agente, senza salvare nulla e senza spostare il punto di lettura delle caselle.</p>
      {campioni.data && (
        <div className="grid grid-cols-1 gap-1 rounded-xl border bg-card p-2 sm:grid-cols-2">
          {campioni.data.map((c) => (
            <label key={c} className="flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm">
              <Checkbox checked={scelti.includes(c)} onCheckedChange={(v) => setScelti((s) => (v ? [...s, c] : s.filter((x) => x !== c)))} />
              <span className="min-w-0 truncate">{c}</span>
            </label>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button className="h-11 gap-2" disabled={anteprima.isPending || (!scelti.length && !campioni.data?.length)} onClick={() => anteprima.mutate({ campioni: scelti.length ? scelti : campioni.data })}>
          <Play className="h-4 w-4" />{scelti.length ? `Anteprima di ${scelti.length}` : "Anteprima di tutti i campioni"}
        </Button>
        {stato.caselle.filter((c) => c.password_presente).map((c) => (
          <Button key={c.indirizzo} variant="outline" className="h-11" disabled={anteprima.isPending} onClick={() => anteprima.mutate({ casella: c.indirizzo, n: 10 })}>
            Ultime 10 di {c.nome}
          </Button>
        ))}
      </div>
      {anteprima.isPending && <ListSkeleton rows={3} />}
      {anteprima.data && <div className="divide-y rounded-xl border bg-card">{anteprima.data.map((r, i) => <RisultatoAnteprima key={`${r.nome}-${i}`} r={r} />)}</div>}
    </div>
  );
}

function ProvaTab() {
  const lotti = useLottiProva();
  const avvia = useAzioneAgente<{ lotto: string; messaggi: number }>("/prova/avvia", "Prova completata");
  const annulla = useAzioneAgente("/prova/annulla", "Prova annullata: rimossi solo i record creati dalla prova");
  const riavvio = useAzioneAgente("/prova/riavvio", "Il worker si fermerà alla prossima scrittura");
  const [daAnnullare, setDaAnnullare] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Elabora i campioni dimostrativi nel CRM di prova come se fossero arrivati per email. "Annulla prova" toglie solo ciò che la prova ha creato e lascia ordini preesistenti e modifiche fatte a mano.</p>
      <div className="flex flex-wrap gap-2">
        <Button className="h-11 gap-2" disabled={avvia.isPending} onClick={() => avvia.mutate({})}><Mail className="h-4 w-4" />Avvia prova con i campioni</Button>
        <Button variant="outline" className="h-11 gap-2" disabled={riavvio.isPending} onClick={() => riavvio.mutate()}><RotateCcw className="h-4 w-4" />Simula riavvio a metà</Button>
      </div>
      {lotti.isLoading ? <ListSkeleton rows={2} /> : !lotti.data?.length ? (
        <p className="text-sm text-muted-foreground">Nessuna prova in corso.</p>
      ) : (
        <div className="divide-y rounded-xl border bg-card">
          {lotti.data.map((l) => (
            <div key={l.lotto} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="text-sm font-semibold">Prova del {quando(l.creato_at)}</p>
                <p className="text-xs text-muted-foreground tabular-nums">{l.messaggi} email · {l.applicate} elementi creati · {l.da_verificare} da verificare · {l.duplicati} doppioni riconosciuti</p>
              </div>
              <Button variant="outline" className="h-11" onClick={() => setDaAnnullare(l.lotto)}>Annulla prova</Button>
            </div>
          ))}
        </div>
      )}
      <AlertDialog open={!!daAnnullare} onOpenChange={(v) => !v && setDaAnnullare(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Annullare questa prova?</AlertDialogTitle>
            <AlertDialogDescription>Vengono rimossi gli ordini, le conferme, i promemoria e i documenti creati dalla prova. Restano quelli modificati a mano nel frattempo.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Indietro</AlertDialogCancel>
            <AlertDialogAction onClick={() => daAnnullare && annulla.mutate({ lotto: daAnnullare })}>Annulla prova</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function AgenteEmail() {
  const { abilitato, titolare, configurato, isLoading } = useAgenteEmailAbilitato();
  const stato = useStatoAgente(abilitato);
  const collega = useAzioneAgente("/collega", "Agente collegato al CRM");

  let corpo: React.ReactNode;
  if (isLoading || (abilitato && stato.isLoading)) corpo = <ListSkeleton rows={4} />;
  else if (!titolare) corpo = <Vuoto icona={ShieldCheck} titolo="Funzione personale" testo="L'agente email è riservato al profilo di Tommaso Salti." />;
  else if (!configurato) corpo = <Vuoto icona={AlertTriangle} titolo="Servizio non configurato" testo="Questa versione dell'app non conosce l'indirizzo del servizio agente email (variabile VITE_AGENTE_EMAIL_URL)." />;
  else if (stato.isError) corpo = <Errore messaggio={(stato.error as Error).message} riprova={() => stato.refetch()} />;
  else if (stato.data && !stato.data.collegato)
    corpo = (
      <Vuoto
        icona={Link2}
        titolo="Collega l'agente al CRM"
        testo="Il servizio genera una chiave che resta sul server; nel CRM viene registrata solo la sua impronta, con il tuo profilo. Nessuna password da inserire."
        azione={<Button className="mt-2 h-11" disabled={collega.isPending} onClick={() => collega.mutate()}>Collega</Button>}
      />
    );
  else if (stato.data) {
    const s = stato.data;
    corpo = (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl border bg-card p-4 sm:p-6">
          <div>
            <p className="text-xs text-muted-foreground">Da verificare</p>
            <p className="text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">{s.conteggi.da_verificare}</p>
          </div>
          <div className="text-xs text-muted-foreground tabular-nums sm:text-right">
            <p>{s.conteggi.create_24h} creati nelle ultime 24 ore</p>
            <p>{s.conteggi.in_attesa} email in lavorazione{s.conteggi.errori ? ` · ${s.conteggi.errori} con errore` : ""}</p>
            <p>{s.in_pausa ? "In pausa" : s.modalita_prova ? "Modalità prova" : "In funzione"}{s.demo ? " · ambiente dimostrativo" : ""}</p>
          </div>
        </div>
        <Tabs defaultValue="coda" className="space-y-4">
          <TabsList className="h-auto w-full flex-wrap justify-start">
            <TabsTrigger value="coda" className="min-h-11">Da verificare</TabsTrigger>
            <TabsTrigger value="creati" className="min-h-11">Creati</TabsTrigger>
            <TabsTrigger value="anteprima" className="min-h-11">Anteprima</TabsTrigger>
            {s.demo && <TabsTrigger value="prova" className="min-h-11">Prova</TabsTrigger>}
            <TabsTrigger value="caselle" className="min-h-11">Caselle</TabsTrigger>
          </TabsList>
          <TabsContent value="coda"><Coda /></TabsContent>
          <TabsContent value="creati"><Creati /></TabsContent>
          <TabsContent value="anteprima"><AnteprimaTab stato={s} /></TabsContent>
          {s.demo && <TabsContent value="prova"><ProvaTab /></TabsContent>}
          <TabsContent value="caselle" className="space-y-6"><Caselle stato={s} /><Controlli stato={s} /></TabsContent>
        </Tabs>
      </div>
    );
  }

  return (
    <MainLayout>
      <div className="min-w-0 space-y-6 animate-fade-in">
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground"><Link to="/impostazioni" className="hover:underline">Impostazioni</Link></p>
          <h1 className="font-display text-2xl font-bold tracking-tight"><TitoloAccento testo="Agente email" /></h1>
          <p className="text-sm text-muted-foreground">Legge le tue caselle Gmail in sola lettura e porta ordini, conferme, promemoria e documenti nelle pagine giuste.</p>
        </div>
        {corpo}
      </div>
    </MainLayout>
  );
}
