import { ConfrontoMail } from "./ConfrontoMail";
import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowLeft, ArrowUpRight, EyeOff, Link2, Paperclip, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { CorreggiDialog } from "@/components/agente-email/CorreggiDialog";
import { useCorreggiMail, useDettaglioMail, useIgnoraMail, useRiprovaMail, useVistoMail } from "@/hooks/useMail";
import { quando, type VoceCoda } from "@/lib/agenteEmail";
import { ETICHETTA_CATEGORIA, STATO_MAIL, type MailDettaglio, type PropostaAi } from "@/lib/mail";
import { AbbinaOrdineDialog } from "./AbbinaOrdineDialog";
import { AnteprimaAllegato, RigaAllegato } from "./AllegatoMail";
import { TestoMail } from "./TestoMail";

/** Voce per la finestra "Correggi" già usata nella coda dell'agente (cliente, mandante, prodotti). */
function voceDa(m: MailDettaglio): VoceCoda {
  const pendente = m.azioni.find((a) => a.abbinare.length) ?? m.azioni.find((a) => a.da_verificare && !a.visto) ?? null;
  return {
    chiave: pendente?.chiave ?? null,
    tipo: "messaggio",
    titolo: m.oggetto,
    dove: null,
    stato: "in_coda",
    da_verificare: m.azione?.motivo ?? null,
    correggibile: ["mandante", "cliente", "categoria"],
    candidati: null,
    abbinare: pendente?.abbinare ?? [],
    errore: null,
    risultato: null,
    lotto: m.prova ? "prova" : null,
    creato_at: m.ricevuta,
    messaggio_id: m.id,
    casella: m.casella,
    mittente: m.mittente,
    oggetto: m.oggetto,
    ricevuta: m.ricevuta,
    categoria: null,
    mandante: m.mandante,
    grossista: m.cliente,
    correzioni: m.correzioni,
  };
}

function Riga({ etichetta, children }: { etichetta: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-xs text-muted-foreground">{etichetta}</dt>
      <dd className="min-w-0 break-words text-sm">{children}</dd>
    </>
  );
}

/** Da dove viene la citazione: oggetto, testo o nome dell'allegato. */
function fonteCitazione(m: MailDettaglio, fonte: string): string {
  if (fonte === "oggetto") return "oggetto della mail";
  if (fonte === "testo") return "testo della mail";
  const n = /^allegato:(\d+)$/.exec(fonte);
  return (n && m.allegati.find((a) => a.indice === Number(n[1]))?.nome) || "allegato";
}

/** Proposta dell'AI per un campo che le regole non hanno riconosciuto: si usa solo se la confermi. */
function Proposta({ m, p, occupato, onUsa }: { m: MailDettaglio; p: PropostaAi; occupato: boolean; onUsa: () => void }) {
  return (
    <div className="mt-2 space-y-2 rounded-lg bg-muted/50 p-3">
      <p className="text-xs text-muted-foreground">Proposta dell'AI: <span className="font-medium text-foreground">{p.nome}</span></p>
      <p className="break-words border-l-2 pl-2 text-xs text-muted-foreground">«{p.citazione}» · {fonteCitazione(m, p.fonte)}</p>
      <Button size="sm" variant="outline" className="h-11" disabled={occupato} onClick={onUsa}>Usa {p.nome}</Button>
    </div>
  );
}

export function MailDettaglioVista({ id, onIndietro }: { id: string; onIndietro: () => void }) {
  const q = useDettaglioMail(id);
  const riprova = useRiprovaMail();
  const visto = useVistoMail();
  const correggiMail = useCorreggiMail();
  const ignoraMail = useIgnoraMail();
  const [abbina, setAbbina] = useState(false);
  const [correggi, setCorreggi] = useState(false);
  const [allegato, setAllegato] = useState<number | null>(null);

  const indietro = (
    <Button variant="ghost" className="h-11 gap-2 px-2 lg:hidden" onClick={onIndietro}>
      <ArrowLeft className="h-4 w-4" />Tutte le mail
    </Button>
  );

  if (q.isLoading) {
    return (
      <div className="space-y-4">
        {indietro}
        <Skeleton className="h-6 w-3/4" />
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
    );
  }
  if (q.isError || !q.data) {
    return (
      <div className="space-y-4">
        {indietro}
        <div role="alert" className="space-y-3 rounded-xl border bg-card p-4 sm:p-6">
          <p className="text-sm">{(q.error as Error | null)?.message ?? "Mail non trovata"}</p>
          <Button variant="outline" className="h-11 gap-2" onClick={() => q.refetch()}><RefreshCw className="h-4 w-4" />Riprova</Button>
        </div>
      </div>
    );
  }

  const m = q.data;
  const s = STATO_MAIL[m.stato];
  const occupato = riprova.isPending || visto.isPending || correggiMail.isPending || ignoraMail.isPending;
  const ignorata = m.stato === "ignorata";
  const ignora = (si: boolean) =>
    ignoraMail.mutate({ id: m.id, ignora: si }, {
      onSuccess: () => (si ? toast.success("Mail ignorata", { action: { label: "Annulla", onClick: () => ignora(false) } }) : toast.success("Mail ripristinata")),
    });
  const ai = m.analisi?.ai ?? null;
  const propostaMandante = !m.mandante && m.correzioni.mandante_id === undefined ? (ai?.mandante ?? null) : null;
  const propostaCliente = !m.cliente && m.correzioni.cliente_id === undefined ? (ai?.cliente ?? null) : null;
  const eConferma = m.categorie.includes("conferma");
  const ordineCollegato = m.collegamenti.find((c) => c.tipo === "ordine");
  const allegatoAperto = m.allegati.find((a) => a.indice === allegato) ?? null;
  // Gli allegati illeggibili hanno già il loro avviso nella sezione Allegati.
  const dubbi = m.dubbi.filter((d) => !m.allegati.some((a) => d.startsWith(`${a.nome}:`)));

  const pulsante = () => {
    const a = m.azione;
    if (!a) return null;
    switch (a.codice) {
      case "riprova":
        return <Button className="h-11 w-full sm:w-auto" disabled={occupato} onClick={() => riprova.mutate({ id: m.id })}>{riprova.isPending ? "Rielaboro…" : "Riprova"}</Button>;
      case "abbina_ordine":
        return <Button className="h-11 w-full gap-2 sm:w-auto" onClick={() => setAbbina(true)}><Link2 className="h-4 w-4" />Abbina a un ordine</Button>;
      case "completa_bozza":
        return a.link ? <Button asChild className="h-11 w-full gap-2 sm:w-auto"><Link to={a.link}>Completa bozza<ArrowUpRight className="h-4 w-4" /></Link></Button> : null;
      case "controlla":
      case "verifica":
        return (
          <div className="flex flex-col gap-2 sm:flex-row">
            {ordineCollegato && !m.prova && <Button asChild variant="outline"><Link to={"/lavoro/consegne?ordine="+ordineCollegato.id+"&mail="+encodeURIComponent(m.id)}>Verifica consegna</Link></Button>}
            {ordineCollegato && <Button asChild variant="outline" className="h-11 gap-2"><Link to={ordineCollegato.link}>Apri ordine<ArrowUpRight className="h-4 w-4" /></Link></Button>}
            <Button className="h-11" disabled={occupato} onClick={() => visto.mutate({ id: m.id })}>Ho controllato</Button>
          </div>
        );
      default:
        return <Button className="h-11 w-full sm:w-auto" onClick={() => setCorreggi(true)}>{a.etichetta}</Button>;
    }
  };

  return (
    <div className="min-w-0 space-y-6">
      <div className="space-y-2">
        {indietro}
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={s.tone} label={s.label} />
          <span className="text-xs text-muted-foreground">{m.categorie.map((c) => ETICHETTA_CATEGORIA[c]).join(" · ")}</span>
          {m.prova && <span className="text-xs text-muted-foreground">· prova</span>}
        </div>
        <h2 className="break-words text-base font-semibold">{m.oggetto}</h2>
        <p className="break-words text-xs text-muted-foreground tabular-nums">{quando(m.ricevuta)} · {m.casella}</p>
      </div>

      {ignorata && (
        <section className="flex flex-col items-start gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6" aria-label="Mail ignorata">
          <p className="text-sm text-muted-foreground">Ignorata: non compare nelle code e non va abbinata a niente.</p>
          <Button variant="outline" className="h-11 shrink-0" disabled={occupato} onClick={() => ignora(false)}>Ripristina</Button>
        </section>
      )}

      {m.azione && (
        <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-6" aria-label="Cosa serve">
          <div className="flex items-start gap-2">
            <AlertTriangle className={m.stato === "errore" ? "mt-0.5 h-4 w-4 shrink-0 text-destructive" : "mt-0.5 h-4 w-4 shrink-0 text-warning"} aria-hidden />
            <p className="min-w-0 break-words text-sm">{m.azione.motivo ?? m.azione.etichetta}</p>
          </div>
          {pulsante()}
        </section>
      )}

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Cosa ha capito il bot</h3>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-xl border bg-card p-4 sm:p-6">
          <Riga etichetta="Mittente">{m.mittente ?? "N/D"}</Riga>
          {m.inoltrata_da && <Riga etichetta="Inoltrata da">{m.inoltrata_da}</Riga>}
          <Riga etichetta="Mandante">
            {m.mandante?.nome ?? <span className="text-warning">Non riconosciuta</span>}
            {propostaMandante && <Proposta m={m} p={propostaMandante} occupato={occupato} onUsa={() => correggiMail.mutate({ id: m.id, mandante_id: propostaMandante.id })} />}
          </Riga>
          <Riga etichetta="Cliente">
            {m.cliente?.nome ?? <span className="text-warning">Non riconosciuto</span>}
            {propostaCliente && <Proposta m={m} p={propostaCliente} occupato={occupato} onUsa={() => correggiMail.mutate({ id: m.id, cliente_id: propostaCliente.id })} />}
          </Riga>
          {m.analisi?.ruoli?.consegna && m.analisi.ruoli.consegna !== m.cliente?.nome && <Riga etichetta="Consegna a">{m.analisi.ruoli.consegna}</Riga>}
          {m.analisi?.scadenza && (
            <Riga etichetta="Scadenza">
              {m.analisi.scadenza.etichetta}
              {ai?.scadenza && <span className="block break-words text-xs text-muted-foreground">Letta con l'AI da «{ai.scadenza.citazione}»</span>}
            </Riga>
          )}
          {m.allegati.filter((a) => a.numero || a.riferimentoOrdine || a.riferimentoAmg).map((a) => (
            <Riga key={a.indice} etichetta={a.tipo === "conferma" ? "Conferma" : a.tipo === "proforma" ? "Proforma" : "Documento"}>
              {[a.numero ? `n. ${a.numero}` : null, a.riferimentoOrdine ? `rif. cliente ${a.riferimentoOrdine}` : null, a.riferimentoAmg ? `ordine AMG ${a.riferimentoAmg}` : null].filter(Boolean).join(" · ")}
            </Riga>
          ))}
        </dl>
        {dubbi.length > 0 && (
          <ul className="space-y-1">
            {dubbi.map((d) => <li key={d} className="break-words text-xs text-warning">{d}</li>)}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          {m.stato !== "errore" && (
            <Button variant="ghost" size="sm" className="h-11 px-2" onClick={() => setCorreggi(true)}>Correggi mandante o cliente</Button>
          )}
          {!ignorata && (
            <Button variant="ghost" size="sm" className="h-11 gap-2 px-2 text-muted-foreground" disabled={occupato} onClick={() => ignora(true)}>
              <EyeOff className="h-4 w-4" />Ignora: non riguarda il lavoro
            </Button>
          )}
        </div>
      </section>

      {eConferma && <ConfrontoMail mail={m} />}
      {(m.collegamenti.length > 0 || eConferma) && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Nel CRM</h3>
          {m.collegamenti.length > 0 ? (
            <ul className="space-y-2">
              {m.collegamenti.map((c) => (
                <li key={`${c.tipo}-${c.id}`}>
                  <Link to={c.link} className="flex min-h-11 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm transition-colors hover:bg-muted/50">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{c.etichetta}</span>
                      {c.nota && <span className="block break-words text-xs text-muted-foreground">{c.nota}</span>}
                    </span>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nessun ordine collegato.</p>
          )}
          {eConferma && m.azione?.codice !== "abbina_ordine" && (
            <Button variant="outline" className="h-11 w-full gap-2 sm:w-auto" onClick={() => setAbbina(true)}>
              <Link2 className="h-4 w-4" />{ordineCollegato ? "Cambia ordine" : "Abbina a un ordine"}
            </Button>
          )}
        </section>
      )}

      {m.allegati.length > 0 && (
        <section className="space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><Paperclip className="h-4 w-4 text-muted-foreground" aria-hidden />Allegati</h3>
          <ul className="space-y-2">{m.allegati.map((a) => <li key={a.indice}><RigaAllegato a={a} onApri={() => setAllegato(a.indice)} /></li>)}</ul>
        </section>
      )}

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Testo</h3>
        {m.destinatari && <p className="break-words text-xs text-muted-foreground">A: {[...m.destinatari.a, ...m.destinatari.cc].join(", ") || "N/D"}</p>}
        {m.testo ? <TestoMail testo={m.testo} /> : <p className="text-sm text-muted-foreground">Testo della mail non più disponibile.</p>}
      </section>

      {abbina && <AbbinaOrdineDialog mail={m} open={abbina} onOpenChange={setAbbina} />}
      {correggi && <CorreggiDialog voce={voceDa(m)} onClose={() => setCorreggi(false)} />}
      <Dialog open={!!allegatoAperto} onOpenChange={(v) => !v && setAllegato(null)}>
        <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="truncate pr-8">{allegatoAperto?.nome}</DialogTitle>
            <DialogDescription>Allegato della mail</DialogDescription>
          </DialogHeader>
          {allegatoAperto && <AnteprimaAllegato key={allegatoAperto.indice} mailId={m.id} a={allegatoAperto} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
