import { useMemo, useState } from "react";
import { ArrowUp, EyeOff, Inbox, Paperclip, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { useRiepilogoMailAssistente } from "@/hooks/useAssistente";
import { quando } from "@/lib/agenteEmail";
import { chiediAssistente } from "@/lib/assistente";
import { chiNelCrm, ETICHETTA_CATEGORIA, fraseRiepilogo, nomeMittente, riepilogoOggi, saluto, STATO_MAIL, type MailRiepilogo } from "@/lib/mail";
import { cn } from "@/lib/utils";

const SUGGERIMENTI = ["Riassumi le mail di oggi", "A quali mail devo rispondere?", "Ci sono conferme con differenze?"];
const MAX_GRUPPO = 10;

/** Una mail nel riepilogo: chi ha scritto, se è nel CRM, cosa ha capito il bot e cosa fare. */
function SchedaMail({ m, attiva, onApri, onIgnora, motivo }: { m: MailRiepilogo; attiva: boolean; onApri: () => void; onIgnora: () => void; motivo?: string | null }) {
  const s = STATO_MAIL[m.stato];
  const chi = chiNelCrm(m);
  const nota = motivo ?? m.azione?.motivo ?? m.categorie.map((c) => ETICHETTA_CATEGORIA[c]).join(" + ");
  return (
    <li className={cn("space-y-2 px-4 py-3", attiva && "bg-muted")}>
      <button type="button" onClick={onApri} aria-current={attiva ? "true" : undefined} className="block w-full min-w-0 space-y-1 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate text-sm font-medium">{nomeMittente(m.inoltrata_da ?? m.mittente)}</span>
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{quando(m.ricevuta)}</span>
        </span>
        <span className="flex flex-wrap items-center gap-1">
          {chi.map((c) => (
            <span key={c.etichetta} className={cn("max-w-full truncate rounded-full border px-2 py-0.5 text-xs", c.nelCrm ? "text-foreground" : "border-dashed text-muted-foreground")}>
              {c.etichetta}
            </span>
          ))}
        </span>
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-sm">{m.oggetto}</span>
          {m.allegati > 0 && <Paperclip className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label={`${m.allegati} allegati`} />}
        </span>
        {nota && <span className="line-clamp-2 break-words text-xs text-muted-foreground">{nota}</span>}
      </button>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StatusBadge tone={s.tone} label={s.label} />
        <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
          <Button variant="ghost" size="sm" className="h-11 min-w-11 shrink-0 gap-2 px-3 text-muted-foreground arioso:rounded-full" onClick={onIgnora} aria-label={`Ignora la mail ${m.oggetto}`}>
            <EyeOff className="h-4 w-4" /><span className="hidden min-[400px]:inline">Ignora</span>
          </Button>
          <Button variant={m.azione ? "default" : "outline"} size="sm" className="h-11 min-w-0 px-3 arioso:rounded-full" onClick={onApri}>
            <span className="truncate">{m.azione?.etichetta ?? "Apri"}</span>
          </Button>
        </div>
      </div>
    </li>
  );
}

function Gruppo({ titolo, mail, attiva, onApri, onIgnora, motivi, onTutte }: {
  titolo: string;
  mail: MailRiepilogo[];
  attiva: string | null;
  onApri: (id: string) => void;
  onIgnora: (m: MailRiepilogo) => void;
  motivi?: Map<string, string | null>;
  onTutte?: () => void;
}) {
  if (!mail.length) return null;
  return (
    <section className="space-y-2" aria-label={titolo}>
      <h2 className="flex items-baseline gap-2 text-base font-semibold">
        {titolo}<span className="text-xs font-normal text-muted-foreground tabular-nums">{mail.length}</span>
      </h2>
      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {mail.slice(0, MAX_GRUPPO).map((m) => (
          <SchedaMail key={m.id} m={m} attiva={m.id === attiva} motivo={motivi?.get(m.id)} onApri={() => onApri(m.id)} onIgnora={() => onIgnora(m)} />
        ))}
      </ul>
      {mail.length > MAX_GRUPPO && onTutte && (
        <Button variant="ghost" size="sm" className="h-11 px-2" onClick={onTutte}>Vedi tutte le {mail.length}</Button>
      )}
    </section>
  );
}

/**
 * Vista "Oggi" della pagina Mail: il riepilogo delle mail come in una chat
 * (cosa è arrivato, chi ha scritto, cosa serve) e una domanda all'Assistente.
 * Ogni numero viene dalle mail lette dall'agente: nessuna stima.
 */
export function MailOggi({ mail, attiva, onApri, onIgnora, onVista }: {
  mail: MailRiepilogo[];
  attiva: string | null;
  onApri: (id: string) => void;
  onIgnora: (m: MailRiepilogo) => void;
  onVista: (v: "tutte") => void;
}) {
  const [domanda, setDomanda] = useState("");
  const r = useMemo(() => riepilogoOggi(mail), [mail]);
  const assistente = useRiepilogoMailAssistente(true);
  const perId = useMemo(() => new Map(mail.map((m) => [m.id, m])), [mail]);
  const giaInLista = new Set(r.daSistemare.map((m) => m.id));
  const daRispondere = (assistente.data?.da_rispondere ?? []).map((v) => perId.get(v.id)).filter((m): m is MailRiepilogo => !!m && !giaInLista.has(m.id) && m.stato !== "ignorata");
  for (const m of daRispondere) giaInLista.add(m.id);
  const altre = r.recenti.filter((m) => !giaInLista.has(m.id));
  const motiviRisposta = new Map((assistente.data?.da_rispondere ?? []).map((v) => [v.id, v.motivo]));
  const oggi = new Date().toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Rome" });

  const chiedi = (t: string) => {
    if (!t.trim()) return;
    chiediAssistente(t);
    setDomanda("");
  };

  return (
    <div className="min-w-0 space-y-6">
      <section className="space-y-3 rounded-xl border bg-card p-4 shadow-sm sm:p-6" aria-label="Riepilogo">
        <p className="text-xs text-muted-foreground first-letter:uppercase">{saluto()} · {oggi}</p>
        <div className="flex items-baseline gap-2">
          <span className="font-display text-4xl font-bold tracking-tight tabular-nums">{r.daSistemare.length}</span>
          <span className="text-sm text-muted-foreground">mail da sistemare</span>
        </div>
        <p className="text-sm">
          {fraseRiepilogo(r)}
          {daRispondere.length > 0 && ` ${daRispondere.length === 1 ? "Una aspetta" : `${daRispondere.length} aspettano`} una tua risposta.`}
        </p>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            chiedi(domanda);
          }}
        >
          <div className="relative min-w-0 flex-1">
            <Sparkles className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input value={domanda} onChange={(e) => setDomanda(e.target.value)} placeholder="Chiedi sulle mail…" className="h-11 pl-9 arioso:rounded-full" aria-label="Chiedi all'assistente sulle mail" enterKeyHint="send" />
          </div>
          <Button type="submit" size="icon" className="h-11 w-11 shrink-0 arioso:rounded-full" disabled={!domanda.trim()} aria-label="Chiedi">
            <ArrowUp className="h-4 w-4" />
          </Button>
        </form>
        <div className="flex flex-wrap gap-2">
          {SUGGERIMENTI.map((s) => (
            <button key={s} type="button" onClick={() => chiedi(s)} className="min-h-11 rounded-full border px-3 text-xs text-foreground transition-colors duration-150 hover:bg-accent">
              {s}
            </button>
          ))}
        </div>
      </section>

      <Gruppo titolo="Da sistemare" mail={r.daSistemare} attiva={attiva} onApri={onApri} onIgnora={onIgnora} onTutte={() => onVista("tutte")} />
      <Gruppo titolo="Da rispondere" mail={daRispondere} attiva={attiva} onApri={onApri} onIgnora={onIgnora} motivi={motiviRisposta} />
      <Gruppo titolo="Arrivate nelle ultime 24 ore" mail={altre} attiva={attiva} onApri={onApri} onIgnora={onIgnora} onTutte={() => onVista("tutte")} />

      {!r.daSistemare.length && !daRispondere.length && !altre.length && (
        <div className="flex flex-col items-start gap-2 rounded-xl border bg-card p-4 sm:p-6">
          <Inbox className="h-5 w-5 text-muted-foreground" aria-hidden />
          <p className="text-base font-semibold">Tutto in ordine</p>
          <p className="text-sm text-muted-foreground">Nessuna mail da sistemare e nessuna mail nuova nelle ultime 24 ore.</p>
          <Button variant="outline" className="h-11" onClick={() => onVista("tutte")}>Vedi tutte le mail</Button>
        </div>
      )}
    </div>
  );
}
