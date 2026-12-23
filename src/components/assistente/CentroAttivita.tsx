import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CalendarClock, History, ListChecks, RefreshCw, ScrollText, Settings2, ShieldCheck, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { KEY_ASSISTENTE } from "@/hooks/useAssistente";
import { AUTOMAZIONI, useAttivitaDot, useAutomazioniDot, useDaAutorizzare, useRegistroDot, type Attivita, type StatoAttivita } from "@/hooks/useDot";
import { fermaAttivita } from "@/lib/dot";
import { ETICHETTA_STATO, type StatoProposta } from "@/lib/assistente";
import { PassiDot } from "./PassiDot";

const STATO: Record<StatoAttivita, { testo: string; tono: StatusTone }> = {
  in_attesa: { testo: "In attesa", tono: "neutral" },
  in_esecuzione: { testo: "In esecuzione", tono: "info" },
  completata: { testo: "Completata", tono: "success" },
  da_verificare: { testo: "Da verificare", tono: "warning" },
  errore: { testo: "Errore", tono: "danger" },
  annullata: { testo: "Interrotta", tono: "neutral" },
};
const NOME_AZIONE: Record<string, string> = { promemoria: "Promemoria", email: "Email", memoria: "Memoria", abbina_conferma: "Abbinamento conferma", nota: "Nota cliente", appuntamento: "Appuntamento", promemoria_fatto: "Promemoria fatto", dimentica: "Memoria cancellata", ordine: "Ordine", cliente: "Nuovo cliente" };
const TONO_AZIONE: Record<string, StatusTone> = { eseguita: "success", errore: "danger", incerta: "warning", in_esecuzione: "info" };
const NOTIFICA: Record<string, string> = { inviata: "notifica inviata", solo_app: "solo in app (silenzio o limite)", non_inviata: "notifiche spente", niente_da_dire: "niente da segnalare" };
const quando = (iso: string) => new Date(iso).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
const oggetto = (d: Record<string, unknown>) => [d.titolo, d.testo, d.oggetto, d.nome, d.cliente_nome].find((x) => typeof x === "string" && x) as string | undefined;

function Sezione({ titolo, icona, children }: { titolo: string; icona: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><span className="text-muted-foreground">{icona}</span>{titolo}</h3>
      {children}
    </section>
  );
}
const Vuoto = ({ children }: { children: React.ReactNode }) => <p className="py-1 text-xs text-muted-foreground">{children}</p>;

/** Centro attività: cosa è in corso, cosa aspetta la tua conferma, automazioni, cronologia e registro delle operazioni. */
export function CentroAttivita({ onApri, onConversazione }: { onApri?: () => void; onConversazione: (id: string) => void }) {
  const qc = useQueryClient();
  const attivita = useAttivitaDot();
  const attesa = useDaAutorizzare();
  const automazioni = useAutomazioniDot();
  const registro = useRegistroDot();
  const [tutte, setTutte] = useState(false);
  const errore = attivita.error ?? registro.error;

  if (attivita.isLoading) return <div className="space-y-3 p-4" aria-busy>{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14 w-full" />)}</div>;
  if (errore) {
    return (
      <div className="flex flex-col items-center gap-3 p-8 text-center text-sm">
        <AlertTriangle className="h-8 w-8 text-warning" />
        <p>{errore.message}</p>
        <Button variant="outline" className="min-h-11 arioso:rounded-full" onClick={() => qc.invalidateQueries({ queryKey: KEY_ASSISTENTE })}><RefreshCw className="mr-2 h-4 w-4" />Riprova</Button>
      </div>
    );
  }

  const lista = attivita.data ?? [];
  const vive = lista.filter((a) => a.stato === "in_esecuzione" || a.stato === "in_attesa");
  const finite = lista.filter((a) => !vive.includes(a));
  const ferma = async (a: Attivita) => {
    if (!(await fermaAttivita(a.id))) toast.info("L'attività era già conclusa");
    qc.invalidateQueries({ queryKey: [...KEY_ASSISTENTE, "attivita"] });
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4">
      <Sezione titolo="In corso e programmate" icona={<ListChecks className="h-4 w-4" />}>
        {vive.length === 0 && <Vuoto>Nessuna attività in corso.</Vuoto>}
        {vive.map((a) => <Riga key={a.id} a={a} onConversazione={onConversazione} azione={<Button size="sm" variant="outline" className="min-h-11 shrink-0 arioso:rounded-full" onClick={() => void ferma(a)}><Square className="mr-2 h-3 w-3 fill-current" />Ferma</Button>} />)}
      </Sezione>

      <Sezione titolo="Aspettano la tua conferma" icona={<ShieldCheck className="h-4 w-4" />}>
        {!attesa.data?.length && <Vuoto>Nessuna azione in attesa.</Vuoto>}
        {(attesa.data ?? []).slice(0, 10).map(({ proposta: p, conversazione_id, created_at }) => (
          <button key={p.id} type="button" onClick={() => onConversazione(conversazione_id)} className="flex min-h-11 w-full items-center gap-3 rounded-lg border border-border px-3 py-2 text-left transition-colors duration-150 hover:bg-muted/50">
            <span className="min-w-0 flex-1"><span className="block truncate text-sm">{oggetto(p.dati as Record<string, unknown>) ?? NOME_AZIONE[p.tipo]}</span><span className="text-xs text-muted-foreground">{NOME_AZIONE[p.tipo]} · {quando(created_at)}</span></span>
            <StatusBadge tone="warning" label={p.stato === "incerta" ? "Da verificare" : "Da confermare"} />
          </button>
        ))}
      </Sezione>

      <Sezione titolo="Automazioni" icona={<CalendarClock className="h-4 w-4" />}>
        {automazioni.isError && <Vuoto>{(automazioni.error as Error).message}</Vuoto>}
        {(automazioni.data ?? []).map((a) => {
          const def = AUTOMAZIONI.find((x) => x.tipo === a.tipo)!;
          return (
            <label key={a.tipo} className="flex min-h-11 items-center gap-3 rounded-lg border border-border px-3 py-2">
              <span className="min-w-0 flex-1"><span className="block text-sm">{def.nome}</span><span className="text-xs tabular-nums text-muted-foreground">{a.attiva ? `Alle ${a.ora}${a.giorni.length < 7 ? `, ${a.giorni.length} giorni a settimana` : ", ogni giorno"}` : "Sospesa"}</span></span>
              <label className="flex h-11 items-center"><Switch checked={a.attiva} aria-label={`${a.attiva ? "Sospendi" : "Attiva"} ${def.nome}`} onCheckedChange={(attiva) => automazioni.salva.mutate({ ...a, attiva }, { onError: (e) => toast.error((e as Error).message) })} /></label>
            </label>
          );
        })}
        <Link to="/impostazioni#assistente" onClick={onApri} className="inline-flex min-h-11 items-center gap-2 text-xs font-medium text-primary underline-offset-2 hover:underline"><Settings2 className="h-4 w-4" />Orari, contenuti e permessi</Link>
      </Sezione>

      <Sezione titolo="Cronologia" icona={<History className="h-4 w-4" />}>
        {finite.length === 0 && <Vuoto>Le attività svolte compariranno qui.</Vuoto>}
        {finite.slice(0, tutte ? 60 : 8).map((a) => <Riga key={a.id} a={a} onConversazione={onConversazione} />)}
        {finite.length > 8 && !tutte && <Button variant="ghost" className="min-h-11 w-full arioso:rounded-full" onClick={() => setTutte(true)}>Mostra tutte</Button>}
      </Sezione>

      <Sezione titolo="Registro operazioni" icona={<ScrollText className="h-4 w-4" />}>
        {!registro.data?.length && <Vuoto>Nessuna operazione eseguita.</Vuoto>}
        {(registro.data ?? []).slice(0, tutte ? 60 : 8).map((r) => {
          const link = typeof r.esito?.link === "string" && r.esito.link.startsWith("/") ? r.esito.link : null;
          const testo = <><span className="block truncate text-sm">{NOME_AZIONE[r.tipo] ?? r.tipo}{oggetto(r.dati) ? ` · ${oggetto(r.dati)}` : ""}</span><span className="block text-xs text-muted-foreground">{quando(r.created_at)}{r.automatica ? " · automatica" : " · confermata da te"}{r.errore ? ` · ${r.errore}` : ""}</span></>;
          return (
            <div key={r.id} className="flex min-h-11 items-center gap-3 rounded-lg border border-border px-3 py-2">
              {link ? <Link to={link} onClick={onApri} className="flex min-h-11 min-w-0 flex-1 flex-col justify-center underline-offset-2 hover:underline">{testo}</Link> : <div className="min-w-0 flex-1">{testo}</div>}
              <StatusBadge tone={TONO_AZIONE[r.stato] ?? "neutral"} label={r.stato === "in_esecuzione" ? "In corso" : ETICHETTA_STATO[r.stato as StatoProposta] ?? r.stato} />
            </div>
          );
        })}
      </Sezione>
    </div>
  );
}

function Riga({ a, azione, onConversazione }: { a: Attivita; azione?: React.ReactNode; onConversazione: (id: string) => void }) {
  const s = STATO[a.stato];
  const dettagli = [
    a.tipo === "automazione" ? "Automazione" : "Chat",
    quando(a.stato === "in_attesa" && a.tentativi > 0 ? a.prossimo_tentativo : a.created_at),
    a.tentativi > 1 ? `tentativo ${a.tentativi} di 5` : null,
    a.esito?.notifica ? NOTIFICA[a.esito.notifica] : null,
  ].filter(Boolean).join(" · ");
  return (
    <div className="rounded-lg border border-border px-3 py-2">
      <div className="flex min-h-11 items-center gap-3">
        {a.conversazione_id ? (
          <button type="button" onClick={() => onConversazione(a.conversazione_id!)} className="min-h-11 min-w-0 flex-1 text-left underline-offset-2 hover:underline"><span className="block truncate text-sm">{a.titolo}</span><span className="block text-xs text-muted-foreground">{dettagli}</span></button>
        ) : <div className="min-w-0 flex-1"><span className="block truncate text-sm">{a.titolo}</span><span className="block text-xs text-muted-foreground">{dettagli}</span></div>}
        <StatusBadge tone={s.tono} label={a.stato === "in_attesa" && a.tentativi > 0 ? "Riproverà" : s.testo} />
        {azione}
      </div>
      {a.esito?.testo && <p className="whitespace-pre-line break-words pb-1 text-xs text-muted-foreground">{a.esito.testo}</p>}
      {a.errore && a.stato !== "annullata" && <p className="break-words pb-1 text-xs text-destructive">{a.errore}</p>}
      {a.stato !== "in_esecuzione" && a.passi?.length > 0 && <PassiDot passi={a.passi} />}
    </div>
  );
}
