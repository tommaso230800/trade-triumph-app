import { Link } from "react-router-dom";
import { format } from "date-fns";
import { it } from "date-fns/locale";
import { parseLocalDate } from "@/lib/periodRange";
import { formatCurrency, formatNumberIT } from "@/components/ordini/ordiniShared";
import { VariazioneAnnua } from "@/components/clienti/SituazioneCliente";
import { aziendaColorValue, useAziendaColorMap } from "@/lib/aziendaColor";
import type { RigaAzienda } from "@/lib/cruscottoAziende";
import { LogoAzienda } from "./LogoAzienda";
import { Skeleton } from "@/components/ui/skeleton";

const nd = <span className="text-muted-foreground">N/D</span>;
const euro = (v: number | null) => (v == null ? nd : formatCurrency(v));
const intero = (v: number | null) => (v == null ? nd : formatNumberIT(v));
const data = (v: string | null) => {
  const d = parseLocalDate(v);
  return d ? format(d, "d MMM yyyy", { locale: it }) : "Nessuno";
};

/** Indicatori commerciali in testa alla card azienda: fatturato, confronto, clienti, ordini, provvigioni. */
export function IndicatoriAzienda({ riga, annoPrec, caricamento }: { riga?: RigaAzienda; annoPrec: number; caricamento?: boolean }) {
  const mappa = useAziendaColorMap();
  if (caricamento && !riga?.fatturato) return <Skeleton className="mt-4 h-24 w-full rounded-lg" />;
  if (!riga) return null;
  const quota = riga.precedente && riga.fatturato != null ? Math.min(riga.fatturato / riga.precedente, 1.5) : null;
  return (
    <div className="mt-4 space-y-3 rounded-lg bg-muted/40 p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-display text-2xl font-bold tracking-tight tabular-nums">{euro(riga.fatturato)}</span>
        <VariazioneAnnua valore={riga.variazione} className="text-sm" />
      </div>
      <div className="space-y-1">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
          {quota != null && <div className="h-full rounded-full" style={{ width: `${Math.max(2, (quota / 1.5) * 100)}%`, backgroundColor: aziendaColorValue(riga.id, mappa) }} />}
        </div>
        <p className="text-xs tabular-nums text-muted-foreground">{annoPrec}, stessi giorni: {euro(riga.precedente)}</p>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-xs">
        <div><dt className="text-muted-foreground">Clienti attivi</dt><dd className="text-sm font-semibold tabular-nums">{intero(riga.clientiAttivi)}</dd></div>
        <div><dt className="text-muted-foreground">Ordini</dt><dd className="text-sm font-semibold tabular-nums">{intero(riga.ordini)}</dd></div>
        <div><dt className="text-muted-foreground">Provvigioni</dt><dd className="text-sm font-semibold tabular-nums">{euro(riga.provvigioni)}</dd></div>
      </dl>
      <p className="text-xs text-muted-foreground">Ultimo ordine: <span className="tabular-nums">{data(riga.ultimoOrdine)}</span></p>
    </div>
  );
}

/** Tabella compatta (solo computer): una riga per azienda, cifre incolonnate a destra. */
export function TabellaAziende({ righe, loghi, annoPrec }: { righe: RigaAzienda[]; loghi: Map<string, string | null>; annoPrec: number }) {
  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-card">
      <table className="w-full table-fixed text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th className="w-[28%] px-4 py-3 font-medium">Azienda</th>
            <th className="px-3 py-3 text-right font-medium">Fatturato</th>
            <th className="px-3 py-3 text-right font-medium">{annoPrec}</th>
            <th className="w-[8%] px-3 py-3 text-right font-medium">Var.</th>
            <th className="w-[8%] px-3 py-3 text-right font-medium">Clienti</th>
            <th className="w-[8%] px-3 py-3 text-right font-medium">Ordini</th>
            <th className="px-3 py-3 text-right font-medium">Provvigioni</th>
            <th className="px-4 py-3 text-right font-medium">Ultimo ordine</th>
          </tr>
        </thead>
        <tbody>
          {righe.map((r) => (
            <tr key={r.id} className="border-b last:border-0 transition-colors hover:bg-muted/40">
              <td className="px-4 py-2">
                <Link to={`/aziende/${r.id}`} className="flex min-h-11 min-w-0 items-center gap-3 font-semibold">
                  <LogoAzienda nome={r.nome} logo={loghi.get(r.id)} aziendaId={r.id} />
                  <span className="truncate" title={r.nome}>{r.nome}</span>
                </Link>
              </td>
              <td className="px-3 py-2 text-right font-semibold tabular-nums">{euro(r.fatturato)}</td>
              <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{euro(r.precedente)}</td>
              <td className="px-3 py-2 text-right">{r.variazione == null ? nd : <VariazioneAnnua valore={r.variazione} />}</td>
              <td className="px-3 py-2 text-right tabular-nums">{intero(r.clientiAttivi)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{intero(r.ordini)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{euro(r.provvigioni)}</td>
              <td className="px-4 py-2 text-right text-xs tabular-nums text-muted-foreground">{data(r.ultimoOrdine)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
