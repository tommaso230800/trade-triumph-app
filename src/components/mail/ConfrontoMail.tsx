import { chiediAssistente } from "@/lib/assistente";
import { Button } from "@/components/ui/button";
import { CircleCheck, CircleAlert, Sparkles } from "lucide-react";
import { formatEuro } from "@/lib/format";
import type { MailDettaglio } from "@/lib/mail";
import { classificaConferma, preparaConfrontoMail } from "../../../supabase/functions/_shared/assistenteConferme";

export function ConfrontoMail({ mail }: { mail: MailDettaglio }) {
  const { documento, candidati, col, avvisi, multiplo } = preparaConfrontoMail(mail);
  const esito = classificaConferma({ documento, candidati: [...candidati.values()], collegato: col, avvisi });
  const ok = !!col && esito.categoria === "verificata";
  const Icon = ok ? CircleCheck : CircleAlert;
  const titolo = ok ? "Confronto superato" : col || multiplo ? "Da verificare" :
    candidati.size ? "Da abbinare" : "Nessun ordine collegato";
  const motivi = !col && !candidati.size
    ? [...avvisi, "Scegli un ordine per confrontare la conferma con il CRM."]
    : esito.criteri;
  const ordine = col ? candidati.get(col.id) : candidati.size === 1 ? esito.candidati[0] : null;
  return <section aria-label="Confronto conferma" className="space-y-2 rounded-2xl border bg-card p-4 text-sm [overflow-wrap:anywhere]">
    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">DOT AMG · Confronto conferma</p>
    <h3 className="flex items-center gap-2 text-base font-semibold">
      <Icon aria-hidden className={ok ? "size-5 text-success" : "size-5 text-warning"} />{titolo}
    </h3>
    <div className="flex flex-wrap justify-between gap-2 rounded-xl bg-muted p-3 tabular-nums">
      <div>Imponibile PDF<strong className="block">{formatEuro(documento.imponibile)}</strong></div>
      {ordine && <div>{col ? "Ordine" : "Proposta"} {ordine.codice ?? "N/D"}<strong className="block">{formatEuro(ordine.totale)}</strong></div>}
    </div>
    <ul className="list-disc space-y-1 pl-4">
      {[...new Set([...motivi, ...(ordine?.differenze ?? [])])].map(m => <li key={m}>{m}</li>)}
    </ul>
    {!ok && col && !multiplo && !mail.prova && mail.stato !== "ignorata" && (
      <Button type="button" className="min-h-11 w-full gap-2 sm:w-auto" variant="outline"
        onClick={() => chiediAssistente("Controlla la conferma nella mail aperta e confrontala con l’ordine già collegato. Prepara soltanto una bozza di risposta sulle differenze documentate, senza inviarla. Se manca un dato o il collegamento è dubbio, chiedimi di verificarlo.")}>
        <Sparkles className="size-4" /> Prepara risposta con DOT
      </Button>
    )}
  </section>;
}
