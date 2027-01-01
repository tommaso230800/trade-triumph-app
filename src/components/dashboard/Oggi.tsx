import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  CalendarClock,
  ChevronRight,
  CircleCheck,
  Mail,
  MapPinned,
  PackageCheck,
  Receipt,
  RotateCw,
} from "lucide-react";
import { useNomiAgenzia } from "@/hooks/useAgency";
import { useUpcomingEventi } from "@/hooks/useEventi";
import type { Cliente } from "@/hooks/useClienti";
import type { Ordine } from "@/hooks/useOrdini";
import { useScaduteAssistente } from "@/hooks/useAssistente";
import { useStatiEmail } from "@/hooks/useOrderEmail";
import { useAgenteEmailAbilitato } from "@/hooks/useAgenteEmail";
import { useElencoMail } from "@/hooks/useMail";
import { usePromemoria } from "@/hooks/usePromemoria";
import { gruppoDi, quandoLabel } from "@/lib/promemoria";
import { isCounted } from "@/lib/metricsEngine";
import { azioniOggi, dataRoma, prossimi, percorso, type Azione } from "@/lib/oggi";

import { giornoBreve } from "@/lib/chatCliente";
import { personeImpegno, riguarda } from "@/lib/impegni";
import type { ReorderAlert } from "@/hooks/useReorderTracking";
import { cn } from "@/lib/utils";

const filtri = ["Tutte", "Ordini", "Incassi", "Vendite", "Agenda"] as const;
const icone = { Agenda: CalendarClock, Ordini: PackageCheck, Incassi: Receipt, Vendite: RotateCw };
const card = "min-w-0 overflow-hidden rounded-2xl border border-scatto-line bg-scatto-surface shadow-card";

function Riga({ a }: { a: Azione }) {
  const Icona = icone[a.gruppo];
  const f = a.fattura;
  return (
    <li>
      <Link to={a.link} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50 sm:px-5">
        <span
          className={cn(
            "grid size-9 shrink-0 place-items-center rounded-xl",
            a.livello === 0 || f ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary",
          )}
        >
          <Icona className="size-[18px]" aria-hidden />
        </span>
        <span className="min-w-0 flex-1 text-sm">
          <span className="flex items-center justify-between gap-2">
            <strong className="truncate font-semibold">{a.titolo}</strong>
            <span className="shrink-0 text-xs tabular-nums text-scatto-muted">
              {a.quando ?? (a.giorni ? `${a.giorni} gg` : "Oggi")}
            </span>
          </span>
          <span className="block font-medium">{a.motivo}</span>
          <span className="block truncate text-xs text-scatto-muted">{a.dettaglio}</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-scatto-muted" aria-hidden />
      </Link>
      {f?.cliente_id && (
        <Link
          className="ml-16 inline-flex min-h-11 items-center gap-1 pb-2 text-sm font-medium text-primary"
          to={"/promemoria?nuovo=1&cliente=" + encodeURIComponent(f.cliente_id)}
          state={{ verificaFattura: f.numero_fattura, azienda: f.azienda_nome }}
        >
          Ricordami di verificare <ArrowUpRight className="size-4" />
        </Link>
      )}
    </li>
  );
}

type Props = {
  children?: React.ReactNode;
  ordini?: Ordine[];
  clienti?: Cliente[];
  ritardi?: ReorderAlert[];
  inCorso: boolean;
  errore: boolean;
};

export function Oggi({ children, ordini, clienti, ritardi, inCorso, errore }: Props) {
  const [ora, setOra] = useState(() => new Date());
  useEffect(() => {
    const aggiorna = () => setOra(new Date());
    const timer = window.setInterval(aggiorna, 60000);
    window.addEventListener("focus", aggiorna);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", aggiorna);
    };
  }, []);
  const oggi = dataRoma(ora);
  const prom = usePromemoria();
  const attivi = useMemo(() => (ordini ?? []).filter(isCounted), [ordini]);
  const stati = useStatiEmail(useMemo(() => attivi.map((o) => o.id), [attivi]));
  const scadute = useScaduteAssistente(true);
  const agente = useAgenteEmailAbilitato();
  const posta = useElencoMail(
    { vista: "da_verificare", categoria: "conferma", mandante: "", cliente: "", q: "", dal: "", al: "" },
    agente.abilitato,
  );
  const daAbbinare = useElencoMail(
    { vista: "da_abbinare", categoria: "conferma", mandante: "", cliente: "", q: "", dal: "", al: "" },
    agente.abilitato,
  );
  const eventi = useUpcomingEventi();
  const [filtro, seleziona] = useState<(typeof filtri)[number]>("Tutte");
  const [limite, mostra] = useState(3);
  const lavoro = useMemo(
    () =>
      azioniOggi(
        oggi,
        attivi,
        stati.isError ? {} : (stati.data ?? {}),
        agente.abilitato ? [...(posta.data?.mail ?? []), ...(daAbbinare.data?.mail ?? [])] : [],
        scadute.data ?? [],
        ritardi ?? [],
      ),
    [
      oggi,
      attivi,
      stati.data,
      stati.isError,
      agente.abilitato,
      posta.data,
      daAbbinare.data,
      scadute.data,
      ritardi,
    ],
  );
  const daRicordare: Azione[] = (prom.data ?? [])
    .filter((p) => ["oggi", "scaduti"].includes(gruppoDi(p, ora)))
    .map((p) => ({
      id: "p" + p.id,
      gruppo: "Agenda",
      titolo: p.titolo,
      motivo: quandoLabel(p.data_promemoria),
      dettaglio:
        [clienti?.find((c) => c.id === p.cliente_id)?.nome, p.descrizione].filter(Boolean).join(" · ") || "Promemoria",
      giorni: Math.max(0, (Date.parse(oggi) - Date.parse(dataRoma(new Date(p.data_promemoria)))) / 86400000),
      livello: p.priorita === "alta" ? 0 : 2,
      link: "/promemoria?id=" + p.id,
    }));
  const azioni = [...daRicordare, ...lavoro].sort((a, b) => a.livello - b.livello || b.giorni - a.giorni);
  const filtrate = filtro === "Tutte" ? azioni : azioni.filter((a) => a.gruppo === filtro);
  const incompleto =
    prom.isError ||
    errore ||
    stati.isError ||
    scadute.isError ||
    (agente.abilitato &&
      (posta.isError ||
        daAbbinare.isError ||
        posta.data?.mail.length === 300 ||
        daAbbinare.data?.mail.length === 300));
  const attesa =
    prom.isLoading ||
    inCorso ||
    stati.isLoading ||
    scadute.isLoading ||
    agente.isLoading ||
    (agente.abilitato && (posta.isLoading || daAbbinare.isLoading));
  // L'agenda è dell'agenzia: qui contano i miei impegni e quelli non assegnati.
  const { mio, isLoading: caricoNomi } = useNomiAgenzia();
  const impegni = caricoNomi ? [] : prossimi((eventi.data ?? []).filter((e) => riguarda(e.descrizione, mio)), ora);
  const prossimo = impegni[0];
  const altri = personeImpegno(prossimo?.descrizione).filter((p) => p !== mio);
  const giro = impegni
    .filter((e) => e.data === oggi)
    .flatMap((e) => {
      const c = clienti?.find((c) => c.id === e.cliente_id);
      const indirizzo =
        e.luogo?.trim() || (c?.indirizzo && [c.indirizzo, c.citta, c.provincia].filter(Boolean).join(", "));
      return indirizzo ? [indirizzo] : [];
    });
  const url = percorso(giro.slice(0, 4));
  const cliente = prossimo?.cliente_id;
  const daProporre = cliente ? ritardi?.filter((p) => p.cliente_id === cliente) : [];
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
      <section className={card} aria-label="Priorità">
        <div className="space-y-2 px-4 py-3 sm:px-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold tracking-tight">Priorità</h2>
              <span
                className="rounded-full bg-muted px-2 py-1 text-xs tabular-nums"
                aria-label="Attività in elenco"
              >
                {attesa ? "…" : filtrate.length}
              </span>
            </div>
            {agente.abilitato && (
              <Link
                to="/mail?vista=oggi"
                className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary"
              >
                <Mail className="size-4" /> Mail
              </Link>
            )}
          </div>
          <div
            className="flex flex-wrap gap-0.5 rounded-xl bg-muted p-1"
            role="group"
            aria-label="Filtra le priorità"
          >
            {filtri.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filtro === f}
                className="min-h-11 flex-1 rounded-lg px-0.5 text-xs font-medium text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm sm:text-sm"
                onClick={() => {
                  seleziona(f);
                  mostra(3);
                }}
              >
                {f}
              </button>
            ))}
          </div>
          {incompleto && (
            <p className="text-xs text-scatto-muted" role="status">
              Dati parziali · alcune fonti non sono disponibili
            </p>
          )}
        </div>
        <ul className="divide-y divide-scatto-line border-t border-scatto-line">
          {filtrate.slice(0, limite).map((a) => (
            <Riga key={a.id} a={a} />
          ))}
        </ul>
        {!filtrate.length && !attesa && (
          <p className="flex items-center gap-2 p-5 text-sm">
            {!incompleto && <CircleCheck className="size-4 text-success" />}
            {incompleto ? "Alcuni dati non sono disponibili." : "Nessuna attività in questo filtro."}
          </p>
        )}
        {filtrate.length > limite && (
          <button
            className="min-h-11 w-full border-t text-sm font-medium text-primary"
            onClick={() => mostra(limite + 10)}
          >
            Mostra altre attività ({filtrate.length - limite})
          </button>
        )}
      </section>
      <div className="grid min-w-0 gap-4">
        <section className={cn(card, "space-y-3 p-5")}>
          <h2 className="flex items-center gap-2 text-sm font-medium text-scatto-muted">
            <CalendarClock className="size-4" /> Prossimo appuntamento
          </h2>
          {prossimo ? (
            <div>
              <p className="text-sm font-semibold text-primary">
                {prossimo.data === oggi ? "Oggi" : giornoBreve(prossimo.data)} ·{" "}
                {prossimo.orario_inizio?.slice(0, 5) || "Orario da definire"}
              </p>
              <h3 className="break-words text-xl font-semibold">{prossimo.clienti?.nome || prossimo.titolo}</h3>
              <p className="break-words text-sm text-scatto-muted">
                {[prossimo.clienti?.nome && prossimo.titolo, prossimo.luogo, altri.length && "con " + altri.join(", ")]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {!!daProporre?.length && (
                <p className="mt-2 text-sm">
                  Riordini da proporre · {daProporre.map((p) => p.azienda_nome).join(", ")}
                </p>
              )}
            </div>
          ) : (
            <p className="text-sm">
              {eventi.isError
                ? "Agenda non disponibile"
                : eventi.isLoading || caricoNomi
                  ? "Carico l’agenda…"
                  : "Nessun appuntamento in programma."}
            </p>
          )}
          <div className="flex flex-wrap gap-2 text-sm font-medium">
            <Link
              className="inline-flex min-h-11 items-center rounded-xl bg-primary px-4 text-primary-foreground"
              to={cliente ? "/prepara-visita?cliente=" + cliente : "/prepara-visita"}
            >
              Prepara visita
            </Link>
            {cliente && (
              <Link className="inline-flex min-h-11 items-center px-2 text-primary" to={"/clienti/" + cliente}>
                Scheda cliente
              </Link>
            )}
          </div>
          {url && (
            <details className="border-t pt-2 text-sm">
              <summary className="cursor-pointer py-2 font-medium">
                Giro di oggi · {Math.min(giro.length, 4)} tappe con indirizzo
              </summary>
              <ol className="ml-4 list-decimal space-y-1 text-scatto-muted">
                {giro.slice(0, 4).map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ol>
              {giro.length > 4 && <p>Solo le prime quattro tappe in ordine di agenda.</p>}
              <a
                className="inline-flex min-h-11 items-center gap-2 font-medium text-primary"
                href={url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MapPinned className="size-4" /> Apri in Google Maps
              </a>
            </details>
          )}
        </section>
        {children}
      </div>
    </div>
  );
}
