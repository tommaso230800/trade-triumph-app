import { BadgeCheck, CircleHelp, Mail, MailCheck, MailWarning, ShieldQuestion } from "lucide-react";
import { etichetteEmail, mancataConsegna, statoEmail, type FiltroEmail, type RiepilogoEmail, type StatoEmail } from "@/lib/statiEmail";

const stili = {
  daInviare: [Mail, "bg-slate-100 text-slate-700"],
  inviata: [MailCheck, "bg-emerald-50 text-emerald-800"],
  respinta: [MailWarning, "bg-red-50 text-red-800"],
  incerta: [ShieldQuestion, "bg-amber-100 text-amber-950"],
  confermata: [BadgeCheck, "bg-emerald-100 text-emerald-900"],
} as const;

export function BadgeEmail({ stato }: { stato?: StatoEmail }) {
  const [Icon, stile] = stato ? stili[stato] : [CircleHelp, "bg-slate-100 text-slate-700"] as const;
  return <span className={`inline-flex max-w-full items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-left text-xs font-semibold leading-4 ${stile}`}>
    <Icon className="size-4 shrink-0" aria-hidden />{stato ? etichetteEmail[stato] : "Email N/D"}
  </span>;
}

export function StatoEmailOrdine({ esito }: { esito?: RiepilogoEmail }) {
  return <span className="flex flex-wrap gap-1">
    <BadgeEmail stato={statoEmail(esito)} />
    {esito?.confermata && mancataConsegna(esito) && <BadgeEmail stato="respinta" />}
    {esito?.confermata && !mancataConsegna(esito) && esito.status === "sending" && <BadgeEmail stato="incerta" />}
  </span>;
}

export function FiltroInvii({ valore, cambia, mancate, caricamento, errore, riprova }: {
  valore: FiltroEmail; cambia: (v: FiltroEmail) => void; mancate: number;
  caricamento: boolean; errore: boolean; riprova: () => void;
}) {
  return <div className="space-y-2">
    {errore ? <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-amber-50 px-4 py-2 text-sm text-amber-950">
      <span className="flex items-center gap-2"><ShieldQuestion className="size-5 shrink-0" />Stati email non disponibili</span>
      <button type="button" className="min-h-11 px-2 font-semibold underline" onClick={riprova}>Riprova</button>
    </div> : mancate > 0 && <button type="button" onClick={() => cambia(valore === "respinta" ? "tutte" : "respinta")}
      className="flex min-h-14 w-full flex-wrap items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-left text-sm font-bold text-red-900">
      <span className="flex items-center gap-2"><MailWarning className="size-5 shrink-0" />{mancate === 1 ? "1 mancata consegna" : `${mancate} mancate consegne`}</span>
      <span className="underline">{valore === "respinta" ? "Mostra tutti" : "Controlla"}</span>
    </button>}
    <label className="flex min-h-12 flex-wrap items-center gap-x-3 rounded-2xl border border-border bg-card px-3 text-sm font-semibold">
      <span className="flex items-center gap-2"><Mail className="size-4" />Email</span>
      <select aria-label="Stato email" disabled={caricamento || errore} value={valore}
        onChange={e => cambia(e.target.value as FiltroEmail)}
        className="min-h-11 min-w-0 max-w-full flex-1 bg-card text-base font-medium text-foreground">
        <option value="tutte">{caricamento ? "Caricamento…" : errore ? "N/D" : "Tutti gli stati"}</option>
        {Object.entries(etichetteEmail).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  </div>;
}
