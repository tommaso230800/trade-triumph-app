import { lazy, Suspense, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Bell, BellRing, Brain, CalendarPlus, Eraser, Link2, Loader2, Mail, Paperclip, RefreshCw, ShoppingCart, StickyNote, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useConfermaOrdine } from "@/components/ordini/ConfermaOrdine";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { annullaProposta, aggiornaProposta, controllaEsitoEmail, eseguiProposta, ETICHETTA_STATO, indirizziDaTesto, segnaOrdineCreato, type DatiEmail, type MessaggioAssistente, type PropostaApp, type StatoProposta } from "@/lib/assistente";

const NuovoOrdineDialog = lazy(() => import("@/components/ordini/NuovoOrdineDialog").then((m) => ({ default: m.NuovoOrdineDialog })));

const TONO: Record<StatoProposta, StatusTone> = { proposta: "warning", in_corso: "info", eseguita: "success", errore: "danger", incerta: "warning", annullata: "neutral", sostituita: "neutral" };

const quando = (data: string, ora: string | null) => {
  const d = new Date(`${data}T12:00:00Z`);
  return `${d.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}${ora ? ` alle ${ora}` : ""}`;
};

interface Props {
  messaggio: MessaggioAssistente;
  proposta: PropostaApp;
  onAggiornata: () => void;
  onApri?: () => void;
}

/** Scheda di un'azione proposta dall'assistente: nulla si esegue senza il tocco dell'utente. */
export function PropostaCard({ messaggio, proposta, onAggiornata, onApri }: Props) {
  const [lavoro, setLavoro] = useState(false);
  const p = proposta;
  if (p.tipo === "conferma_invio") return null;
  if (p.tipo === "ordine") return <OrdineCard messaggio={messaggio} proposta={p} onAggiornata={onAggiornata} onApri={onApri} />;
  if (p.tipo === "cliente") return <ClienteCard proposta={p} messaggio={messaggio} onAggiornata={onAggiornata} onApri={onApri} />;

  const esegui = async (modifiche?: Partial<DatiEmail>) => {
    if (lavoro) return;
    setLavoro(true);
    try {
      // L'esito resta scritto sulla scheda (stato + motivo): niente avvisi sopra la tastiera.
      await eseguiProposta(messaggio, p, modifiche);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Operazione non riuscita");
    } finally {
      setLavoro(false);
      onAggiornata();
    }
  };

  const annulla = async () => {
    try {
      await annullaProposta(messaggio, p);
      onAggiornata();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Non annullabile");
    }
  };

  const aperta = p.stato === "proposta" || p.stato === "errore";
  const stato = <StatusBadge tone={TONO[p.stato] ?? "neutral"} label={ETICHETTA_STATO[p.stato] ?? p.stato} />;
  const errore = p.stato !== "eseguita" && p.errore ? <p className="text-xs text-destructive">{p.errore}</p> : null;

  if (p.tipo === "email") return <EmailCard messaggio={messaggio} proposta={p} lavoro={lavoro} setLavoro={setLavoro} esegui={esegui} annulla={annulla} stato={stato} errore={errore} onAggiornata={onAggiornata} onApri={onApri} />;

  let icona = <Bell className="h-4 w-4" />;
  let titolo = "";
  let dettaglio: React.ReactNode = null;
  let azione = "Conferma";
  if (p.tipo === "promemoria") {
    titolo = p.dati.titolo;
    dettaglio = <p className="text-xs text-muted-foreground first-letter:uppercase">{quando(p.dati.data, p.dati.ora)}{p.dati.descrizione ? ` · ${p.dati.descrizione}` : ""}</p>;
    azione = "Crea promemoria";
  } else if (p.tipo === "memoria") {
    icona = <Brain className="h-4 w-4" />;
    titolo = p.dati.testo;
    dettaglio = <p className="text-xs text-muted-foreground">{p.dati.ambito === "commerciale" ? "Memoria commerciale" : "Memoria personale"}, visibile solo a te</p>;
    azione = "Ricorda";
  } else if (p.tipo === "nota") {
    icona = <StickyNote className="h-4 w-4" />;
    titolo = p.dati.testo;
    dettaglio = <Link to={`/clienti/${p.dati.cliente_id}`} onClick={onApri} className="block text-xs font-medium text-primary underline-offset-2 hover:underline">Nota su {p.dati.cliente_nome ?? "cliente"}</Link>;
    azione = "Salva nota";
  } else if (p.tipo === "appuntamento") {
    icona = <CalendarPlus className="h-4 w-4" />;
    titolo = p.dati.titolo;
    dettaglio = <p className="text-xs text-muted-foreground first-letter:uppercase">{[quando(p.dati.data, p.dati.ora), p.dati.cliente_nome, p.dati.luogo, p.dati.descrizione].filter(Boolean).join(" · ")}</p>;
    azione = "Metti in agenda";
  } else if (p.tipo === "promemoria_fatto") {
    icona = <BellRing className="h-4 w-4" />;
    titolo = p.dati.titolo;
    dettaglio = <p className="text-xs text-muted-foreground">Promemoria da segnare come fatto</p>;
    azione = "Segna fatto";
  } else if (p.tipo === "dimentica") {
    icona = <Eraser className="h-4 w-4" />;
    titolo = p.dati.testo;
    dettaglio = <p className="text-xs text-muted-foreground">Verrà cancellato dalla memoria dell'assistente</p>;
    azione = "Dimentica";
  } else if (p.tipo === "abbina_conferma") {
    icona = <Link2 className="h-4 w-4" />;
    titolo = "Abbina la conferma all'ordine";
    dettaglio = (
      <div className="flex flex-wrap gap-3 text-xs">
        <Link to={`/mail?id=${p.dati.mail_id}`} onClick={onApri} className="font-medium text-primary underline-offset-2 hover:underline">Apri mail</Link>
        <Link to={`/ordini?ordine=${p.dati.ordine_id}`} onClick={onApri} className="font-medium text-primary underline-offset-2 hover:underline">Apri ordine</Link>
      </div>
    );
    azione = "Abbina";
  }

  const link = p.stato === "eseguita" && typeof p.esito?.link === "string" && p.esito.link.startsWith("/") ? p.esito.link : null;
  return (
    <div className="space-y-2 rounded-xl border border-border bg-card p-3 arioso:rounded-2xl">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 text-muted-foreground">{icona}</span>
        <p className="min-w-0 flex-1 break-words text-sm font-medium">{titolo}</p>
        {stato}
      </div>
      {dettaglio}
      {errore}
      {link && <Link to={link} onClick={onApri} className="inline-flex min-h-11 items-center text-xs font-medium text-primary underline-offset-2 hover:underline">Apri</Link>}
      {aperta && (
        <div className="flex gap-2">
          <Button size="sm" className="min-h-11 flex-1 arioso:rounded-full" disabled={lavoro} onClick={() => esegui()}>
            {lavoro && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {p.stato === "errore" ? "Riprova" : azione}
          </Button>
          <Button size="sm" variant="outline" className="min-h-11 arioso:rounded-full" disabled={lavoro} onClick={annulla}>No</Button>
        </div>
      )}
    </div>
  );
}

function EmailCard({ messaggio, proposta: p, lavoro, setLavoro, esegui, annulla, stato, errore, onAggiornata, onApri }: {
  messaggio: MessaggioAssistente;
  proposta: Extract<PropostaApp, { tipo: "email" }>;
  lavoro: boolean;
  setLavoro: (v: boolean) => void;
  esegui: (m?: Partial<DatiEmail>) => Promise<void>;
  annulla: () => Promise<void>;
  stato: React.ReactNode;
  errore: React.ReactNode;
  onAggiornata: () => void;
  onApri?: () => void;
}) {
  const d = p.dati;
  const [modifica, setModifica] = useState(false);
  const [a, setA] = useState(d.a.join(", "));
  const [cc, setCc] = useState(d.cc.join(", "));
  const [oggetto, setOggetto] = useState(d.oggetto);
  const [corpo, setCorpo] = useState(d.corpo);
  const [conferma, setConferma] = useState(false);
  const [riinvio, setRiinvio] = useState(false);
  const aperta = p.stato === "proposta" || p.stato === "errore";
  const modo = d.modo === "risposta" ? "Risposta" : d.modo === "inoltro" ? "Inoltro" : "Nuova email";
  const correnti = (): Partial<DatiEmail> => ({ a: indirizziDaTesto(a), cc: indirizziDaTesto(cc), oggetto: oggetto.trim(), corpo });
  const destinatari = modifica ? indirizziDaTesto(a) : d.a;
  const esito = p.esito as { mittente?: string; a?: string[] } | null | undefined;

  const salva = async () => {
    setLavoro(true);
    try {
      await aggiornaProposta(messaggio.id, p.id, { dati: { ...d, ...correnti() } as DatiEmail });
      setModifica(false);
      onAggiornata();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Bozza non salvata");
    } finally {
      setLavoro(false);
    }
  };

  const controlla = async () => {
    setLavoro(true);
    try {
      await controllaEsitoEmail(messaggio, p);
    } finally {
      setLavoro(false);
      onAggiornata();
    }
  };

  // Esito incerto verificato a mano in Gmail: non è partita, si autorizza un NUOVO invio.
  const nuovoInvio = async () => {
    setRiinvio(false);
    await aggiornaProposta(messaggio.id, p.id, { stato: "errore", errore: "Riprovato dopo controllo in Posta inviata" }).catch(() => undefined);
    await esegui();
  };

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-3 arioso:rounded-2xl">
      <div className="flex items-start gap-2">
        <Mail className="mt-0.5 h-4 w-4 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{modo}</p>
          <p className="text-xs text-muted-foreground">Da casella {d.casella === "agenzia" ? "agenzia" : "personale"}{d.mail_id ? " · " : ""}{d.mail_id && <Link to={`/mail?id=${d.mail_id}`} onClick={onApri} className="text-primary underline-offset-2 hover:underline">mail originale</Link>}</p>
        </div>
        {stato}
      </div>

      {modifica ? (
        <div className="space-y-2">
          <label className="block space-y-1 text-xs text-muted-foreground">A<Input value={a} onChange={(e) => setA(e.target.value)} inputMode="email" className="text-sm" placeholder={d.modo === "risposta" ? "Mittente della mail originale" : ""} /></label>
          <label className="block space-y-1 text-xs text-muted-foreground">Cc<Input value={cc} onChange={(e) => setCc(e.target.value)} inputMode="email" className="text-sm" /></label>
          <label className="block space-y-1 text-xs text-muted-foreground">Oggetto<Input value={oggetto} onChange={(e) => setOggetto(e.target.value)} className="text-sm" placeholder={d.modo !== "nuova" ? "Automatico (Re:/I: + oggetto originale)" : ""} /></label>
          <Textarea value={corpo} onChange={(e) => setCorpo(e.target.value)} rows={8} className="text-sm" />
        </div>
      ) : (
        <div className="space-y-1 text-sm">
          <p className="text-xs text-muted-foreground"><span className="text-foreground">A:</span> {d.a.length ? d.a.join(", ") : d.modo === "risposta" ? "mittente della mail originale" : "—"}</p>
          {d.cc.length > 0 && <p className="text-xs text-muted-foreground"><span className="text-foreground">Cc:</span> {d.cc.join(", ")}</p>}
          <p className="text-xs text-muted-foreground"><span className="text-foreground">Oggetto:</span> {d.oggetto || "automatico"}</p>
          <p className="max-h-60 overflow-y-auto whitespace-pre-wrap rounded-lg bg-muted/50 p-3 text-sm">{d.corpo}</p>
          {d.allegati.length > 0 && <p className="flex items-center gap-1 text-xs text-muted-foreground"><Paperclip className="h-3 w-3" />{d.allegati.length === 1 ? "1 allegato" : `${d.allegati.length} allegati`} dalla mail originale</p>}
        </div>
      )}

      {p.stato === "eseguita" && esito?.mittente && <p className="text-xs text-muted-foreground">Inviata da {esito.mittente} a {(esito.a ?? []).join(", ")}</p>}
      {errore}

      {aperta && (
        <div className="flex flex-wrap gap-2">
          {modifica ? (
            <>
              <Button size="sm" className="min-h-11 flex-1 arioso:rounded-full" disabled={lavoro} onClick={salva}>Salva bozza</Button>
              <Button size="sm" variant="outline" className="min-h-11 arioso:rounded-full" disabled={lavoro} onClick={() => setModifica(false)}>Chiudi</Button>
            </>
          ) : (
            <>
              <Button size="sm" className="min-h-11 flex-1 arioso:rounded-full" disabled={lavoro} onClick={() => setConferma(true)}>
                {lavoro && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {p.stato === "errore" ? "Riprova invio" : "Invia"}
              </Button>
              <Button size="sm" variant="outline" className="min-h-11 arioso:rounded-full" disabled={lavoro} onClick={() => setModifica(true)}>Modifica</Button>
              <Button size="sm" variant="ghost" className="min-h-11 arioso:rounded-full" disabled={lavoro} onClick={annulla}>Scarta</Button>
            </>
          )}
        </div>
      )}
      {(p.stato === "incerta" || p.stato === "in_corso") && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" className="min-h-11 flex-1 arioso:rounded-full" disabled={lavoro} onClick={controlla}>
            {lavoro ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}Controlla esito
          </Button>
          {p.stato === "incerta" && <Button size="sm" variant="outline" className="min-h-11 arioso:rounded-full" disabled={lavoro} onClick={() => setRiinvio(true)}>Non è partita</Button>}
        </div>
      )}

      <AlertDialog open={conferma} onOpenChange={setConferma}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Inviare l'email?</AlertDialogTitle>
            <AlertDialogDescription>
              {destinatari.length ? `A ${destinatari.join(", ")}` : "Al mittente della mail originale"}{d.cc.length ? `, in copia ${d.cc.join(", ")}` : ""}. Partirà dalla casella {d.casella === "agenzia" ? "dell'agenzia" : "personale"}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction onClick={() => esegui()}>Invia</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={riinvio} onOpenChange={setRiinvio}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hai controllato Posta inviata?</AlertDialogTitle>
            <AlertDialogDescription>Invia di nuovo solo se in Gmail, nella casella {d.casella === "agenzia" ? "dell'agenzia" : "personale"}, l'email NON c'è. Altrimenti il destinatario la riceverà due volte.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction onClick={nuovoInvio}>Non c'è, invia</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

type PropsTipo<T extends PropostaApp["tipo"]> = { messaggio: MessaggioAssistente; proposta: Extract<PropostaApp, { tipo: T }>; onAggiornata: () => void; onApri?: () => void };

/** Ordine preparato: si completa e si salva SOLO nel modulo Nuovo ordine (prezzi, sconti, controlli e conferma sono i suoi). */
function OrdineCard({ messaggio, proposta: p, onAggiornata, onApri }: PropsTipo<"ordine">) {
  const [aperto, setAperto] = useState(false);
  const { confermaOrdine, mostraConferma } = useConfermaOrdine();
  const d = p.dati;
  const ordine = p.esito as { codice?: string | null; link?: string } | null | undefined;
  const aperta = p.stato === "proposta" || p.stato === "errore";
  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-3 arioso:rounded-2xl">
      <div className="flex items-start gap-2">
        <ShoppingCart className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-medium">{d.cliente_nome ?? "Cliente"}</p>
          <p className="text-xs text-muted-foreground">{d.azienda_nome ?? "Azienda"}</p>
        </div>
        <StatusBadge tone={TONO[p.stato] ?? "neutral"} label={p.stato === "proposta" ? "Preparato" : p.stato === "eseguita" ? "Ordine creato" : ETICHETTA_STATO[p.stato]} />
      </div>
      <ul className="space-y-1 text-sm">
        {d.righe.map((r, i) => (
          <li key={`${r.prodotto_id}-${i}`} className="flex justify-between gap-3"><span className="min-w-0 break-words">{r.nome ?? "Prodotto"}{r.omaggio ? <span className="text-muted-foreground"> · omaggio</span> : null}</span><span className="shrink-0 tabular-nums">{[r.cartoni ? `${r.cartoni} ct` : "", r.pezzi ? `${r.pezzi} pz` : ""].filter(Boolean).join(" + ")}</span></li>
        ))}
      </ul>
      {d.note && <p className="break-words text-xs text-muted-foreground">{d.note}</p>}
      {aperta && <p className="text-xs text-muted-foreground">Prezzi e sconti si calcolano nel modulo ordine. Nulla è ancora salvato.</p>}
      {p.stato === "eseguita" && ordine?.link && <Link to={ordine.link} onClick={onApri} className="inline-flex min-h-11 items-center text-xs font-medium text-primary underline-offset-2 hover:underline">Apri {ordine.codice ?? "ordine"}</Link>}
      {aperta && (
        <div className="flex gap-2">
          <Button size="sm" className="min-h-11 flex-1 arioso:rounded-full" onClick={() => setAperto(true)}>Controlla e salva</Button>
          <Button size="sm" variant="outline" className="min-h-11 arioso:rounded-full" onClick={() => annullaProposta(messaggio, p).then(onAggiornata, () => toast.error("Non annullabile"))}>Scarta</Button>
        </div>
      )}
      {aperto && (
        <Suspense fallback={null}>
          <NuovoOrdineDialog
            open
            onOpenChange={(v) => { if (!v) setAperto(false); }}
            prefill={{ cliente_id: d.cliente_id, azienda_id: d.azienda_id, origine: "chat", note: d.note, righe: d.righe.map((r) => ({ prodotto_id: r.prodotto_id, quantita_cartoni: r.cartoni, quantita_pezzi: r.pezzi, is_omaggio: r.omaggio })) }}
            onOrderCreated={(dati) => {
              setAperto(false);
              // Chiamata dal modulo solo dopo il salvataggio di testata e righe.
              mostraConferma(dati);
              void segnaOrdineCreato(messaggio, p, { id: dati.proforma.ordine_id, codice: dati.codice }).catch(() => toast.error("Ordine salvato, ma la chat non si è aggiornata: lo trovi in Ordini")).finally(onAggiornata);
            }}
          />
        </Suspense>
      )}
      {confermaOrdine}
    </div>
  );
}

/** Nuovo cliente preparato: apre la scheda già compilata, il salvataggio (e il controllo doppioni) resta lì. */
function ClienteCard({ messaggio, proposta: p, onAggiornata, onApri }: PropsTipo<"cliente">) {
  const navigate = useNavigate();
  const d = p.dati;
  return (
    <div className="space-y-2 rounded-xl border border-border bg-card p-3 arioso:rounded-2xl">
      <div className="flex items-start gap-2">
        <UserPlus className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <p className="min-w-0 flex-1 break-words text-sm font-medium">{d.nome}</p>
        <StatusBadge tone="neutral" label={p.stato === "annullata" ? "Annullato" : "Preparato"} />
      </div>
      <p className="break-words text-xs text-muted-foreground">{[d.indirizzo, d.citta, d.telefono, d.email].filter(Boolean).join(" · ") || "Solo il nome: completa la scheda"}</p>
      {p.stato === "proposta" && (
        <div className="flex gap-2">
          <Button size="sm" className="min-h-11 flex-1 arioso:rounded-full" onClick={() => { onApri?.(); navigate("/clienti?nuovo=1", { state: { nuovoCliente: d } }); }}>Apri scheda compilata</Button>
          <Button size="sm" variant="outline" className="min-h-11 arioso:rounded-full" onClick={() => annullaProposta(messaggio, p).then(onAggiornata, () => toast.error("Non annullabile"))}>Scarta</Button>
        </div>
      )}
    </div>
  );
}
