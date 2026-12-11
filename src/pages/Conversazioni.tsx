import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, MessageSquare, Search, SquarePen, UserRound } from "lucide-react";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ListSkeleton } from "@/components/ui/page-skeleton";
import { ChatCliente } from "@/components/clienti/ChatCliente";
import { useUltimiMessaggi } from "@/hooks/useChatCliente";
import { useClienti } from "@/hooks/useClienti";
import { conversazioni, ETICHETTA_TIPO, oggiLocale, testoSemplice, type TipoAzione } from "@/lib/chatCliente";
import { erroreTabellaChat } from "@/lib/chatDossier";
import { cn } from "@/lib/utils";

const STORAGE_RICERCA = "conversazioni-ricerca";
const STORAGE_VISTA = "conversazioni-vista";

const normalizza = (s: string) => s.toLocaleLowerCase("it-IT").normalize("NFD").replace(/[̀-ͯ]/g, "");

function quando(iso: string): string {
  const d = new Date(iso);
  const oggi = new Date();
  const ieri = new Date(oggi);
  ieri.setDate(oggi.getDate() - 1);
  if (oggiLocale(d) === oggiLocale(oggi)) return d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  if (oggiLocale(d) === oggiLocale(ieri)) return "Ieri";
  return d.toLocaleDateString("it-IT", { day: "numeric", month: "short", ...(d.getFullYear() !== oggi.getFullYear() ? { year: "numeric" } : {}) });
}

const iniziali = (nome: string) =>
  nome
    .split(/\s+/)
    .filter((p) => /^[\p{L}\d]/u.test(p))
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("") || "?";

/** Larghezza da computer: elenco e chat affiancati. */
function useAffiancato() {
  const query = "(min-width: 1024px)";
  const [si, setSi] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const cambia = () => setSi(m.matches);
    m.addEventListener("change", cambia);
    return () => m.removeEventListener("change", cambia);
  }, []);
  return si;
}

type Vista = "recenti" | "tutti";

/**
 * Conversazioni: le chat recenti e tutti i clienti con cui iniziarne una.
 * La chat si apre qui (/conversazioni/:clienteId): a schermo intero su iPhone,
 * accanto all'elenco su computer.
 */
export default function Conversazioni() {
  const { clienteId } = useParams<{ clienteId?: string }>();
  const navigate = useNavigate();
  const affiancato = useAffiancato();
  const { data: messaggi, isLoading, isError, error, refetch } = useUltimiMessaggi();
  const { data: clienti, isLoading: clientiLoading } = useClienti();
  const [ricerca, setRicerca] = useState(() => sessionStorage.getItem(STORAGE_RICERCA) ?? "");
  const [vista, setVista] = useState<Vista>(() => (sessionStorage.getItem(STORAGE_VISTA) as Vista | null) ?? "recenti");
  const campoRicerca = useRef<HTMLInputElement>(null);

  const elenco = useMemo(() => conversazioni(messaggi ?? []), [messaggi]);
  const attivi = useMemo(
    () =>
      (clienti ?? [])
        .filter((c) => !(c as { deleted_at?: string | null }).deleted_at)
        .sort((a, b) => a.nome.localeCompare(b.nome, "it", { sensitivity: "base" })),
    [clienti],
  );
  const conChat = useMemo(() => new Map(elenco.map((c) => [c.cliente_id, c])), [elenco]);
  const termine = normalizza(ricerca.trim());
  const recentiFiltrate = termine ? elenco.filter((c) => normalizza(`${c.cliente_nome} ${c.cliente_citta ?? ""}`).includes(termine)) : elenco;
  const clientiFiltrati = termine ? attivi.filter((c) => normalizza(`${c.nome} ${c.citta ?? ""} ${c.azienda ?? ""}`).includes(termine)) : attivi;
  const tabellaMancante = isError && erroreTabellaChat(error);
  // Senza chat recenti si parte da tutti i clienti.
  const vistaEffettiva: Vista = !isLoading && elenco.length === 0 ? "tutti" : vista;

  const scegliVista = (v: Vista) => {
    setVista(v);
    sessionStorage.setItem(STORAGE_VISTA, v);
  };
  const cambiaRicerca = (v: string) => {
    setRicerca(v);
    sessionStorage.setItem(STORAGE_RICERCA, v);
  };
  const nuovaChat = () => {
    scegliVista("tutti");
    if (clienteId && !affiancato) navigate("/conversazioni");
    requestAnimationFrame(() => campoRicerca.current?.focus());
  };

  const selezionato = clienteId ? attivi.find((c) => c.id === clienteId) ?? clienti?.find((c) => c.id === clienteId) : undefined;
  const nomeDaChat = clienteId ? conChat.get(clienteId)?.cliente_nome : undefined;

  const apriSalvataggio = (tipo: TipoAzione) => {
    if (!clienteId) return;
    if (tipo === "promemoria") navigate("/promemoria");
    else if (tipo === "visita" || tipo === "concorrenza") navigate(`/clienti/${clienteId}?tab=visite`);
    else navigate(`/clienti/${clienteId}`);
  };

  const RigaRecente = ({ c }: { c: (typeof elenco)[number] }) => {
    const salvati = c.azioni.filter((a) => a.stato === "salvato" || a.stato === "confermato");
    const daConfermare = c.azioni.some((a) => a.stato === "da_confermare");
    const anteprima =
      c.ruolo === "utente"
        ? `Tu: ${c.testo}`
        : salvati.length
          ? `Salvato: ${[...new Set(salvati.map((a) => ETICHETTA_TIPO[a.tipo].toLowerCase()))].join(", ")} · ${testoSemplice(c.testo)}`
          : testoSemplice(c.testo);
    const attivo = c.cliente_id === clienteId;
    return (
      <li>
        <Link
          to={`/conversazioni/${c.cliente_id}`}
          aria-current={attivo ? "true" : undefined}
          className={cn("flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/40", attivo && "bg-muted/60")}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold text-muted-foreground" aria-hidden>
            {iniziali(c.cliente_nome)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-2">
              <span className="truncate text-sm font-semibold">{c.cliente_nome}</span>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{quando(c.created_at)}</span>
            </span>
            <span className="flex items-center gap-2">
              <span className="line-clamp-1 min-w-0 flex-1 break-words text-sm text-muted-foreground">{anteprima}</span>
              {daConfermare && <span className="shrink-0 rounded-full bg-warning/10 px-2 py-0.5 text-xs font-semibold text-warning">Da confermare</span>}
            </span>
          </span>
        </Link>
      </li>
    );
  };

  const RigaCliente = ({ c }: { c: (typeof attivi)[number] }) => {
    const chat = conChat.get(c.id);
    const attivo = c.id === clienteId;
    return (
      <li>
        <Link
          to={`/conversazioni/${c.id}`}
          aria-current={attivo ? "true" : undefined}
          className={cn("flex min-h-14 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/40", attivo && "bg-muted/60")}
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground" aria-hidden>
            {iniziali(c.nome)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{c.nome}</span>
            {c.citta && <span className="block truncate text-xs text-muted-foreground">{c.citta}</span>}
          </span>
          <span className="shrink-0 text-xs text-muted-foreground">{chat ? quando(chat.created_at) : "Inizia"}</span>
        </Link>
      </li>
    );
  };

  const lista = (
    <div className="flex min-h-0 flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-48 space-y-1">
          <h1 className="font-display text-2xl font-bold tracking-tight">Conversazioni</h1>
          <p className="text-sm text-muted-foreground">Chiedi o detta: l'assistente risponde con i dati del cliente e salva al posto giusto.</p>
        </div>
        <Button variant="outline" className="h-11 shrink-0 gap-2" onClick={nuovaChat}>
          <SquarePen className="h-4 w-4" aria-hidden />
          <span className="hidden sm:inline">Nuova chat</span>
          <span className="sr-only sm:hidden">Nuova chat</span>
        </Button>
      </header>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          ref={campoRicerca}
          type="search"
          value={ricerca}
          onChange={(e) => cambiaRicerca(e.target.value)}
          placeholder="Cerca un cliente per nome o città"
          aria-label="Cerca cliente"
          className="h-11 pl-9 text-base sm:text-sm"
        />
      </div>

      {!termine && (
        <div role="tablist" aria-label="Elenco" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 panel:rounded-full">
          {(["recenti", "tutti"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={vistaEffettiva === v}
              onClick={() => scegliVista(v)}
              className={cn(
                "min-h-11 rounded-md px-3 text-sm font-medium tabular-nums text-muted-foreground transition-colors panel:rounded-full",
                vistaEffettiva === v && "bg-card text-foreground shadow-card",
              )}
            >
              {v === "recenti" ? `Recenti · ${elenco.length}` : `Tutti i clienti · ${attivi.length}`}
            </button>
          ))}
        </div>
      )}

      {tabellaMancante && (
        <div className="space-y-1 rounded-xl border border-warning/40 bg-card p-4 text-sm shadow-card" role="alert">
          <p className="font-semibold">Lo storico delle chat non è ancora attivo</p>
          <p className="text-muted-foreground">Manca l'aggiornamento 0053 del database (tabella dei messaggi): va applicato in Lovable. I clienti qui sotto si vedono già.</p>
        </div>
      )}
      {isError && !tabellaMancante && (
        <div className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm shadow-card" role="alert">
          <span>Chat recenti non caricate.</span>
          <Button variant="outline" className="h-11" onClick={() => refetch()}>Riprova</Button>
        </div>
      )}

      {(isLoading && vistaEffettiva === "recenti" && !termine) || (clientiLoading && (termine || vistaEffettiva === "tutti")) ? (
        <ListSkeleton rows={6} />
      ) : termine ? (
        <div className="space-y-4">
          {recentiFiltrate.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-xs font-medium text-muted-foreground">Chat recenti</h2>
              <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-card">
                {recentiFiltrate.map((c) => <RigaRecente key={c.cliente_id} c={c} />)}
              </ul>
            </section>
          )}
          {clientiFiltrati.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-xs font-medium text-muted-foreground">Clienti</h2>
              <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-card">
                {clientiFiltrati.slice(0, 100).map((c) => <RigaCliente key={c.id} c={c} />)}
              </ul>
            </section>
          )}
          {recentiFiltrate.length === 0 && clientiFiltrati.length === 0 && (
            <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground shadow-card">Nessun cliente trovato per “{ricerca.trim()}”.</p>
          )}
        </div>
      ) : vistaEffettiva === "recenti" ? (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-card">
          {elenco.map((c) => <RigaRecente key={c.cliente_id} c={c} />)}
        </ul>
      ) : attivi.length === 0 ? (
        <div className="space-y-2 rounded-xl border bg-card p-6 text-center shadow-card">
          <UserRound className="mx-auto h-6 w-6 text-muted-foreground" />
          <p className="text-sm font-semibold">Nessun cliente</p>
          <Button asChild variant="outline" className="h-11"><Link to="/clienti">Vai a Clienti</Link></Button>
        </div>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-card">
          {attivi.map((c) => <RigaCliente key={c.id} c={c} />)}
        </ul>
      )}
    </div>
  );

  const intestazioneChat = clienteId && (
    <div className="flex items-center gap-2 border-b bg-card px-2 py-2 lg:px-4">
      {!affiancato && (
        <Button asChild variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="Torna alle conversazioni">
          <Link to="/conversazioni"><ArrowLeft className="h-5 w-5" /></Link>
        </Button>
      )}
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground" aria-hidden>
        {iniziali(selezionato?.nome ?? nomeDaChat ?? "?")}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base font-semibold">{selezionato?.nome ?? nomeDaChat ?? "Cliente"}</span>
        {selezionato?.citta && <span className="block truncate text-xs text-muted-foreground">{selezionato.citta}</span>}
      </span>
      <Button asChild variant="outline" className="h-11 shrink-0">
        <Link to={`/clienti/${clienteId}`}>Scheda</Link>
      </Button>
    </div>
  );

  const chat =
    clienteId && selezionato ? (
      <ChatCliente key={clienteId} cliente={selezionato} onApri={apriSalvataggio} modo={affiancato ? "pannello" : "pagina"} />
    ) : clienteId && !clientiLoading ? (
      <div className="space-y-3 p-6 text-center">
        <p className="text-sm font-semibold">Cliente non trovato</p>
        <p className="text-sm text-muted-foreground">Potrebbe essere stato eliminato o unito a un'altra scheda.</p>
        <Button asChild variant="outline" className="h-11"><Link to="/conversazioni">Torna alle conversazioni</Link></Button>
      </div>
    ) : clienteId ? (
      <div className="p-4"><ListSkeleton rows={3} /></div>
    ) : null;

  if (affiancato) {
    return (
      <MainLayout>
        <div className="grid h-[calc(100dvh-7.5rem)] min-h-[32rem] grid-cols-[minmax(18rem,24rem)_1fr] gap-6">
          <div className="min-h-0 overflow-y-auto pr-1">{lista}</div>
          <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-background shadow-card">
            {clienteId ? (
              <>
                {intestazioneChat}
                <div className="min-h-0 flex-1">{chat}</div>
              </>
            ) : (
              <div className="m-auto max-w-sm space-y-2 p-6 text-center">
                <MessageSquare className="mx-auto h-6 w-6 text-muted-foreground" />
                <p className="text-sm font-semibold">Scegli un cliente</p>
                <p className="text-sm text-muted-foreground">
                  Dalle chat recenti o da tutti i clienti. Puoi chiedere fatturato, confronti con l'anno scorso e prodotti, o dettare promemoria, appuntamenti, note e ordini.
                </p>
              </div>
            )}
          </div>
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      {clienteId ? (
        <div className="mx-auto max-w-3xl space-y-4">
          <div className="-mx-4 -mt-2 overflow-hidden border-y sm:mx-0 sm:rounded-xl sm:border">{intestazioneChat}</div>
          {chat}
        </div>
      ) : (
        <div className="mx-auto max-w-3xl">{lista}</div>
      )}
    </MainLayout>
  );
}
