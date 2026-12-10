import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { MessageSquare, Search, Plus } from "lucide-react";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ListSkeleton } from "@/components/ui/page-skeleton";
import { useUltimiMessaggi } from "@/hooks/useChatCliente";
import { useClienti } from "@/hooks/useClienti";
import { conversazioni, ETICHETTA_TIPO, oggiLocale } from "@/lib/chatCliente";

const STORAGE_RICERCA = "conversazioni-ricerca";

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

/** Tutte le chat per cliente, dall'ultima scritta. */
export default function Conversazioni() {
  const { data: messaggi, isLoading, isError, refetch } = useUltimiMessaggi();
  const { data: clienti } = useClienti();
  const [ricerca, setRicerca] = useState(() => sessionStorage.getItem(STORAGE_RICERCA) ?? "");

  const elenco = useMemo(() => conversazioni(messaggi ?? []), [messaggi]);
  const termine = normalizza(ricerca.trim());
  const filtrate = termine
    ? elenco.filter((c) => normalizza(`${c.cliente_nome} ${c.cliente_citta ?? ""}`).includes(termine))
    : elenco;
  const conChat = new Set(elenco.map((c) => c.cliente_id));
  const altri =
    termine.length >= 2
      ? (clienti ?? [])
          .filter((c) => !conChat.has(c.id) && !(c as { deleted_at?: string | null }).deleted_at)
          .filter((c) => normalizza(`${c.nome} ${c.citta ?? ""}`).includes(termine))
          .slice(0, 8)
      : [];

  const cambiaRicerca = (v: string) => {
    setRicerca(v);
    sessionStorage.setItem(STORAGE_RICERCA, v);
  };

  return (
    <MainLayout>
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="space-y-1">
          <h1 className="font-display text-2xl font-bold tracking-tight">Conversazioni</h1>
          <p className="text-sm text-muted-foreground tabular-nums">
            {isLoading ? " " : elenco.length === 0 ? "Una chat per ogni cliente, con l'assistente" : `${elenco.length} ${elenco.length === 1 ? "cliente" : "clienti"}`}
          </p>
        </header>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={ricerca}
            onChange={(e) => cambiaRicerca(e.target.value)}
            placeholder="Cerca o inizia una chat con un cliente"
            aria-label="Cerca cliente"
            className="h-11 pl-9 text-base sm:text-sm"
          />
        </div>

        {isLoading ? (
          <ListSkeleton rows={6} />
        ) : isError ? (
          <div className="space-y-3 rounded-xl border bg-card p-6 text-center shadow-card">
            <p className="text-sm font-semibold">Non riesco a caricare le conversazioni</p>
            <p className="text-sm text-muted-foreground">Controlla la connessione e riprova.</p>
            <Button variant="outline" onClick={() => refetch()}>Riprova</Button>
          </div>
        ) : (
          <>
            {elenco.length === 0 && !termine && (
              <div className="space-y-2 rounded-xl border bg-card p-6 text-center shadow-card">
                <MessageSquare className="mx-auto h-6 w-6 text-muted-foreground" />
                <p className="text-sm font-semibold">Nessuna conversazione</p>
                <p className="text-sm text-muted-foreground">
                  Cerca un cliente qui sopra, oppure apri la sua scheda e tocca Chat: scrivi o detta, l'assistente salva promemoria, appuntamenti e note.
                </p>
              </div>
            )}

            {filtrate.length > 0 && (
              <ul className="divide-y rounded-xl border bg-card shadow-card">
                {filtrate.map((c) => {
                  const salvati = c.azioni.filter((a) => a.stato === "salvato" || a.stato === "confermato");
                  const daConfermare = c.azioni.some((a) => a.stato === "da_confermare");
                  const anteprima =
                    c.ruolo === "utente"
                      ? `Tu: ${c.testo}`
                      : salvati.length
                        ? `Salvato: ${[...new Set(salvati.map((a) => ETICHETTA_TIPO[a.tipo].toLowerCase()))].join(", ")} · ${c.testo}`
                        : c.testo;
                  return (
                    <li key={c.cliente_id}>
                      <Link
                        to={`/clienti/${c.cliente_id}?tab=chat`}
                        className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/40"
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
                            {daConfermare && (
                              <span className="shrink-0 rounded-full bg-warning/10 px-2 py-0.5 text-xs font-semibold text-warning">Da confermare</span>
                            )}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}

            {termine && filtrate.length === 0 && altri.length === 0 && (
              <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground shadow-card">
                Nessun cliente trovato per “{ricerca.trim()}”.
              </p>
            )}

            {altri.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-base font-semibold">Inizia una chat</h2>
                <ul className="divide-y rounded-xl border bg-card shadow-card">
                  {altri.map((c) => (
                    <li key={c.id}>
                      <Link to={`/clienti/${c.id}?tab=chat`} className="flex min-h-11 items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/40">
                        <Plus className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{c.nome}</span>
                          {c.citta && <span className="block truncate text-xs text-muted-foreground">{c.citta}</span>}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </MainLayout>
  );
}
