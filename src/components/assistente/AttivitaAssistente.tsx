import { Link } from "react-router-dom";
import { AlertTriangle, Bell, CheckCircle2, FileWarning, Inbox, Link2, Mail, Reply, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePromemoria } from "@/hooks/usePromemoria";
import { useRiepilogoMailAssistente, useScaduteAssistente, type VoceMail } from "@/hooks/useAssistente";
import { AGENTE_EMAIL_URL } from "@/lib/agenteEmail";
import { formatEuro } from "@/lib/format";

const data = (iso: string) => new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "short", timeZone: "Europe/Rome" });

function Sezione({ titolo, icona, conteggio, children }: { titolo: string; icona: React.ReactNode; conteggio: number; children: React.ReactNode }) {
  if (!conteggio) return null;
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <span className="text-muted-foreground">{icona}</span>
        {titolo}
        <span className="ml-auto text-xs font-normal tabular-nums text-muted-foreground">{conteggio}</span>
      </h3>
      <ul className="space-y-1">{children}</ul>
    </section>
  );
}

function Riga({ to, titolo, sotto, onApri, azione }: { to: string; titolo: string; sotto?: string | null; onApri?: () => void; azione?: { label: string; onClick: () => void } }) {
  return (
    <li className="flex items-center gap-2 rounded-lg hover:bg-muted/50">
      <Link to={to} onClick={onApri} className="flex min-h-11 min-w-0 flex-1 flex-col justify-center px-2 py-1">
        <span className="truncate text-sm">{titolo}</span>
        {sotto && <span className="truncate text-xs text-muted-foreground">{sotto}</span>}
      </Link>
      {azione && (
        <Button size="sm" variant="ghost" className="min-h-11 shrink-0 text-primary arioso:rounded-full" onClick={azione.onClick}>{azione.label}</Button>
      )}
    </li>
  );
}

const sottoMail = (v: VoceMail) => [v.mittente, v.cliente ?? v.mandante, v.motivo, data(v.ricevuta)].filter(Boolean).join(" · ");

/**
 * "Attività da completare": numeri reali da mail (servizio agente email),
 * promemoria e scadenziario. Ogni voce apre dove si agisce o chiede all'assistente.
 */
export function AttivitaAssistente({ onApri, onChiedi }: { onApri?: () => void; onChiedi: (testo: string) => void }) {
  const mail = useRiepilogoMailAssistente(true);
  const scadute = useScaduteAssistente(true);
  const { data: promemoria = [], isLoading: caricaProm } = usePromemoria();
  const fine = new Date();
  fine.setHours(23, 59, 59, 999);
  const promOggi = promemoria.filter((p) => p.stato === "da_fare" && new Date(p.data_promemoria) <= fine).slice(0, 10);
  const m = mail.data;
  const caricamento = (mail.isLoading && !!AGENTE_EMAIL_URL) || caricaProm || scadute.isLoading;
  const totale = (m ? m.conteggi.importanti + m.conteggi.daRispondere + m.conteggi.confermeDaAbbinare + m.conteggi.ordiniConDifferenze + m.conteggi.daVerificare : 0) + promOggi.length + (scadute.data?.length ?? 0);

  if (caricamento) {
    return (
      <div className="space-y-4 p-4" aria-busy>
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4">
      {mail.isError && (
        <div className="flex items-start gap-2 rounded-lg border border-border p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <div className="min-w-0 flex-1 space-y-2">
            <p>Mail non disponibili: {(mail.error as Error)?.message ?? "servizio non raggiungibile"}.</p>
            <Button size="sm" variant="outline" className="min-h-11 arioso:rounded-full" onClick={() => mail.refetch()}><RefreshCw className="mr-2 h-4 w-4" />Riprova</Button>
          </div>
        </div>
      )}

      {totale === 0 && !mail.isError && (
        <div className="flex flex-col items-center gap-2 py-12 text-center">
          <CheckCircle2 className="h-8 w-8 text-muted-foreground" />
          <p className="text-sm font-medium">Niente da completare adesso</p>
          <p className="text-xs text-muted-foreground">Mail, promemoria e scadenze sono in ordine.</p>
        </div>
      )}

      <Sezione titolo="Promemoria di oggi" icona={<Bell className="h-4 w-4" />} conteggio={promOggi.length}>
        {promOggi.map((p) => (
          <Riga key={p.id} to={`/promemoria?id=${p.id}`} onApri={onApri} titolo={p.titolo} sotto={new Date(p.data_promemoria).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" })} />
        ))}
      </Sezione>

      {m && (
        <>
          <Sezione titolo="Mail a cui rispondere" icona={<Reply className="h-4 w-4" />} conteggio={m.conteggi.daRispondere}>
            {m.da_rispondere.map((v) => (
              <Riga key={v.id} to={`/mail?id=${v.id}`} onApri={onApri} titolo={v.oggetto || "(senza oggetto)"} sotto={sottoMail(v)} azione={{ label: "Rispondi", onClick: () => onChiedi(`Prepara una risposta alla mail ${v.id} ("${v.oggetto}")`) }} />
            ))}
          </Sezione>
          <Sezione titolo="Mail importanti" icona={<Mail className="h-4 w-4" />} conteggio={m.conteggi.importanti}>
            {m.importanti.map((v) => (
              <Riga key={v.id} to={`/mail?id=${v.id}`} onApri={onApri} titolo={v.oggetto || "(senza oggetto)"} sotto={sottoMail(v)} azione={{ label: "Riassumi", onClick: () => onChiedi(`Riassumi la mail ${v.id} ("${v.oggetto}") e dimmi cosa devo fare`) }} />
            ))}
          </Sezione>
          <Sezione titolo="Ordini con differenze" icona={<FileWarning className="h-4 w-4" />} conteggio={m.conteggi.ordiniConDifferenze}>
            {m.ordini_con_differenze.map((v) => (
              <Riga key={`${v.id}-${v.ordine ?? ""}`} to={`/mail?id=${v.id}`} onApri={onApri} titolo={v.ordine ? `Ordine ${v.ordine}` : v.oggetto} sotto={v.motivo} />
            ))}
          </Sezione>
          <Sezione titolo="Conferme da abbinare" icona={<Link2 className="h-4 w-4" />} conteggio={m.conteggi.confermeDaAbbinare}>
            {m.conferme_da_abbinare.map((v) => (
              <Riga key={v.id} to={`/mail?id=${v.id}`} onApri={onApri} titolo={v.oggetto || "(senza oggetto)"} sotto={sottoMail(v)} azione={{ label: "Abbina", onClick: () => onChiedi(`Trova l'ordine giusto per la conferma della mail ${v.id} e mostrami i candidati con i motivi`) }} />
            ))}
          </Sezione>
          <Sezione titolo="Mail da controllare" icona={<Inbox className="h-4 w-4" />} conteggio={m.conteggi.daVerificare}>
            {m.da_verificare.map((v) => (
              <Riga key={v.id} to={`/mail?id=${v.id}`} onApri={onApri} titolo={v.oggetto || "(senza oggetto)"} sotto={sottoMail(v)} />
            ))}
          </Sezione>
          {m.conteggi.confermeAbbinate > 0 && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-success" />Conferme abbinate nelle ultime 24 ore: <span className="tabular-nums">{m.conteggi.confermeAbbinate}</span></p>
          )}
        </>
      )}

      <Sezione titolo="Pagamenti scaduti da sollecitare" icona={<AlertTriangle className="h-4 w-4" />} conteggio={scadute.data?.length ?? 0}>
        {(scadute.data ?? []).map((s) => (
          <Riga key={s.id} to={s.cliente_id ? `/clienti/${s.cliente_id}` : "/provvigioni"} onApri={onApri} titolo={`${s.cliente_nome} · ${formatEuro(Number(s.importo))}`} sotto={`Fatt. ${s.numero_fattura} ${s.azienda_nome} · scaduta il ${data(s.data_scadenza)}`} />
        ))}
      </Sezione>
    </div>
  );
}
