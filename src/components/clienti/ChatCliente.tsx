import { useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { it } from "date-fns/locale";
import { toast } from "sonner";
import {
  AlertCircle,
  ArrowUp,
  BellRing,
  CalendarClock,
  ClipboardCheck,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  ShoppingCart,
  StickyNote,
  Target,
  UserPen,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useChatAzioni, useChatMessaggi, type MessaggioChat } from "@/hooks/useChatCliente";
import { usePromemoria } from "@/hooks/usePromemoria";
import { useEventiCliente } from "@/hooks/useEventi";
import { useClientNotes } from "@/hooks/useClientNotes";
import { useClientVisitsByClient } from "@/hooks/useClientVisits";
import { useDossierChat } from "@/hooks/useDossierChat";
import { dossierCliente } from "@/lib/chatDossier";
import { NuovoOrdineDialog, type OrdinePrefill } from "@/components/ordini/NuovoOrdineDialog";
import { ProformaDialog, type ProformaData } from "@/components/ordini/ProformaDialog";
import {
  descriviAzione,
  ETICHETTA_TIPO,
  oggiLocale,
  schedaCliente,
  type AzioneChat,
  type CampoCliente,
  type DatiScheda,
  type TipoAzione,
} from "@/lib/chatCliente";
import { erroreTabellaChat } from "@/lib/chatDossier";
import { TestoAssistente } from "@/components/clienti/TestoAssistente";
import { Bump, PulseDots, SpuntaAnimata } from "@/components/ui/moments";

export type DatiCommerciali = Omit<DatiScheda, "promemoriaAperti" | "appuntamenti" | "note" | "visite">;

const ICONA: Record<TipoAzione, typeof BellRing> = {
  promemoria: BellRing,
  appuntamento: CalendarClock,
  nota: StickyNote,
  visita: ClipboardCheck,
  aggiorna_cliente: UserPen,
  ordine: ShoppingCart,
  concorrenza: Target,
};

/** Suggerimenti rapidi: precompilano il testo, "Com'è messo?" invia subito. */
const SUGGERIMENTI: { label: string; testo: string; invia?: boolean }[] = [
  { label: "Com'è messo?", testo: "Com'è messo questo cliente?", invia: true },
  { label: "Rispetto all'anno scorso", testo: "Quanto sta fatturando rispetto all'anno scorso, azienda per azienda?", invia: true },
  { label: "Cosa proporgli?", testo: "Cosa posso proporgli per far crescere il fatturato? Prodotti concreti con prezzi netti, promo attive e chi li compra già.", invia: true },
  { label: "Ordine", testo: "Ordine: " },
  { label: "Promemoria", testo: "Ricordami di " },
  { label: "Appuntamento", testo: "Appuntamento " },
  { label: "Visita fatta", testo: "Visitato oggi: " },
  { label: "Nota", testo: "Nota: " },
  { label: "Cosa compra?", testo: "Quali prodotti compra di più e quando li ha presi l'ultima volta?", invia: true },
];

type Riconoscimento = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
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

const oraMessaggio = (iso: string) => {
  const d = new Date(iso);
  const oggi = oggiLocale();
  return oggiLocale(d) === oggi ? format(d, "HH:mm") : format(d, "d MMM, HH:mm", { locale: it });
};

interface Props {
  cliente: { id: string; nome: string } & Partial<Record<CampoCliente, string | null>>;
  /** Scheda breve calcolata dalla pagina cliente: si usa solo se il dossier completo non si carica. */
  datiCommerciali?: DatiCommerciali;
  /** Dove si vede ciò che è stato salvato (cambio scheda o pagina). */
  onApri: (tipo: TipoAzione) => void;
  /** "pagina": la chat scorre con la pagina (scheda cliente). "pannello": riempie il riquadro (Conversazioni). */
  modo?: "pagina" | "pannello";
}

export function ChatCliente({ cliente, datiCommerciali, onApri, modo = "pagina" }: Props) {
  const navigate = useNavigate();
  const { data: messaggi, isLoading, isError, error: erroreChat, refetch } = useChatMessaggi(cliente.id);
  const { scrivi, rispondi, annulla, conferma, ordineSalvato } = useChatAzioni(cliente);
  const { data: datiDossier, refetch: ricaricaDossier } = useDossierChat(cliente.id);
  const [ordineAperto, setOrdineAperto] = useState<{ messaggio: MessaggioChat; indice: number; prefill: OrdinePrefill } | null>(null);
  const [proforma, setProforma] = useState<ProformaData | null>(null);
  const elenco = useRef<HTMLDivElement>(null);
  const { data: promemoria = [] } = usePromemoria();
  const { data: eventi = [] } = useEventiCliente(cliente.id);
  const { data: note = [] } = useClientNotes(cliente.id);
  const { data: visite = [] } = useClientVisitsByClient(cliente.id);

  const [testo, setTesto] = useState("");
  const [inAttesa, setInAttesa] = useState(false);
  const [errore, setErrore] = useState<{ messaggio: string; testo: string } | null>(null);
  const [occupato, setOccupato] = useState<string | null>(null);
  // Messaggi già presenti all'apertura della chat: restano fermi. Si animano
  // solo quelli che arrivano dopo (il tuo invio e la risposta).
  const iniziali = useRef<{ cliente: string; id: Set<string> } | null>(null);
  if (messaggi && iniziali.current?.cliente !== cliente.id) {
    iniziali.current = { cliente: cliente.id, id: new Set(messaggi.map((m) => m.id)) };
  }
  const nuovo = (id: string) => !!iniziali.current && !iniziali.current.id.has(id);
  const [ascolto, setAscolto] = useState(false);
  const campo = useRef<HTMLTextAreaElement>(null);
  const riconoscimento = useRef<Riconoscimento | null>(null);
  const Vocale = useMemo(riconoscimentoVocale, []);

  const agenda = useMemo(
    () => ({
      promemoria: promemoria
        .filter((p) => p.cliente_id === cliente.id)
        .map((p) => ({ titolo: p.titolo, data: oggiLocale(new Date(p.data_promemoria)), fatto: p.stato === "fatto" })),
      appuntamenti: eventi.map((e) => ({ titolo: e.titolo, data: e.data, ora: e.orario_inizio?.slice(0, 5) ?? null })),
      note: note.map((n) => ({ testo: n.note, categoria: n.category })),
      visite: visite.map((v) => ({ data: v.data_visita, esito: v.esito, note: v.note_visita })),
    }),
    [promemoria, eventi, note, visite, cliente.id],
  );

  /** Dossier completo; se non si carica, la scheda breve della pagina cliente. */
  const preparaDossier = async () => {
    const dati = datiDossier ?? (await ricaricaDossier()).data;
    if (dati) {
      return {
        testo: dossierCliente({ ...dati, oggi: oggiLocale(), ...agenda }),
        ordini: {
          aziende: dati.aziende,
          acquistati: new Set(dati.ordini.flatMap((o) => (o.ordini_righe ?? []).map((r) => r.prodotto_id).filter((x): x is string => !!x))),
        },
      };
    }
    if (datiCommerciali) {
      return {
        testo: schedaCliente({
          ...datiCommerciali,
          promemoriaAperti: agenda.promemoria.filter((p) => !p.fatto),
          appuntamenti: agenda.appuntamenti,
          note: agenda.note,
          visite: agenda.visite,
        }),
        ordini: undefined,
      };
    }
    return { testo: `Nome: ${cliente.nome}\n(dati commerciali non disponibili: N/D)`, ordini: undefined };
  };

  // Ultimo messaggio in vista quando ne arriva uno nuovo.
  const quanti = (messaggi?.length ?? 0) + (inAttesa ? 1 : 0) + (errore ? 1 : 0);
  useEffect(() => {
    if (!quanti) return;
    const ridotto = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (modo === "pannello") {
      const el = elenco.current;
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: ridotto ? "auto" : "smooth" });
      return;
    }
    // La chat è l'ultima cosa della pagina: in fondo il campo di testo sta al suo posto, sotto l'ultimo messaggio.
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: ridotto ? "auto" : "smooth" });
  }, [quanti, modo]);

  useEffect(() => () => riconoscimento.current?.stop(), []);

  const ridimensiona = () => {
    const el = campo.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };
  useEffect(ridimensiona, [testo]);

  const chiediRisposta = async (messaggio: string, storico: MessaggioChat[]) => {
    setInAttesa(true);
    setErrore(null);
    try {
      const dossier = await preparaDossier();
      const azioni = await rispondi(messaggio, storico, dossier.testo, dossier.ordini);
      // Conferma visiva: le schede in chat ("Salvato", "Da confermare"). Il toast solo per gli errori,
      // così non copre il campo di testo.
      if (azioni.some((a) => a.stato === "errore")) toast.error("Una parte non è stata salvata: controlla le schede in chat");
    } catch (e) {
      setErrore({ messaggio: e instanceof Error ? e.message : "L'assistente non ha risposto. Riprova.", testo: messaggio });
    } finally {
      setInAttesa(false);
    }
  };

  const invia = async (valore = testo) => {
    const t = valore.trim();
    if (!t || inAttesa) return;
    riconoscimento.current?.stop();
    const storico = messaggi ?? [];
    setInAttesa(true);
    try {
      await scrivi(t);
    } catch (e) {
      setInAttesa(false);
      toast.error(e instanceof Error ? e.message : "Messaggio non salvato");
      return;
    }
    setTesto("");
    await chiediRisposta(t, storico);
  };

  const suggerisci = (s: (typeof SUGGERIMENTI)[number]) => {
    if (s.invia) {
      void invia(s.testo);
      return;
    }
    setTesto((t) => (t.trim() ? `${t.trim()} ${s.testo}` : s.testo));
    requestAnimationFrame(() => {
      const el = campo.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  };

  const detta = () => {
    if (!Vocale) return;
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
      if (e?.error === "not-allowed") toast.error("Consenti l'uso del microfono nelle impostazioni del browser");
    };
    riconoscimento.current = r;
    setAscolto(true);
    r.start();
  };

  const apriOrdine = (m: MessaggioChat, i: number) => {
    const a = m.azioni[i];
    if (!a?.dati || a.dati.tipo !== "ordine") return;
    if (a.stato === "confermato" && a.record_id) {
      navigate(`/ordini?ordine=${a.record_id}`);
      return;
    }
    setOrdineAperto({
      messaggio: m,
      indice: i,
      prefill: {
        cliente_id: cliente.id,
        azienda_id: a.dati.azienda_id,
        origine: "chat",
        note: a.dati.note ?? undefined,
        righe: a.dati.righe.map((r) => ({ prodotto_id: r.prodotto_id, quantita_cartoni: r.cartoni, quantita_pezzi: r.pezzi_sfusi })),
      },
    });
  };

  const esegui = async (m: MessaggioChat, i: number, azione: "annulla" | "conferma") => {
    const chiave = `${m.id}:${i}`;
    setOccupato(chiave);
    try {
      if (azione === "annulla") {
        await annulla(m, i);
      } else if (m.azioni[i]?.tipo === "ordine") {
        apriOrdine(m, i);
      } else {
        await conferma(m, i);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Operazione non riuscita. Riprova.");
    } finally {
      setOccupato(null);
    }
  };

  return (
    <section aria-label={`Chat su ${cliente.nome}`} className={cn("flex flex-col gap-4", modo === "pannello" && "h-full min-h-0 gap-0")}>
      <div ref={elenco} className={cn(modo === "pannello" && "min-h-0 flex-1 overflow-y-auto overscroll-contain p-4")}>
      {isLoading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Caricamento chat">
          <Skeleton className="ml-auto h-12 w-3/5 rounded-xl" />
          <Skeleton className="h-16 w-4/5 rounded-xl" />
          <Skeleton className="ml-auto h-10 w-2/5 rounded-xl" />
        </div>
      ) : isError ? (
        <div className="space-y-3 rounded-xl border bg-card p-6 text-center shadow-card" role="alert">
          {erroreTabellaChat(erroreChat) ? (
            <>
              <p className="text-sm font-semibold">La chat non è ancora attiva sul database</p>
              <p className="text-sm text-muted-foreground">
                Manca l'aggiornamento 0053 (tabella dei messaggi): va applicato in Lovable, poi la chat funziona subito.
              </p>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold">Non riesco a caricare la chat</p>
              <p className="text-sm text-muted-foreground">Controlla la connessione e riprova.</p>
            </>
          )}
          <Button variant="outline" onClick={() => refetch()}>Riprova</Button>
        </div>
      ) : !messaggi?.length && !inAttesa && !errore ? (
        <div className="space-y-2 rounded-xl border bg-card p-6 text-center shadow-card">
          <MessageSquare className="mx-auto h-6 w-6 text-muted-foreground" />
          <p className="text-sm font-semibold">Scrivi cosa è successo con {cliente.nome}</p>
          <p className="text-sm text-muted-foreground">
            Salvo io promemoria, appuntamenti, note, visite e prodotti della concorrenza, e preparo gli ordini da confermare.
            Chiedimi i suoi numeri o una proposta: cerco nel listino delle mandanti, nelle promo attive e in cosa comprano gli altri clienti.
          </p>
        </div>
      ) : (
        <ol className="space-y-4">
          {messaggi?.map((m) => (
            <li
              key={m.id}
              className={cn("flex flex-col gap-2", m.ruolo === "utente" ? "items-end" : "items-start", nuovo(m.id) && "animate-fade-in")}
            >
              <div
                className={cn(
                  "max-w-[85%] break-words rounded-xl px-3 py-2 text-sm",
                  m.ruolo === "utente" ? "whitespace-pre-wrap bg-primary text-primary-foreground" : "border bg-card shadow-card",
                )}
              >
                {m.ruolo === "utente" ? m.testo : <TestoAssistente testo={m.testo} />}
              </div>
              {m.azioni.length > 0 && (
                <ul className="w-full max-w-md space-y-2">
                  {m.azioni.map((a, i) => (
                    <SchedaAzione
                      key={i}
                      azione={a}
                      nuova={nuovo(m.id)}
                      occupato={occupato === `${m.id}:${i}`}
                      onApri={() => (a.tipo === "ordine" ? apriOrdine(m, i) : onApri(a.tipo))}
                      onAnnulla={() => esegui(m, i, "annulla")}
                      onConferma={() => esegui(m, i, "conferma")}
                    />
                  ))}
                </ul>
              )}
              <span className="px-1 text-xs tabular-nums text-muted-foreground">{oraMessaggio(m.created_at)}</span>
            </li>
          ))}
          {!inAttesa && !errore && messaggi && messaggi.at(-1)?.ruolo === "utente" && (
            <li className="flex items-center gap-2 text-sm text-muted-foreground">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1">L'ultimo messaggio è rimasto senza risposta.</span>
              <Button
                variant="outline"
                className="h-11 shrink-0"
                onClick={() => chiediRisposta(messaggi.at(-1)!.testo, messaggi.slice(0, -1))}
              >
                Riprova
              </Button>
            </li>
          )}
          {inAttesa && (
            <li className="flex animate-fade-in items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
              <PulseDots label="L'assistente sta rispondendo" className="w-4 justify-center" />
              Controllo dati, listini e promo…
            </li>
          )}
          {errore && (
            <li className="flex max-w-md flex-col gap-2 rounded-xl border border-destructive/40 bg-card p-3 text-sm shadow-card" role="alert">
              <span className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                {errore.messaggio}
              </span>
              <Button variant="outline" className="h-11 self-start" onClick={() => chiediRisposta(errore.testo, messaggi ?? [])}>
                Riprova
              </Button>
            </li>
          )}
        </ol>
      )}
      </div>

      <div
        className={cn(
          "space-y-2 bg-card p-2",
          modo === "pannello"
            ? "border-t pb-[max(0.5rem,env(safe-area-inset-bottom))]"
            : "sopra-barra-inferiore sticky z-30 -mx-1 rounded-xl border shadow-card",
        )}
      >
        <div className="flex gap-2 overflow-x-auto scrollbar-none">
          {SUGGERIMENTI.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => suggerisci(s)}
              disabled={inAttesa}
              className="chip min-h-11 shrink-0 whitespace-nowrap rounded-lg border px-3 text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50 panel:rounded-full"
            >
              {s.label}
            </button>
          ))}
        </div>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void invia();
          }}
        >
          <label htmlFor={`chat-${cliente.id}`} className="sr-only">Messaggio</label>
          <textarea
            id={`chat-${cliente.id}`}
            ref={campo}
            rows={1}
            value={testo}
            onChange={(e) => setTesto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia?.("(pointer: fine)").matches) {
                e.preventDefault();
                void invia();
              }
            }}
            placeholder={ascolto ? "Ti ascolto…" : "Scrivi o detta…"}
            maxLength={4000}
            className="min-h-11 flex-1 resize-none rounded-lg border border-input bg-background px-3 py-2.5 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
          />
          {Vocale && (
            <Button
              type="button"
              variant={ascolto ? "default" : "outline"}
              size="icon"
              className="h-11 w-11 shrink-0"
              aria-label={ascolto ? "Ferma la dettatura" : "Detta il messaggio"}
              aria-pressed={ascolto}
              onClick={detta}
            >
              {ascolto ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </Button>
          )}
          <Button type="submit" size="icon" className="h-11 w-11 shrink-0" aria-label="Invia" disabled={!testo.trim() || inAttesa}>
            {inAttesa ? <Loader2 className="h-4 w-4 motion-safe:animate-spin" /> : <ArrowUp className="h-4 w-4" />}
          </Button>
        </form>
      </div>

      {ordineAperto && (
        <NuovoOrdineDialog
          open
          onOpenChange={(v) => {
            if (!v) setOrdineAperto(null);
          }}
          prefill={ordineAperto.prefill}
          onOrderCreated={(dati) => {
            const { messaggio, indice } = ordineAperto;
            setOrdineAperto(null);
            setProforma(dati);
            void ordineSalvato(messaggio, indice, dati.ordine_id).catch(() =>
              toast.error("Ordine salvato, ma la chat non si è aggiornata: lo trovi in Ordini"),
            );
          }}
        />
      )}
      <ProformaDialog open={!!proforma} onOpenChange={(v) => !v && setProforma(null)} data={proforma} />
    </section>
  );
}

function SchedaAzione({
  azione,
  nuova = false,
  occupato,
  onApri,
  onAnnulla,
  onConferma,
}: {
  azione: AzioneChat;
  /** Scheda di un messaggio appena arrivato: la spunta di "Salvato" si disegna. */
  nuova?: boolean;
  occupato: boolean;
  onApri: () => void;
  onAnnulla: () => void;
  onConferma: () => void;
}) {
  const Icona = ICONA[azione.tipo];
  // Dopo la prima comparsa, un cambio di stato (Conferma) fa disegnare la spunta.
  const montata = useRef(false);
  useEffect(() => {
    montata.current = true;
  }, []);
  const { titolo, dettaglio } = descriviAzione(azione, oggiLocale());
  const spenta = azione.stato === "annullato" || azione.stato === "scartato";
  const attiva = azione.stato === "salvato" || azione.stato === "confermato";
  const stato =
    azione.stato === "annullato"
      ? "Annullato"
      : azione.stato === "scartato"
        ? `Non salvato · ${azione.motivo ?? ""}`
        : azione.stato === "errore"
          ? azione.motivo ?? "Non salvato"
          : azione.stato === "da_confermare"
            ? "Da confermare"
            : azione.stato === "confermato"
              ? azione.tipo === "ordine"
                ? "Ordine salvato"
                : "Aggiornato"
              : "Salvato";

  const contenuto = (
    <>
      <Icona className={cn("mt-0.5 h-4 w-4 shrink-0", spenta ? "text-muted-foreground" : "text-primary")} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-muted-foreground">
          {ETICHETTA_TIPO[azione.tipo]} ·{" "}
          <Bump
            value={azione.stato}
            className={cn(
              azione.stato === "errore" && "text-destructive",
              azione.stato === "da_confermare" && "text-warning",
              attiva && "text-success",
            )}
          >
            {attiva && <SpuntaAnimata animata={nuova || montata.current} className="mr-1 inline-block h-3 w-3 align-middle" />}
            {stato}
          </Bump>
        </span>
        {azione.dati && (
          <>
            <span className={cn("block break-words text-sm font-medium", spenta && "text-muted-foreground line-through")}>{titolo}</span>
            {dettaglio && <span className="block text-xs tabular-nums text-muted-foreground">{dettaglio}</span>}
          </>
        )}
      </span>
    </>
  );

  return (
    <li className={cn("rounded-xl border bg-card shadow-card", spenta && "shadow-none")}>
      <div className="flex items-stretch">
        {attiva ? (
          <button
            type="button"
            onClick={onApri}
            aria-label={`Apri: ${titolo}`}
            className="flex min-h-11 min-w-0 flex-1 items-start gap-3 rounded-l-xl p-3 text-left transition-colors hover:bg-muted/40"
          >
            {contenuto}
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 items-start gap-3 p-3">{contenuto}</div>
        )}
        {attiva && azione.tipo !== "ordine" && (
          <Button
            variant="ghost"
            className="h-auto min-h-11 shrink-0 rounded-l-none rounded-r-xl px-3 text-muted-foreground"
            disabled={occupato}
            onClick={onAnnulla}
          >
            {occupato ? <Loader2 className="h-4 w-4 motion-safe:animate-spin" /> : "Annulla"}
          </Button>
        )}
      </div>
      {azione.stato === "da_confermare" && (
        <div className="flex gap-2 px-3 pb-3 pl-10">
          <Button className="h-11 px-4" disabled={occupato} onClick={onConferma}>
            {azione.tipo === "ordine" ? "Apri e conferma" : "Conferma"}
          </Button>
          <Button variant="ghost" className="h-11 px-3" disabled={occupato} onClick={onAnnulla}>
            Scarta
          </Button>
        </div>
      )}
    </li>
  );
}
