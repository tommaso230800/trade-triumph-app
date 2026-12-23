import { useQuery } from "@tanstack/react-query";
import { useOrderEmailHistory } from "@/hooks/useOrderEmail";
import { BadgeEmail, StatoEmailOrdine } from "./StatoEmailOrdine";
import { statoEmail, statoTentativo, type RiepilogoEmail } from "@/lib/statiEmail";
import { FileText, Pencil, Mail, FileCheck2, ArrowUpRight, Boxes } from "lucide-react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import type { Ordine } from "@/hooks/useOrdini";
import { formatEuro } from "@/lib/format";
import { useAgenteEmailAbilitato, useFontiEmail } from "@/hooks/useAgenteEmail";
import { OrigineEmailRighe } from "@/components/agente-email/OrigineEmail";
import { DocumentiOrdine } from "@/components/ordini/DocumentiOrdine";
import { RigheOrdineDettaglio } from "@/components/ordini/RigheOrdineDettaglio";

const euro = (n: number | null | undefined) => formatEuro(Number(n ?? 0));
const dt = (iso: string | null) => iso ? new Date(iso).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" }) : "—";
const d = (iso: string | null) => iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—";
const STATUS: Record<string, string> = { in_attesa: "In attesa", spedito: "Spedito", completato: "Completato", annullato: "Annullato", stand_by: "Stand-by" };

/** Order summary opened from a notification: read through the user's own permissions. */
export function OrdineDettaglioNotifica({ ordineId, esitoEmail, onClose, onShowProforma, onEdit }: {
  esitoEmail?: RiepilogoEmail; ordineId: string | null; onClose: () => void; onShowProforma: (o: Ordine) => void; onEdit: (o: Ordine) => void;
}) {
  const q = useQuery({
    queryKey: ["ordine_dettaglio_notifica", ordineId],
    enabled: !!ordineId,
    queryFn: async () => {
      const ordine = await supabase.from("ordini").select("*, clienti(nome), aziende(nome)").eq("id", ordineId!).is("deleted_at", null).maybeSingle();
      if (ordine.error) throw ordine.error;
      return { ordine: ordine.data };
    },
  });
  const storico = useOrderEmailHistory(ordineId ?? undefined);
  const fonti = useFontiEmail("ordine_id", ordineId ? [ordineId] : []);
  const origine = fonti.data?.find((f) => f.tipo === "ordine") ?? fonti.data?.[0] ?? null;
  const { abilitato: mailAbilitata } = useAgenteEmailAbilitato();
  // Conferme arrivate per mail (anche abbinate a mano): ognuna apre la sua mail.
  const confermeDaMail = (fonti.data ?? []).filter((f, i, tutte) => f.tipo === "conferma" && f.messaggio_rif && f.messaggio_rif !== origine?.messaggio_rif && tutte.findIndex((x) => x.messaggio_rif === f.messaggio_rif) === i);
  const o = q.data?.ordine as unknown as (Ordine & { clienti?: { nome: string } | null; aziende?: { nome: string } | null }) | null | undefined;

  return (
    <Dialog open={!!ordineId} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{o ? `Ordine ${o.codice ?? ""}` : "Dettaglio ordine"}</DialogTitle>
          <DialogDescription>{o ? `${o.clienti?.nome ?? "Cliente N/D"} · ${o.aziende?.nome ?? "Azienda N/D"}` : "Apertura dalla notifica"}</DialogDescription>
        </DialogHeader>
        {q.isLoading ? (
          <div className="space-y-3"><Skeleton className="h-16 w-full" /><Skeleton className="h-24 w-full" /></div>
        ) : q.isError ? (
          <div role="alert" className="space-y-3 text-sm"><p>Ordine non caricato. Controlla la connessione.</p><Button variant="outline" onClick={() => q.refetch()}>Riprova</Button></div>
        ) : !o ? (
          <p className="text-sm text-muted-foreground">Ordine non disponibile: potrebbe essere stato eliminato oppure il tuo profilo non ha accesso.</p>
        ) : (
          <div className="space-y-6">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-xs text-muted-foreground">Totale ordine</p>
                <p className="text-3xl font-bold tracking-tight tabular-nums">{euro(o.totale)}</p>
              </div>
              <Badge variant="outline">{o.status === "in_attesa" && o.verificato_conferma ? "Verificato" : STATUS[o.status] ?? o.status}</Badge>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-xs text-muted-foreground">Data ordine</dt><dd className="tabular-nums">{d(o.data_ordine)}</dd></div>
              <div className="text-right"><dt className="text-xs text-muted-foreground">Registrato</dt><dd className="tabular-nums">{dt(o.created_at)}</dd></div>
            </dl>
            {origine && (
              <div className="grid grid-cols-2 gap-2 text-sm">
                <OrigineEmailRighe origine={origine} labelClass="text-xs text-muted-foreground" valueClass="" />
              </div>
            )}
            {mailAbilitata && confermeDaMail.length > 0 && (
              <ul className="space-y-2">
                {confermeDaMail.map((f) => (
                  <li key={f.id}>
                    <Link to={`/mail?rif=${encodeURIComponent(f.messaggio_rif!)}`} className="flex min-h-11 items-center justify-between gap-2 rounded-lg border px-3 text-sm font-medium transition-colors hover:bg-muted/50">
                      <span className="min-w-0 truncate">Mail della conferma{f.documento_nome ? ` · ${f.documento_nome}` : ""}</span>
                      <ArrowUpRight className="h-4 w-4 shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <section className="space-y-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold"><Boxes className="h-4 w-4" />Righe e pallet</h3>
              <RigheOrdineDettaglio ordineId={o.id} />
            </section>
            <section className="space-y-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold"><FileCheck2 className="h-4 w-4" />Documenti azienda</h3>
              <DocumentiOrdine ordineId={o.id} />
            </section>
            <section className="space-y-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold"><Mail className="h-4 w-4" />Invio all’azienda</h3>
              <StatoEmailOrdine esito={esitoEmail} />
              {storico.isLoading ? <Skeleton className="h-14" /> : storico.isError ?
                <Button className="min-h-11" variant="outline" onClick={() => storico.refetch()}>Storico non disponibile · Riprova</Button> :
                <ul className="space-y-2">
                  {storico.data?.map(s => (
                    <li key={s.id} className="space-y-1 rounded-xl border p-3 text-sm [overflow-wrap:anywhere]">
                      {(storico.data.length > 1 || statoEmail(esitoEmail) !== statoTentativo(s)) &&
                        <BadgeEmail stato={statoTentativo(s)} />}
                      <p>{dt(s.sent_at ?? s.created_at)}</p>
                      <p>A · {s.to_addresses.join(", ")}</p>
                      {!!s.cc_addresses.length && <p>CC · {s.cc_addresses.join(", ")}</p>}
                      {s.status === "sent" && <p className="text-xs text-muted-foreground">Accettata da Gmail</p>}
                      {!!s.failed_recipients?.length && <p className="font-semibold text-destructive">Rifiuto per {s.failed_recipients.join(", ")}</p>}
                      {s.error_message && <p>{s.error_message}</p>}
                    </li>
                  ))}
                </ul>}
            </section>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" className="h-11" onClick={() => { onShowProforma(o); onClose(); }}><FileText className="mr-2 h-4 w-4" />Proforma</Button>
              <Button variant="outline" className="h-11" onClick={() => { onEdit(o); onClose(); }}><Pencil className="mr-2 h-4 w-4" />Modifica</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
