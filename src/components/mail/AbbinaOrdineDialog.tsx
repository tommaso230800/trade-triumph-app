import { useMemo, useState } from "react";
import { Check, Search, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { OrderStatusBadge } from "@/components/ui/status-badge";
import { useAziende } from "@/hooks/useAziende";
import { useClienti } from "@/hooks/useClienti";
import { riassuntoProdotti, useAbbinaMail, useCercaOrdini, useOrdiniPerId, type OrdineCercato } from "@/hooks/useMail";
import { dataBreve, euro, type CandidatoOrdine, type MailDettaglio } from "@/lib/mail";
import { cn } from "@/lib/utils";
import { AnteprimaAllegato, RigaAllegato } from "./AllegatoMail";
import { TestoMail } from "./TestoMail";

type Scheda = "ordini" | "mail" | "pdf";

function SchedaOrdine({ o, c, scelto, collegato, onScegli }: { o: OrdineCercato | null; c?: CandidatoOrdine; scelto: boolean; collegato: boolean; onScegli: () => void }) {
  const codice = o?.codice ?? c?.codice ?? "Ordine";
  return (
    <button
      type="button"
      onClick={onScegli}
      aria-pressed={scelto}
      className={cn(
        "w-full min-w-0 space-y-1 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        scelto ? "border-primary bg-primary/5" : "hover:bg-muted/50",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0">
          <span className="flex items-center gap-2 text-sm font-semibold">
            <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-full border", scelto && "border-primary bg-primary text-primary-foreground")} aria-hidden>
              {scelto && <Check className="h-3 w-3" />}
            </span>
            <span className="truncate">{codice}</span>
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {dataBreve(o?.data_ordine ?? c?.data)} · {o?.aziende?.nome ?? "Mandante N/D"} · {o?.clienti?.nome ?? "Cliente N/D"}
          </span>
        </span>
        <span className="shrink-0 text-right text-sm font-semibold tabular-nums">{euro(o?.totale ?? c?.totale)}</span>
      </div>
      <p className="break-words text-xs text-muted-foreground">{o ? riassuntoProdotti(o) : (c?.prodotti ?? "")}</p>
      {(c?.motivi?.length || c?.differenze?.length || collegato || o) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
          {o && <OrderStatusBadge status={o.status} />}
          {collegato && <span className="text-xs font-medium text-success">Collegato ora</span>}
        </div>
      )}
      {!!c?.motivi?.length && <p className="break-words text-xs">{c.motivi.join(" · ")}</p>}
      {!!c?.differenze?.length && <p className="break-words text-xs text-warning">{c.differenze.join(" · ")}</p>}
    </button>
  );
}

/**
 * "Abbina a un ordine": a schermo intero su iPhone, con tre schede (ordini, testo, PDF)
 * che non perdono la scelta fatta. In alto i suggerimenti del bot con i motivi concreti,
 * sotto la ricerca fra tutti gli ordini visibili. Conferma o lascia da abbinare.
 */
export function AbbinaOrdineDialog({ mail, open, onOpenChange }: { mail: MailDettaglio; open: boolean; onOpenChange: (v: boolean) => void }) {
  const [scheda, setScheda] = useState<Scheda>("ordini");
  const [scelto, setScelto] = useState<string | null>(null);
  const [allegato, setAllegato] = useState<number | null>(mail.allegati.find((a) => a.tipo === "conferma" || a.tipo === "proforma")?.indice ?? mail.allegati[0]?.indice ?? null);
  const [mandante, setMandante] = useState(mail.mandante?.id ?? "");
  const [cliente, setCliente] = useState(mail.cliente?.id ?? "");
  const [cerca, setCerca] = useState({ q: "", dal: "", al: "", min: "", max: "" });
  const aziende = useAziende();
  const clienti = useClienti();
  const abbina = useAbbinaMail();

  // Suggerimenti: candidati delle azioni della mail, il migliore per ordine.
  const candidati = useMemo(() => {
    const m = new Map<string, CandidatoOrdine>();
    for (const a of mail.azioni) for (const c of a.candidati ?? []) if (!m.has(c.id) || (m.get(c.id)!.punteggio < c.punteggio)) m.set(c.id, c);
    return [...m.values()].sort((a, b) => b.punteggio - a.punteggio).slice(0, 6);
  }, [mail.azioni]);
  const collegati = new Set(mail.collegamenti.filter((c) => c.tipo === "ordine").map((c) => c.id));
  const suggeriti = useOrdiniPerId([...candidati.map((c) => c.id), ...collegati]);
  const perId = new Map((suggeriti.data ?? []).map((o) => [o.id, o]));
  const filtri = { ...cerca, mandante, cliente };
  const ricerca = useCercaOrdini(filtri, open && scheda === "ordini");
  const altri = (ricerca.data ?? []).filter((o) => !candidati.some((c) => c.id === o.id));
  const sceltoOrdine = scelto ? (perId.get(scelto) ?? ricerca.data?.find((o) => o.id === scelto) ?? null) : null;
  const sceltoCodice = sceltoOrdine?.codice ?? candidati.find((c) => c.id === scelto)?.codice ?? null;
  const allegatoAperto = mail.allegati.find((a) => a.indice === allegato) ?? null;

  const conferma = (ordine: string | null) =>
    abbina.mutate(
      { id: mail.id, ordine_id: ordine, ...(ordine ? {} : { mandante_id: mandante || null, cliente_id: cliente || null }) },
      { onSuccess: () => onOpenChange(false) },
    );

  const opzAziende = (aziende.data ?? []).map((a) => ({ value: a.id, label: a.nome }));
  const opzClienti = (clienti.data ?? []).map((c) => ({ value: c.id, label: c.nome, searchTerms: [c.azienda ?? ""] }));

  return (
    <Dialog open={open} onOpenChange={(v) => !abbina.isPending && onOpenChange(v)}>
      <DialogContent className="inset-0 left-0 top-0 flex h-[100dvh] max-h-none w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none p-0 sm:left-1/2 sm:top-1/2 sm:h-[min(92dvh,900px)] sm:w-[calc(100vw-2rem)] sm:max-w-3xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl">
        <DialogHeader className="shrink-0 space-y-1 border-b px-4 pb-3 pr-14 pt-[max(1rem,env(safe-area-inset-top))] text-left sm:px-6 sm:pt-6">
          <DialogTitle className="text-base font-semibold">Abbina a un ordine</DialogTitle>
          <DialogDescription className="truncate text-xs">{mail.oggetto} · {mail.mittente ?? "mittente N/D"}</DialogDescription>
          <div role="tablist" aria-label="Contenuto" className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
            {([["ordini", "Ordini"], ["mail", "Mail"], ["pdf", `Allegati${mail.allegati.length ? ` (${mail.allegati.length})` : ""}`]] as [Scheda, string][]).map(([k, t]) => (
              <button
                key={k}
                role="tab"
                type="button"
                aria-selected={scheda === k}
                onClick={() => setScheda(k)}
                className={cn("min-h-11 rounded-md text-sm font-medium transition-colors", scheda === k ? "bg-background text-foreground shadow-sm" : "text-muted-foreground")}
              >
                {t}
              </button>
            ))}
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          {scheda === "ordini" && (
            <div className="space-y-6">
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Mandante e cliente</h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <SearchableSelect options={opzAziende} value={mandante} onValueChange={setMandante} placeholder="Mandante" searchPlaceholder="Cerca mandante…" className="h-11" />
                  <SearchableSelect options={opzClienti} value={cliente} onValueChange={setCliente} placeholder="Cliente" searchPlaceholder="Cerca cliente…" className="h-11" />
                </div>
                {(mandante || cliente) && (
                  <Button variant="ghost" size="sm" className="h-11 gap-1 px-2" onClick={() => { setMandante(""); setCliente(""); }}>
                    <X className="h-4 w-4" />Cerca fra tutte le mandanti e i clienti
                  </Button>
                )}
              </section>

              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Suggeriti dal bot</h3>
                {!candidati.length ? (
                  <p className="text-sm text-muted-foreground">Nessun ordine compatibile trovato dal bot: cercalo qui sotto.</p>
                ) : suggeriti.isLoading ? (
                  <Skeleton className="h-24 w-full rounded-lg" />
                ) : (
                  <ul className="space-y-2">
                    {candidati.map((c) => (
                      <li key={c.id}><SchedaOrdine o={perId.get(c.id) ?? null} c={c} scelto={scelto === c.id} collegato={collegati.has(c.id)} onScegli={() => setScelto(c.id)} /></li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Cerca fra tutti gli ordini</h3>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                  <Input value={cerca.q} onChange={(e) => setCerca({ ...cerca, q: e.target.value })} placeholder="Numero ordine, cliente o mandante" className="h-11 pl-9" inputMode="search" aria-label="Cerca ordini" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1"><Label htmlFor="ab-dal" className="text-xs text-muted-foreground">Dal</Label><Input id="ab-dal" type="date" value={cerca.dal} onChange={(e) => setCerca({ ...cerca, dal: e.target.value })} className="h-11" /></div>
                  <div className="space-y-1"><Label htmlFor="ab-al" className="text-xs text-muted-foreground">Al</Label><Input id="ab-al" type="date" value={cerca.al} onChange={(e) => setCerca({ ...cerca, al: e.target.value })} className="h-11" /></div>
                  <div className="space-y-1"><Label htmlFor="ab-min" className="text-xs text-muted-foreground">Importo da €</Label><Input id="ab-min" inputMode="decimal" value={cerca.min} onChange={(e) => setCerca({ ...cerca, min: e.target.value })} className="h-11 text-right tabular-nums" /></div>
                  <div className="space-y-1"><Label htmlFor="ab-max" className="text-xs text-muted-foreground">Importo a €</Label><Input id="ab-max" inputMode="decimal" value={cerca.max} onChange={(e) => setCerca({ ...cerca, max: e.target.value })} className="h-11 text-right tabular-nums" /></div>
                </div>
                {ricerca.isLoading ? (
                  <div className="space-y-2"><Skeleton className="h-20 w-full rounded-lg" /><Skeleton className="h-20 w-full rounded-lg" /></div>
                ) : ricerca.isError ? (
                  <div role="alert" className="space-y-2 text-sm"><p>{(ricerca.error as Error).message}</p><Button variant="outline" className="h-11" onClick={() => ricerca.refetch()}>Riprova</Button></div>
                ) : !altri.length ? (
                  <p className="text-sm text-muted-foreground">Nessun altro ordine con questi filtri.</p>
                ) : (
                  <ul className="space-y-2">
                    {altri.map((o) => (
                      <li key={o.id}><SchedaOrdine o={o} scelto={scelto === o.id} collegato={collegati.has(o.id)} onScegli={() => setScelto(o.id)} /></li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}

          {scheda === "mail" && (mail.testo ? <TestoMail testo={mail.testo} /> : <p className="text-sm text-muted-foreground">Testo della mail non più disponibile.</p>)}

          {scheda === "pdf" && (
            <div className="space-y-4">
              {!mail.allegati.length ? (
                <p className="text-sm text-muted-foreground">Nessun allegato in questa mail.</p>
              ) : (
                <ul className="space-y-2">
                  {mail.allegati.map((a) => <li key={a.indice}><RigaAllegato a={a} attivo={a.indice === allegato} onApri={() => setAllegato(a.indice)} /></li>)}
                </ul>
              )}
              {allegatoAperto && <AnteprimaAllegato key={allegatoAperto.indice} mailId={mail.id} a={allegatoAperto} />}
            </div>
          )}
        </div>

        <div className="shrink-0 space-y-2 border-t bg-background px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
          <p className="truncate text-xs text-muted-foreground" aria-live="polite">
            {scelto ? `Scelto: ${sceltoCodice ?? "ordine"}${sceltoOrdine ? ` · ${sceltoOrdine.clienti?.nome ?? ""} · ${euro(sceltoOrdine.totale)}` : ""}` : "Scegli un ordine dall'elenco"}
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
            <Button className="h-11" disabled={!scelto || abbina.isPending} onClick={() => conferma(scelto)}>
              {abbina.isPending ? "Salvataggio…" : "Conferma abbinamento"}
            </Button>
            <Button variant="outline" className="h-11" disabled={abbina.isPending} onClick={() => conferma(null)}>Lascia da abbinare</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
