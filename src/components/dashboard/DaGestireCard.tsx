import { useMemo } from "react";
import { Link } from "react-router-dom";
import { BadgeCheck, CalendarClock, ChevronRight, ClipboardCheck, Clock3, FileCheck2, Mail, MailWarning, type LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { DashCard } from "@/components/dashboard/modern/DashCard";
import { useScaduteAssistente } from "@/hooks/useAssistente";
import { useAgenteEmailAbilitato } from "@/hooks/useAgenteEmail";
import { useElencoMail } from "@/hooks/useMail";
import { useStatiEmail } from "@/hooks/useOrderEmail";
import type { Ordine } from "@/hooks/useOrdini";
import { conteggiDaGestire, ordiniAttiviUltimi12Mesi } from "@/lib/ordiniDaGestire";
import { dataRoma } from "@/lib/oggi";
import { cn } from "@/lib/utils";
import { formatCurrency, formatNumberIT } from "@/components/ordini/ordiniShared";


type Voce = { chiave: string; icona: LucideIcon; etichetta: string; valore: number | null; nota?: string; to: string; tono: "neutro" | "attenzione" | "errore" | "ok" };

const TONO: Record<Voce["tono"], string> = {
  neutro: "bg-muted text-scatto-ink",
  attenzione: "bg-warning/10 text-warning",
  errore: "bg-destructive/10 text-destructive",
  ok: "bg-success/10 text-success",
};

/**
 * "Da gestire": cosa serve fare sugli ordini degli ultimi 12 mesi e sulle fatture
 * scadute. Stesse regole della pagina Ordini, che i collegamenti aprono sullo
 * stesso periodo (?ultimi=12): a gennaio restano visibili gli ordini di dicembre.
 * Se gli stati email non sono disponibili (migrazione non ancora applicata)
 * quelle voci mostrano N/D, mai un numero inventato.
 */
export function DaGestireCard({ ordini, caricamento }: { ordini: Ordine[] | undefined; caricamento: boolean }) {
  const oggi = dataRoma(new Date());
  const attivi = useMemo(() => ordiniAttiviUltimi12Mesi(ordini ?? [], oggi), [ordini, oggi]);
  const ids = useMemo(() => attivi.map((o) => o.id), [attivi]);
  const stati = useStatiEmail(ids);
  const scadute = useScaduteAssistente(true);
  const c = conteggiDaGestire(attivi, stati.isError ? null : stati.data);
  const nScadute = scadute.data?.length ?? null;
  const importoScadute = (scadute.data ?? []).reduce((t, f) => t + Number(f.importo || 0), 0);

  // Conferme arrivate per mail e ancora da controllare: stessa lettura della pagina Mail,
  // quindi il numero si aggiorna quando una conferma viene sistemata lì.
  const mail = useAgenteEmailAbilitato();
  const conferme = useElencoMail({ vista: "da_verificare", q: "", mandante: "", cliente: "", categoria: "conferma", dal: "", al: "" }, mail.abilitato);
  const nConferme = mail.abilitato ? conferme.data?.mail.filter(m => !m.prova).length ?? 0 : 0;

  const voci: Voce[] = [
    ...(nConferme ? [{ chiave: "confermeMail", icona: FileCheck2, etichetta: "Conferme da verificare", valore: nConferme, nota: "Mail arrivate dalle aziende", to: "/mail?vista=da_verificare&categoria=conferma", tono: "attenzione" as const }] : []),
    { chiave: "daInviare", icona: Mail, etichetta: "Email da inviare", valore: c.daInviare, to: "/ordini?ultimi=12&stato=tutti&email=daInviare", tono: c.daInviare ? "attenzione" : "neutro" },
    ...(c.nonConsegnate ? [{ chiave: "respinta", icona: MailWarning, etichetta: "Email non consegnate", valore: c.nonConsegnate, to: "/ordini?ultimi=12&stato=tutti&email=respinta", tono: "errore" as const }] : []),
    { chiave: "inAttesa", icona: Clock3, etichetta: "In attesa di conferma", valore: c.inAttesa, to: "/ordini?ultimi=12&stato=in_attesa", tono: c.inAttesa ? "attenzione" : "neutro" },
    { chiave: "daVerificare", icona: ClipboardCheck, etichetta: "Da verificare", valore: c.daVerificare, to: "/ordini?ultimi=12&stato=completato", tono: c.daVerificare ? "attenzione" : "neutro" },
    { chiave: "confermate", icona: BadgeCheck, etichetta: "Confermati dall'azienda", valore: c.confermate, to: "/ordini?ultimi=12&stato=tutti&email=confermata", tono: "ok" },
    {
      chiave: "scadute",
      icona: CalendarClock,
      etichetta: "Fatture scadute",
      valore: nScadute,
      nota: nScadute ? `${formatCurrency(importoScadute)}` : undefined,
      to: "/provvigioni?tab=scadenziario",
      tono: nScadute ? "errore" : "neutro",
    },
  ];

  return (
    <DashCard title="Da gestire · ultimi 12 mesi" icon={<ClipboardCheck className="h-4 w-4" />} bodyClassName="p-0 sm:p-0">
      {caricamento ? (
        <div className="space-y-2 p-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-11 w-full rounded-lg" />)}</div>
      ) : (
        <ul className="divide-y divide-scatto-line">
          {voci.map((v) => (
            <li key={v.chiave}>
              <Link to={v.to} className="flex min-h-14 items-center gap-3 px-4 py-2 transition-colors hover:bg-muted/50 sm:px-6">
                <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", TONO[v.valore ? v.tono : "neutro"])}>
                  <v.icona className="h-4 w-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-scatto-ink">{v.etichetta}</span>
                  {v.nota && <span className="block truncate text-xs tabular-nums text-scatto-muted">{v.nota}</span>}
                  {v.valore === null && !(v.chiave === "scadute" && scadute.isLoading) && (
                    <span className="block truncate text-xs text-scatto-muted">{v.chiave === "scadute" ? "Scadenziario non disponibile" : stati.isLoading ? "Carico gli esiti…" : "Stati email non disponibili"}</span>
                  )}
                </span>
                <span className="shrink-0 font-display text-lg font-bold tabular-nums text-scatto-ink">{v.valore === null ? "N/D" : formatNumberIT(v.valore)}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-scatto-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </DashCard>
  );
}
