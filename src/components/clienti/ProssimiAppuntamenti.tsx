import { Link } from "react-router-dom";
import { CalendarClock, ChevronRight } from "lucide-react";
import { useUpcomingEventi } from "@/hooks/useEventi";
import { giornoBreve, oggiLocale } from "@/lib/chatCliente";
import { personeImpegno } from "@/lib/impegni";

/** Appuntamenti dei prossimi 14 giorni (anche quelli salvati dalla chat cliente). */
export function ProssimiAppuntamenti() {
  const { data: eventi = [] } = useUpcomingEventi();
  const oggi = oggiLocale();
  const limite = new Date();
  limite.setDate(limite.getDate() + 14);
  const entro = oggiLocale(limite);
  const vicini = eventi.filter((e) => e.data <= entro);
  if (vicini.length === 0) return null;

  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold">
        Appuntamenti <span className="font-normal text-muted-foreground tabular-nums">({vicini.length})</span>
      </h2>
      <ul className="divide-y rounded-xl border bg-card shadow-card">
        {vicini.map((e) => {
          const riga = (
            <>
              <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-medium">{e.titolo}</span>
                <span className="block text-xs tabular-nums text-muted-foreground">
                  {[
                    e.data === oggi ? "Oggi" : giornoBreve(e.data, oggi),
                    e.orario_inizio?.slice(0, 5),
                    personeImpegno(e.descrizione).join(", "),
                    e.clienti?.nome,
                    e.luogo,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
            </>
          );
          return (
            <li key={e.id}>
              {e.cliente_id ? (
                <Link to={`/clienti/${e.cliente_id}`} className="flex min-h-11 items-start gap-3 px-4 py-3 transition-colors hover:bg-muted/40">
                  {riga}
                  <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              ) : (
                <div className="flex min-h-11 items-start gap-3 px-4 py-3">{riga}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
