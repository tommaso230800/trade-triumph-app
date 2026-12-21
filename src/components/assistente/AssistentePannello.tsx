import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, ArrowUp, History, Loader2, Mic, MicOff, Plus, RotateCcw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useChatAssistente, useConversazioniAssistente, useMessaggiAssistente } from "@/hooks/useAssistente";
import { aggiornaProposta, bozzaApprovabile, caricaMessaggi, eApprovazioneInvio, eseguiProposta, type MessaggioAssistente } from "@/lib/assistente";
import { PropostaCard } from "./PropostaCard";
import { AttivitaAssistente } from "./AttivitaAssistente";

const SUGGERIMENTI = [
  "Cosa devo fare oggi?",
  "Ci sono mail a cui devo rispondere?",
  "Quali conferme d'ordine non sono ancora abbinate?",
  "Quali clienti sono in ritardo sul riordino?",
  "Ricordami domani alle 9 di ",
];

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
  vistaIniziale?: "chat" | "attivita";
  /** Chiamata quando un collegamento porta a un'altra pagina (chiude il pannello). */
  onApri?: () => void;
  className?: string;
  /** Domanda da inviare subito all'apertura (arriva da un'altra pagina). */
  domanda?: { testo: string; n: number } | null;
  onDomandaUsata?: () => void;
}

/** Assistente AMG: chat con cronologia, voce, fonti, azioni da confermare e attività da completare. */
export function AssistentePannello({ vistaIniziale = "chat", onApri, className, domanda, onDomandaUsata }: Props) {
  const [vista, setVista] = useState<"chat" | "attivita">(vistaIniziale);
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
  const { invia, inAttesa, scarta } = useChatAssistente(conv, scegliConv);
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
    elenco.current?.scrollTo({ top: elenco.current.scrollHeight });
  }, [messaggi.length, inAttesa, vista]);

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

  const manda = async (t = testo, riprova?: MessaggioAssistente) => {
    const pulito = t.trim();
    if (!pulito) return;
    riconoscimento.current?.stop();
    setVista("chat");
    if (!riprova) setTesto("");
    const risposta = await invia(pulito, riprova);
    if (risposta) await gestisciApprovazione(pulito, risposta);
    else if (!riprova) setTesto((x) => x || "");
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

  return (
    <div className={cn("flex h-full min-h-0 flex-col", className)}>
      <div className="flex items-center gap-2 border-b border-border px-4 py-2">
        <div role="tablist" aria-label="Sezioni assistente" className="flex min-w-0 flex-1 gap-1 rounded-lg bg-muted p-1 arioso:rounded-full panel:rounded-full">
          {(["chat", "attivita"] as const).map((v) => (
            <button
              key={v}
              role="tab"
              type="button"
              aria-selected={vista === v}
              onClick={() => setVista(v)}
              className={cn("min-h-9 flex-1 rounded-md px-3 text-sm font-medium transition-colors duration-150 arioso:rounded-full panel:rounded-full", vista === v ? "bg-card text-foreground shadow-sm ring-1 ring-border" : "text-muted-foreground")}
            >
              {v === "chat" ? "Chat" : "Da fare"}
            </button>
          ))}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 arioso:rounded-full" aria-label="Cronologia conversazioni"><History className="h-5 w-5" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-80 w-72 overflow-y-auto">
            <DropdownMenuLabel className="text-xs text-muted-foreground">Conversazioni</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {conversazioni.length === 0 && <p className="px-2 py-3 text-xs text-muted-foreground">Nessuna conversazione salvata</p>}
            {conversazioni.map((c) => (
              <DropdownMenuItem key={c.id} onSelect={() => { scegliConv(c.id); scarta(); setVista("chat"); }} className={cn("flex min-h-11 flex-col items-start gap-0", c.id === conv && "bg-accent")}>
                <span className="w-full truncate text-sm">{c.titolo}</span>
                <span className="text-xs text-muted-foreground">{oraBreve(c.updated_at)}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 arioso:rounded-full" aria-label="Nuova conversazione" onClick={nuova}><Plus className="h-5 w-5" /></Button>
      </div>

      {vista === "attivita" ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <AttivitaAssistente onApri={onApri} onChiedi={chiedi} />
        </div>
      ) : (
        <>
          <div ref={elenco} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4" aria-live="polite">
            {vuota && (
              <div className="flex flex-col items-center gap-3 py-8 text-center">
                <Sparkles className="h-8 w-8 text-muted-foreground" />
                <p className="text-sm font-medium">Chiedimi di clienti, ordini, mail, scadenze</p>
                <p className="max-w-xs text-xs text-muted-foreground">Rispondo solo con i dati del CRM e delle mail di lavoro. Email, promemoria e abbinamenti partono solo dopo la tua conferma.</p>
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  {SUGGERIMENTI.map((s) => (
                    <button key={s} type="button" onClick={() => (s.endsWith(" ") ? (setTesto(s), campo.current?.focus()) : void manda(s))} className="min-h-11 rounded-full border border-border px-3 text-xs text-foreground transition-colors duration-150 hover:bg-accent">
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
            {messaggi.map((m) => (
              <Messaggio key={m.id} m={m} onAggiornata={() => refetch()} onApri={onApri} />
            ))}
            {inAttesa && (
              <div className="space-y-2">
                <div className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-xl bg-primary px-3 py-2 text-sm text-primary-foreground arioso:rounded-2xl">{inAttesa.testo}</div>
                {inAttesa.errore ? (
                  <div className="flex items-start gap-2 rounded-lg border border-border p-3 text-sm">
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
                  <div className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Consulto i dati…</div>
                )}
              </div>
            )}
          </div>

          <form
            className="flex items-end gap-2 border-t border-border px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              void manda();
            }}
          >
            <Button type="button" variant={ascolto ? "default" : "outline"} size="icon" className="h-11 w-11 shrink-0 rounded-full" onClick={detta} aria-label={ascolto ? "Ferma dettatura" : "Detta"} aria-pressed={ascolto}>
              {ascolto ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </Button>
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
              placeholder={ascolto ? "Ti ascolto…" : "Scrivi o detta…"}
              aria-label="Messaggio per l'assistente"
              className="max-h-40 min-h-11 flex-1 resize-none text-base sm:text-sm arioso:rounded-3xl"
            />
            <Button type="submit" size="icon" className="h-11 w-11 shrink-0 rounded-full" disabled={!testo.trim() || (!!inAttesa && !inAttesa.errore)} aria-label="Invia messaggio">
              <ArrowUp className="h-5 w-5" />
            </Button>
          </form>
        </>
      )}
    </div>
  );
}

function Messaggio({ m, onAggiornata, onApri }: { m: MessaggioAssistente; onAggiornata: () => void; onApri?: () => void }) {
  if (m.ruolo === "utente") {
    return <div className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-xl bg-primary px-3 py-2 text-sm text-primary-foreground arioso:rounded-2xl">{m.testo}</div>;
  }
  const note = m.proposte.filter((p) => p.tipo === "conferma_invio" && p.errore);
  return (
    <div className="max-w-full space-y-2">
      <div className="whitespace-pre-wrap break-words text-sm leading-relaxed">{m.testo.replace(/\*\*(.+?)\*\*/g, "$1")}</div>
      {m.proposte.map((p) => (
        <PropostaCard key={p.id} messaggio={m} proposta={p} onAggiornata={onAggiornata} onApri={onApri} />
      ))}
      {note.map((p) => (
        <p key={p.id} className="text-xs text-warning">{p.errore}</p>
      ))}
      {m.fonti.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {m.fonti.map((f, i) =>
            f.link && f.link.startsWith("/") ? (
              <Link key={`${f.etichetta}-${i}`} to={f.link} onClick={onApri} className="inline-flex min-h-8 items-center rounded-full border border-border px-2 text-xs text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground">
                {f.etichetta}
              </Link>
            ) : (
              <span key={`${f.etichetta}-${i}`} className="inline-flex min-h-8 items-center rounded-full border border-border px-2 text-xs text-muted-foreground">{f.etichetta}</span>
            ),
          )}
        </div>
      )}
    </div>
  );
}
