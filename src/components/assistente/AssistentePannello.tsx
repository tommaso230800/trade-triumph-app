import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, ArrowUp, Copy, FileText, History, Loader2, MapPin, Mic, MicOff, Paperclip, Plus, RotateCcw, Sparkles, Square, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useChatAssistente, useConversazioniAssistente, useMessaggiAssistente } from "@/hooks/useAssistente";
import { aggiornaProposta, bozzaApprovabile, caricaMessaggi, eApprovazioneInvio, eseguiProposta, type MessaggioAssistente } from "@/lib/assistente";
import { TestoAssistente } from "@/components/clienti/TestoAssistente";
import { useImpostazioniDot, useNomePagina } from "@/hooks/useDot";
import { leggiAllegatoChat, MAX_ALLEGATI, type AllegatoChat } from "@/lib/dot";
import { livelloPermesso, paginaAperta } from "../../../supabase/functions/_shared/assistenteTipi";
import { PERMESSO_AZIONE } from "../../../supabase/functions/_shared/assistenteProposte";
import { PropostaCard } from "./PropostaCard";
import { PassiDot } from "./PassiDot";
import { VisteDot } from "./VisteDot";
import { CentroAttivita } from "./CentroAttivita";
import { AttivitaAssistente } from "./AttivitaAssistente";

const SUGGERIMENTI = [
  "Cosa devo fare oggi?",
  "Ci sono mail a cui devo rispondere?",
  "Quali conferme d'ordine non sono ancora abbinate?",
  "Chi compra meno dell'anno scorso?",
  "Chi visito questa settimana?",
  "Provvigioni di questo mese",
];
const SUGGERIMENTI_PAGINA: Record<string, string[]> = {
  cliente: ["Situazione di questo cliente", "Cosa ha comprato di più quest'anno?", "Prepara un ordine come l'ultimo", "Segna una nota: "],
  azienda: ["Come va questa azienda quest'anno?", "Chi non la ordina da 60 giorni?", "I prodotti più venduti", "Trova l'ultimo listino"],
  ordine: ["Riassumi questo ordine", "È arrivata la conferma?", "Confronta con l'ordine precedente"],
  mail: ["Riassumi questa mail", "Prepara una risposta", "Leggi gli allegati"],
};
const VISTE = [["chat", "Chat"], ["attivita", "Da fare"], ["centro", "Attività"]] as const;
export type VistaAssistente = (typeof VISTE)[number][0];

const CHIAVE_CONV = "assistente:conversazione";

type Riconoscimento = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  start: () => void;
  stop: () => void;
};
type CostruttoreRiconoscimento = new () => Riconoscimento;

function riconoscimentoVocale(): CostruttoreRiconoscimento | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: CostruttoreRiconoscimento; webkitSpeechRecognition?: CostruttoreRiconoscimento };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const oraBreve = (iso: string) => new Date(iso).toLocaleString("it-IT", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short", timeZone: "Europe/Rome" });

interface Props {
  vistaIniziale?: VistaAssistente;
  /** Chiamata quando un collegamento porta a un'altra pagina (chiude il pannello). */
  onApri?: () => void;
  className?: string;
  /** Domanda da inviare subito all'apertura (arriva da un'altra pagina). */
  domanda?: { testo: string; n: number } | null;
  onDomandaUsata?: () => void;
  /** Cronologia sempre visibile a sinistra (pagina intera su computer). */
  conCronologia?: boolean;
}

/** DOT: chat con streaming, cronologia, voce, allegati, contesto della pagina, azioni da confermare e centro attività. */
export function AssistentePannello({ vistaIniziale = "chat", onApri, className, domanda, onDomandaUsata, conCronologia }: Props) {
  const [vista, setVista] = useState<VistaAssistente>(vistaIniziale);
  const [conv, setConv] = useState<string | null>(() => {
    try {
      return localStorage.getItem(CHIAVE_CONV);
    } catch {
      return null;
    }
  });
  const scegliConv = useCallback((id: string | null) => {
    setConv(id);
    try {
      if (id) localStorage.setItem(CHIAVE_CONV, id);
      else localStorage.removeItem(CHIAVE_CONV);
    } catch {
      /* archiviazione non disponibile */
    }
  }, []);
  const { data: conversazioni = [] } = useConversazioniAssistente();
  const { data: messaggi = [], isLoading, isError, refetch } = useMessaggiAssistente(conv);
  const { invia, ferma, inAttesa, scarta, corso } = useChatAssistente(conv, scegliConv);
  const { impostazioni } = useImpostazioniDot();
  const luogo = useLocation();
  const percorso = `${luogo.pathname}${luogo.search}`;
  const [senzaContesto, setSenzaContesto] = useState<string | null>(null);
  const aperta = senzaContesto === percorso ? null : paginaAperta(percorso);
  const { data: nomeAperta } = useNomePagina(aperta);
  const [allegati, setAllegati] = useState<AllegatoChat[]>([]);
  const [leggo, setLeggo] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const lavora = !!inAttesa && !inAttesa.errore;
  const [testo, setTesto] = useState("");
  const [ascolto, setAscolto] = useState(false);
  const riconoscimento = useRef<Riconoscimento | null>(null);
  const elenco = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const Vocale = riconoscimentoVocale();

  useEffect(() => setVista(vistaIniziale), [vistaIniziale]);

  // Conversazione salvata non più esistente (o di un altro account): si riparte da zero.
  useEffect(() => {
    if (conv && isError) scegliConv(null);
  }, [conv, isError, scegliConv]);

  useEffect(() => {
    const e = elenco.current;
    if (e) e.scrollTo({ top: conv || inAttesa ? e.scrollHeight : 0 });
  }, [conv, messaggi.length, inAttesa, vista]);

  // Mentre il testo arriva si resta in fondo, a meno che l'utente stia rileggendo sopra.
  useEffect(() => {
    const e = elenco.current;
    if (e && inAttesa && e.scrollHeight - e.scrollTop - e.clientHeight < 160) e.scrollTo({ top: e.scrollHeight });
  }, [corso, inAttesa]);

  useEffect(() => () => riconoscimento.current?.stop(), []);

  /** "Va bene, inviala": si invia solo se il testo è un'approvazione esplicita e la bozza è l'ultima mostrata. */
  const gestisciApprovazione = async (testoUtente: string, risposta: MessaggioAssistente) => {
    const conferme = risposta.proposte.filter((p) => p.tipo === "conferma_invio");
    if (!conferme.length) return;
    const c = conferme[0];
    if (c.tipo !== "conferma_invio") return;
    const tutti = await caricaMessaggi(risposta.conversazione_id).catch(() => [] as MessaggioAssistente[]);
    const motivo = !eApprovazioneInvio(testoUtente) ? "Per inviare scrivi una conferma esplicita (es. «inviala») o usa il pulsante Invia sulla bozza." : null;
    const scelta = motivo ? { ok: false as const, motivo } : bozzaApprovabile(tutti, c.dati.proposta_id);
    if ("motivo" in scelta) {
      // Il motivo compare sotto la risposta: nessuna email inviata.
      await aggiornaProposta(risposta.id, c.id, { stato: "errore", errore: scelta.motivo }).catch(() => undefined);
      refetch();
      return;
    }
    const r = await eseguiProposta(scelta.messaggio, scelta.proposta);
    await aggiornaProposta(risposta.id, c.id, { stato: r.stato, errore: r.stato === "eseguita" ? null : r.messaggio, esito: r.esito ?? null }).catch(() => undefined);
    // L'esito (inviata, errore, da verificare) si vede sulla bozza stessa.
    refetch();
  };

  /** Note e promemoria autorizzati come automatici: mai se la risposta ha letto testi di terzi (lo impone anche il database). */
  const eseguiAutomatiche = async (risposta: MessaggioAssistente) => {
    if (impostazioni.modalita !== "automatica" || risposta.extra?.esterno !== false) return;
    const pronte = risposta.proposte.filter((p) => p.stato === "proposta" && PERMESSO_AZIONE[p.tipo] && livelloPermesso(impostazioni.modalita, impostazioni.permessi, PERMESSO_AZIONE[p.tipo]!) === "automatico");
    for (const p of pronte) await eseguiProposta(risposta, p, undefined, true).catch(() => undefined);
    if (pronte.length) refetch();
  };

  const aggiungiFile = async (lista: FileList | null) => {
    if (!lista?.length) return;
    const nuovi = [...lista].slice(0, MAX_ALLEGATI - allegati.length);
    if (nuovi.length < lista.length) toast.info(`Al massimo ${MAX_ALLEGATI} allegati per messaggio`);
    setLeggo(true);
    for (const f of nuovi) {
      try {
        const a = await leggiAllegatoChat(f);
        setAllegati((l) => [...l, a].slice(0, MAX_ALLEGATI));
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Allegato non leggibile");
      }
    }
    setLeggo(false);
    if (file.current) file.current.value = "";
  };

  const manda = async (t = testo, riprova?: MessaggioAssistente) => {
    const pulito = t.trim() || (allegati.length && !riprova ? "Leggi l'allegato e dimmi cosa contiene" : "");
    if (!pulito || lavora || leggo) return;
    riconoscimento.current?.stop();
    setVista("chat");
    if (!riprova) {
      setTesto("");
      setAllegati([]);
    }
    const risposta = await invia(pulito, riprova, { allegati, pagina: aperta ? percorso : null });
    if (!risposta) return;
    await gestisciApprovazione(pulito, risposta);
    await eseguiAutomatiche(risposta);
  };

  // Domanda arrivata da un'altra pagina: si invia una sola volta, appena il pannello è pronto.
  const domandaInviata = useRef(0);
  const mandaRef = useRef(manda);
  mandaRef.current = manda;
  useEffect(() => {
    if (!domanda || domandaInviata.current === domanda.n) return;
    domandaInviata.current = domanda.n;
    void mandaRef.current(domanda.testo);
    onDomandaUsata?.();
  }, [domanda, onDomandaUsata]);

  const detta = () => {
    if (!Vocale) {
      toast.info("Dettatura non disponibile in questo browser: usa il microfono della tastiera.");
      return;
    }
    if (ascolto) {
      riconoscimento.current?.stop();
      return;
    }
    const r = new Vocale();
    r.lang = "it-IT";
    r.interimResults = true;
    r.continuous = false;
    const base = testo.trim();
    r.onresult = (e) => {
      let detto = "";
      for (let i = 0; i < e.results.length; i++) detto += e.results[i][0].transcript;
      setTesto(base ? `${base} ${detto}` : detto);
    };
    r.onend = () => setAscolto(false);
    r.onerror = (e) => {
      setAscolto(false);
      if (e?.error === "not-allowed") toast.error("Consenti l'uso del microfono nelle impostazioni");
    };
    riconoscimento.current = r;
    setAscolto(true);
    r.start();
  };

  const nuova = () => {
    scegliConv(null);
    scarta();
    setVista("chat");
    requestAnimationFrame(() => campo.current?.focus());
  };

  const chiedi = (t: string) => {
    setVista("chat");
    void manda(t);
  };

  const vuota = !conv && !inAttesa;

  const suggerimenti = (aperta && SUGGERIMENTI_PAGINA[aperta.tipo]) || SUGGERIMENTI;
  const voci = conversazioni.length === 0 && <p className="px-2 py-3 text-xs text-muted-foreground">Nessuna conversazione salvata</p>;
  const apriConv = (id: string) => {
    scegliConv(id);
    scarta();
    setVista("chat");
  };

  return (
    <div className={cn("flex h-full min-h-0", className)}>
      {conCronologia && (
        <aside className="hidden w-64 shrink-0 flex-col border-r border-border lg:flex">
          <div className="p-3"><Button variant="outline" className="min-h-11 w-full justify-start arioso:rounded-full" onClick={nuova}><Plus className="mr-2 h-4 w-4" />Nuova conversazione</Button></div>
          <nav aria-label="Conversazioni" className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-3">
            {voci}
            {conversazioni.map((c) => (
              <button key={c.id} type="button" aria-current={c.id === conv} onClick={() => apriConv(c.id)} className={cn("flex min-h-11 w-full flex-col justify-center rounded-lg px-3 py-2 text-left transition-colors duration-150 hover:bg-muted/60", c.id === conv && "bg-muted")}>
                <span className="w-full truncate text-sm">{c.titolo}</span>
                <span className="text-xs text-muted-foreground">{oraBreve(c.updated_at)}</span>
              </button>
            ))}
          </nav>
        </aside>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex items-center gap-1 border-b border-border px-2 py-2 sm:gap-2 sm:px-4">
        <div role="tablist" aria-label="Sezioni assistente" className="flex min-w-0 flex-1 gap-1 rounded-lg bg-muted p-1 arioso:rounded-full panel:rounded-full">
          {VISTE.map(([v, nome]) => (
            <button
              key={v}
              role="tab"
              type="button"
              aria-selected={vista === v}
              onClick={() => setVista(v)}
              className={cn("min-h-11 min-w-0 flex-1 rounded-md px-0 text-xs sm:px-2 sm:text-sm font-medium transition-colors duration-150 arioso:rounded-full panel:rounded-full", vista === v ? "bg-card text-foreground shadow-sm ring-1 ring-border" : "text-muted-foreground")}
            >
              {nome}
            </button>
          ))}
        </div>
        <div className={cn("flex shrink-0", conCronologia && "lg:hidden")}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 arioso:rounded-full" aria-label="Cronologia conversazioni"><History className="h-5 w-5" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-80 w-72 overflow-y-auto">
            <DropdownMenuLabel className="text-xs text-muted-foreground">Conversazioni</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {voci}
            {conversazioni.map((c) => (
              <DropdownMenuItem key={c.id} onSelect={() => apriConv(c.id)} className={cn("flex min-h-11 flex-col items-start gap-0", c.id === conv && "bg-muted")}>
                <span className="w-full truncate text-sm">{c.titolo}</span>
                <span className="text-xs text-muted-foreground">{oraBreve(c.updated_at)}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 arioso:rounded-full" aria-label="Nuova conversazione" onClick={nuova}><Plus className="h-5 w-5" /></Button>
        </div>
      </div>

      {vista !== "chat" ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {vista === "attivita" ? <AttivitaAssistente onApri={onApri} onChiedi={chiedi} /> : <CentroAttivita onApri={onApri} onConversazione={apriConv} />}
        </div>
      ) : (
        <>
          <div ref={elenco} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            <div className="mx-auto w-full max-w-3xl space-y-4">
            {vuota && (
              <div className="flex flex-col items-center gap-3 py-1 text-center sm:py-8">
                <Sparkles className="hidden h-8 w-8 text-muted-foreground sm:block" />
                <p className="text-base font-semibold">{aperta && nomeAperta ? nomeAperta : "Cosa ti serve?"}</p>
                <p className="max-w-xs text-xs text-muted-foreground">{impostazioni.modalita === "consultazione" ? "Modalità consultazione: rispondo e basta, nessuna azione." : "Uso solo dati del CRM e mail di lavoro. Email, ordini e abbinamenti partono solo con la tua conferma."}</p>
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  {suggerimenti.map((s) => (
                    <button key={s} type="button" onClick={() => (s.endsWith(" ") ? (setTesto(s), campo.current?.focus()) : void manda(s))} className="min-h-11 rounded-full border border-border px-4 text-xs text-foreground transition-colors duration-150 hover:bg-muted">
                      {s.trim()}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {conv && isLoading && (
              <div className="space-y-3">
                <Skeleton className="ml-auto h-10 w-2/3" />
                <Skeleton className="h-24 w-5/6" />
              </div>
            )}
            {messaggi.filter((m) => m.id !== inAttesa?.id).map((m) => (
              <Messaggio key={m.id} m={m} onAggiornata={() => refetch()} onApri={onApri} onChiedi={lavora ? undefined : chiedi} />
            ))}
            {inAttesa && (
              <div className="space-y-3">
                <MessaggioUtente m={inAttesa} />
                {inAttesa.errore ? (
                  <div className="flex items-start gap-2 rounded-lg border border-border p-3 text-sm" role="alert">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <p>{inAttesa.errore}</p>
                      <div className="flex gap-2">
                        <Button size="sm" className="min-h-11 arioso:rounded-full" onClick={() => manda(inAttesa.testo, inAttesa)}><RotateCcw className="mr-2 h-4 w-4" />Riprova</Button>
                        <Button size="sm" variant="ghost" className="min-h-11 arioso:rounded-full" onClick={() => { setTesto(inAttesa.testo); scarta(); }}>Modifica</Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    {corso.testo ? <PassiDot passi={corso.passi} /> : <PassiDot passi={corso.passi} vivo />}
                    {corso.testo
                      ? <div className="text-sm leading-relaxed"><TestoAssistente testo={corso.testo} /></div>
                      : !corso.passi.some((p) => p.stato === "in_esecuzione") && <div className="flex items-center gap-2 text-xs text-muted-foreground" role="status"><Loader2 className="h-4 w-4 motion-safe:animate-spin" />{corso.passi.length ? "Preparo la risposta" : "In attesa della risposta"}</div>}
                  </>
                )}
              </div>
            )}
            </div>
          </div>

          <form
            className="border-t border-border px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              void manda();
            }}
          >
            <div className="mx-auto w-full max-w-3xl space-y-2">
            {(aperta || allegati.length > 0 || leggo) && (
              <div className="flex flex-wrap gap-2">
                {aperta && (
                  <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-muted pl-3 text-xs">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">{nomeAperta ?? (aperta.tipo === "mail" ? "Mail aperta" : `Pagina ${aperta.tipo}`)}</span>
                    <button type="button" onClick={() => setSenzaContesto(percorso)} aria-label="Non usare la pagina aperta" className="flex h-11 w-9 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
                  </span>
                )}
                {allegati.map((a, i) => (
                  <span key={`${a.nome}-${i}`} className="inline-flex max-w-full items-center gap-1 rounded-full bg-muted pl-3 text-xs">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">{a.nome}</span>
                    <button type="button" onClick={() => setAllegati((l) => l.filter((_, k) => k !== i))} aria-label={`Togli ${a.nome}`} className="flex h-11 w-9 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
                  </span>
                ))}
                {leggo && <span className="inline-flex min-h-11 items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-4 w-4 motion-safe:animate-spin" />Leggo il file</span>}
              </div>
            )}
            <div className="flex items-end gap-2">
              <input ref={file} type="file" multiple hidden accept="image/*,.pdf,.xlsx,.xls,.csv,.docx,.txt" aria-label="Scegli allegati" onChange={(e) => void aggiungiFile(e.target.files)} />
              <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0 rounded-full" disabled={leggo || allegati.length >= MAX_ALLEGATI} onClick={() => file.current?.click()} aria-label="Allega file o foto"><Paperclip className="h-5 w-5" /></Button>
              <Textarea
                ref={campo}
                value={testo}
                onChange={(e) => setTesto(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void manda();
                  }
                }}
                rows={1}
                maxLength={4000}
                placeholder={ascolto ? "Ti ascolto…" : "Chiedi…"}
                aria-label="Messaggio per l'assistente"
                className="max-h-40 min-h-11 min-w-0 flex-1 resize-none text-base sm:text-sm arioso:rounded-3xl"
              />
              <Button type="button" variant={ascolto ? "default" : "ghost"} size="icon" className="h-11 w-11 shrink-0 rounded-full" onClick={detta} aria-label={ascolto ? "Ferma dettatura" : "Detta"} aria-pressed={ascolto}>
                {ascolto ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              </Button>
              {lavora ? (
                <Button type="button" size="icon" className="h-11 w-11 shrink-0 rounded-full" onClick={() => void ferma()} aria-label="Ferma"><Square className="h-4 w-4 fill-current" /></Button>
              ) : (
                <Button type="submit" size="icon" className="h-11 w-11 shrink-0 rounded-full" disabled={leggo || (!testo.trim() && !allegati.length)} aria-label="Invia messaggio"><ArrowUp className="h-5 w-5" /></Button>
              )}
            </div>
            </div>
          </form>
        </>
      )}
      </div>
    </div>
  );
}

function MessaggioUtente({ m }: { m: MessaggioAssistente }) {
  const allegati = m.extra?.allegati ?? [];
  return (
    <div className="ml-auto w-fit max-w-[85%] space-y-1">
      <div className="whitespace-pre-wrap break-words rounded-xl bg-primary px-3 py-2 text-sm text-primary-foreground arioso:rounded-2xl">{m.testo}</div>
      {(allegati.length > 0 || m.extra?.contesto) && (
        <p className="flex flex-wrap justify-end gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {m.extra?.contesto && <span className="inline-flex min-w-0 items-center gap-1"><MapPin className="h-3 w-3 shrink-0" /><span className="truncate">{m.extra.contesto.nome}</span></span>}
          {allegati.map((a) => <span key={a.nome} className="inline-flex min-w-0 items-center gap-1"><Paperclip className="h-3 w-3 shrink-0" /><span className="truncate">{a.nome}</span></span>)}
        </p>
      )}
    </div>
  );
}

function Messaggio({ m, onAggiornata, onApri, onChiedi }: { m: MessaggioAssistente; onAggiornata: () => void; onApri?: () => void; onChiedi?: (t: string) => void }) {
  if (m.ruolo === "utente") return <MessaggioUtente m={m} />;
  const note = m.proposte.filter((p) => p.tipo === "conferma_invio" && p.errore);
  const copia = async () => {
    try {
      await navigator.clipboard.writeText(m.testo.replace(/\*\*(.+?)\*\*/g, "$1"));
      toast.success("Copiato");
    } catch {
      toast.error("Copia non disponibile");
    }
  };
  return (
    <div className="max-w-full space-y-3">
      <div className="text-sm leading-relaxed"><TestoAssistente testo={m.testo} /></div>
      <VisteDot viste={m.extra?.viste ?? []} onApri={onApri} onScegliOrdine={onChiedi} />
      {m.extra?.esterno && m.proposte.some((p) => p.stato === "proposta" && p.tipo !== "conferma_invio") && (
        <p className="flex items-start gap-2 text-xs text-warning"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />Ho letto testi scritti da altri: controlla bene prima di confermare.</p>
      )}
      {m.proposte.map((p) => (
        <PropostaCard key={p.id} messaggio={m} proposta={p} onAggiornata={onAggiornata} onApri={onApri} />
      ))}
      {note.map((p) => (
        <p key={p.id} className="text-xs text-warning">{p.errore}</p>
      ))}
      <PassiDot passi={m.extra?.passi ?? []} verifica={m.extra?.verifica} />
      <div className="flex flex-wrap items-center gap-2">
        {m.fonti.map((f, i) =>
          f.link && f.link.startsWith("/") ? (
            <Link key={`${f.etichetta}-${i}`} to={f.link} onClick={onApri} className="inline-flex min-h-11 max-w-full items-center rounded-full border border-border px-3 text-xs text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground">
              <span className="truncate">{f.etichetta}</span>
            </Link>
          ) : (
            <span key={`${f.etichetta}-${i}`} className="inline-flex min-h-8 max-w-full items-center rounded-full border border-border px-3 text-xs text-muted-foreground"><span className="truncate">{f.etichetta}</span></span>
          ),
        )}
        <Button type="button" variant="ghost" size="icon" className="h-11 w-11 text-muted-foreground arioso:rounded-full" aria-label="Copia la risposta" onClick={copia}><Copy className="h-4 w-4" /></Button>
      </div>
    </div>
  );
}
