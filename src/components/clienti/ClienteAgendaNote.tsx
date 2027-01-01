import { Link } from "react-router-dom";
import { BellRing, CalendarClock, ChevronRight, MessageSquare, StickyNote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePromemoria } from "@/hooks/usePromemoria";
import { useEventiCliente } from "@/hooks/useEventi";
import { useClientNotes } from "@/hooks/useClientNotes";
import { gruppoDi, quandoLabel } from "@/lib/promemoria";
import { personeImpegno } from "@/lib/impegni";
import { ETICHETTA_CATEGORIA, giornoBreve, oggiLocale, type CategoriaNota } from "@/lib/chatCliente";
import { cn } from "@/lib/utils";

/**
 * Cosa c'è da fare e da sapere su un cliente: promemoria aperti, prossimi
 * appuntamenti e note. È qui che finisce ciò che la chat salva.
 */
export function ClienteAgendaNote({ clienteId, onApriChat }: { clienteId: string; onApriChat: () => void }) {
  const { data: promemoria = [] } = usePromemoria();
  const { data: eventi = [] } = useEventiCliente(clienteId);
  const { data: note = [] } = useClientNotes(clienteId);

  const aperti = promemoria
    .filter((p) => p.cliente_id === clienteId && p.stato !== "fatto")
    .sort((a, b) => a.data_promemoria.localeCompare(b.data_promemoria));
  const oggi = oggiLocale();
  const vuoto = aperti.length === 0 && eventi.length === 0 && note.length === 0;

  return (
    <section id="agenda-cliente" aria-label="Agenda e note" className="scroll-mt-24 rounded-xl border bg-card shadow-card">
      <div className="flex items-center justify-between gap-2 px-4 pt-4 sm:px-6 sm:pt-6">
        <h2 className="text-base font-semibold">Agenda e note</h2>
        <button type="button" onClick={onApriChat} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary">
          <MessageSquare className="h-4 w-4" />
          Chat
        </button>
      </div>

      {vuoto ? (
        <div className="flex flex-col items-center gap-3 px-4 pb-6 pt-2 text-center sm:px-6">
          <p className="text-sm text-muted-foreground">Nessun promemoria, appuntamento o nota su questo cliente.</p>
          <Button variant="outline" className="h-11" onClick={onApriChat}>
            Scrivi in chat
          </Button>
        </div>
      ) : (
        <ul className="mt-2 divide-y">
          {eventi.slice(0, 5).map((e) => (
            <li key={e.id} className="flex items-start gap-3 px-4 py-3 sm:px-6">
              <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm font-medium">{e.titolo}</p>
                <p className="text-xs tabular-nums text-muted-foreground">
                  {[
                    e.data === oggi ? "Oggi" : giornoBreve(e.data, oggi),
                    e.orario_inizio && `${e.orario_inizio.slice(0, 5)}${e.orario_fine ? `–${e.orario_fine.slice(0, 5)}` : ""}`,
                    personeImpegno(e.descrizione).join(", "),
                    e.luogo,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </li>
          ))}
          {aperti.slice(0, 5).map((p) => {
            const scaduto = gruppoDi(p) === "scaduti";
            return (
              <li key={p.id}>
                <Link to="/promemoria" className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-muted/40 sm:px-6">
                  <BellRing className={cn("mt-0.5 h-4 w-4 shrink-0", scaduto ? "text-destructive" : "text-muted-foreground")} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-medium">{p.titolo}</p>
                    <p className={cn("text-xs tabular-nums", scaduto ? "font-medium text-destructive" : "text-muted-foreground")}>
                      {quandoLabel(p.data_promemoria)}
                    </p>
                  </div>
                  <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            );
          })}
          {note.slice(0, 5).map((n) => (
            <li key={n.id} className="flex items-start gap-3 px-4 py-3 sm:px-6">
              <StickyNote className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="whitespace-pre-wrap break-words text-sm">{n.note}</p>
                <p className="text-xs text-muted-foreground">
                  {ETICHETTA_CATEGORIA[n.category as CategoriaNota] ?? "Nota"} ·{" "}
                  <span className="tabular-nums">{giornoBreve(oggiLocale(new Date(n.created_at)), oggi)}</span>
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {(aperti.length > 5 || note.length > 5 || eventi.length > 5) && (
        <p className="px-4 pb-4 text-xs text-muted-foreground sm:px-6">
          Mostrati i primi 5 per tipo · {aperti.length} promemoria, {eventi.length} appuntamenti, {note.length} note
        </p>
      )}
    </section>
  );
}
