import type { CSSProperties, ReactNode } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { it } from "date-fns/locale";
import { OrderStatusBadge, StatusBadge } from "@/components/ui/status-badge";
import { aziendaColorValue, readableTextColor, useAziendaColorMap } from "@/lib/aziendaColor";
import { parseLocalDate } from "@/lib/periodRange";
import type { RiepilogoEmail } from "@/lib/statiEmail";
import { cn } from "@/lib/utils";
import { StatoEmailOrdine } from "./StatoEmailOrdine";
import { formatCurrency, formatNumberIT, getIniziali } from "./ordiniShared";

/** Campi minimi di un ordine per le card condivise (Dashboard, Ordini, Scheda cliente). */
export type OrdineVisuale = {
  id: string;
  codice?: string | null;
  data_ordine?: string | null;
  created_at: string;
  totale: number | string | null;
  status: string;
  verificato_conferma?: boolean | null;
  righe_stralcio?: number | null;
  prodotti?: number | null;
  azienda_id?: string | null;
  aziende?: { nome?: string | null; logo_url?: string | null } | null;
  clienti?: { nome?: string | null } | null;
};

const dataOrdine = (o: Pick<OrdineVisuale, "data_ordine" | "created_at">) => parseLocalDate(o.data_ordine) ?? new Date(o.created_at);

/**
 * Testata della card ordine. In AMG è una fascia piena col colore registrato
 * dell'azienda (o quello di riserva); negli altri design resta una riga
 * neutra con un punto colorato, così gli altri cinque design non cambiano aspetto.
 * Il nome dell'azienda non si accorcia più a "Pol…": è lui l'informazione.
 */
export function TestataOrdine({ ordine, destra }: { ordine: OrdineVisuale; destra?: ReactNode }) {
  const mappa = useAziendaColorMap();
  const colore = aziendaColorValue(ordine.azienda_id, mappa);
  const inchiostro = readableTextColor(colore);
  const nome = ordine.aziende?.nome || "Azienda N/D";
  const logo = ordine.aziende?.logo_url;
  const stile = { "--testata": colore, "--testata-ink": inchiostro } as CSSProperties;
  return (
    <span
      style={stile}
      className="flex min-h-11 items-center justify-between gap-2 border-b border-scatto-line px-4 py-2 text-sm font-semibold text-scatto-ink amg:border-0 amg:bg-[color:var(--testata)] amg:text-[color:var(--testata-ink)]"
    >
      <span className="flex min-w-0 items-center gap-2">
        {logo ? (
          <img src={logo} alt="" className="h-6 w-6 shrink-0 rounded-md bg-card object-contain" />
        ) : (
          <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-[color:var(--testata)] amg:hidden" />
        )}
        <span className="min-w-0 truncate">{nome}</span>
      </span>
      <span className="shrink-0 text-xs font-semibold tabular-nums opacity-90">{destra ?? format(dataOrdine(ordine), "d MMM yyyy", { locale: it })}</span>
    </span>
  );
}

/**
 * Tutti gli stati dell'ordine, uno accanto all'altro: nessuno nasconde l'altro
 * (es. verificato e con stralcio). Stato email e conferma arrivano dagli esiti
 * degli invii; se non sono disponibili non si mostra nulla di inventato.
 */
export function StatiOrdine({ ordine, esitoEmail, muted, mostraEmail = true }: { ordine: OrdineVisuale; esitoEmail?: RiepilogoEmail; muted?: boolean; mostraEmail?: boolean }) {
  const stralcio = Number(ordine.righe_stralcio) || 0;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1">
      {ordine.verificato_conferma ? <StatusBadge tone="success" label="Verificato" /> : <OrderStatusBadge status={ordine.status} />}
      {stralcio > 0 && !muted && <StatusBadge tone="warning" label={`Stralcio · ${stralcio}`} />}
      {mostraEmail && esitoEmail && <StatoEmailOrdine esito={esitoEmail} />}
    </span>
  );
}

/**
 * Card ordine compatta: testata azienda, cliente (o codice), importo, quantità e stati.
 * Si apre al tocco (link o azione). Usata in Dashboard e Scheda cliente.
 */
export function OrdineCardCompatta({
  ordine,
  esitoEmail,
  titolo,
  to,
  onApri,
  className,
}: {
  ordine: OrdineVisuale;
  esitoEmail?: RiepilogoEmail;
  /** Riga principale: di solito il cliente; nella scheda cliente il codice ordine. */
  titolo?: string;
  to?: string;
  onApri?: () => void;
  className?: string;
}) {
  const pezzi = Number(ordine.prodotti) || 0;
  const corpo = (
    <>
      <TestataOrdine ordine={ordine} />
      <span className="flex flex-col gap-2 px-4 py-3">
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate text-sm font-semibold text-scatto-ink">{titolo ?? ordine.clienti?.nome ?? "Cliente N/D"}</span>
          <span className="shrink-0 font-display text-base font-bold tabular-nums text-scatto-ink">
            {ordine.totale != null ? formatCurrency(Number(ordine.totale)) : "N/D"}
          </span>
        </span>
        <span className="flex items-center justify-between gap-2 text-xs text-scatto-muted">
          <span className="min-w-0 truncate tabular-nums">{[titolo && titolo === ordine.codice ? null : ordine.codice, pezzi ? `${formatNumberIT(pezzi)} pz` : null].filter(Boolean).join(" · ") || "\u00a0"}</span>
        </span>
        <StatiOrdine ordine={ordine} esitoEmail={esitoEmail} />
      </span>
    </>
  );
  const cls = cn(
    "block w-full overflow-hidden rounded-xl border border-scatto-line bg-scatto-surface text-left shadow-card transition-colors duration-150 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    className,
  );
  if (to) return <Link to={to} className={cls}>{corpo}</Link>;
  return <button type="button" onClick={onApri} className={cls}>{corpo}</button>;
}

/** Monogramma dell'azienda (logo o iniziali) per le righe compatte. */
export function MonogrammaAzienda({ nome, logo, aziendaId }: { nome?: string | null; logo?: string | null; aziendaId?: string | null }) {
  const mappa = useAziendaColorMap();
  const colore = aziendaColorValue(aziendaId, mappa);
  return (
    <span
      aria-hidden
      className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg text-xs font-bold"
      style={logo ? undefined : { backgroundColor: colore, color: readableTextColor(colore) }}
    >
      {logo ? <img src={logo} alt="" className="max-h-full max-w-full object-contain" /> : getIniziali(nome)}
    </span>
  );
}
