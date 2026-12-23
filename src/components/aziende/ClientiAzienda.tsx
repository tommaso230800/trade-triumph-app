import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { it } from "date-fns/locale";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { useClienti } from "@/hooks/useClienti";
import { usePersistentState, oneOf } from "@/hooks/usePersistentState";
import { segmentoCliente, variazionePct, type SegmentoCliente } from "@/lib/cruscottoAziende";
import { parseLocalDate } from "@/lib/periodRange";
import { formatCurrency, formatNumberIT } from "@/components/ordini/ordiniShared";
import { VariazioneAnnua } from "@/components/clienti/SituazioneCliente";
import type { useAnalisiAzienda } from "@/hooks/useAnalisiAzienda";

type Analisi = ReturnType<typeof useAnalisiAzienda>;
type Filtro = "tutti" | SegmentoCliente | "ritardo";
const FILTRI: Record<Filtro, string> = { tutti: "Tutti", crescita: "In crescita", calo: "In calo", nuovo: "Nuovi", fermo: "Fermi", stabile: "Stabili", ritardo: "Da ricontattare" };

const dataBreve = (v: string | null | undefined) => { const d = parseLocalDate(v); return d ? format(d, "d MMM yyyy", { locale: it }) : "N/D"; };

/**
 * Clienti dell'azienda: periodo corrente contro stessi giorni dell'anno prima,
 * ordini, ultimo ordine e frequenza. «Da ricontattare» viene dal motore di
 * riordino (frequenza storica della coppia cliente-azienda): un cliente
 * stagionale non risulta in ritardo finché è dentro il suo ritmo abituale.
 */
export function ClientiAzienda({ aziendaId, analisi }: { aziendaId: string; analisi: Analisi }) {
  const { data: clienti } = useClienti();
  const [cerca, setCerca] = useState("");
  const [filtro, setFiltro] = usePersistentState<Filtro>("azienda:clienti:filtro", "tutti", oneOf<Filtro>("tutti", "crescita", "calo", "nuovo", "fermo", "stabile", "ritardo"));
  const annoPrec = analisi.start.getFullYear() - 1;

  const righe = useMemo(() => {
    const nomi = new Map((clienti ?? []).map((c) => [c.id, c]));
    const ids = new Set<string>([...(analisi.yoy?.clientiYoY.keys() ?? []), ...analisi.riordinoPerCliente.keys()]);
    return [...ids].map((id) => {
      const d = analisi.yoy?.clientiYoY.get(id);
      const curr = d?.curr ?? 0, prev = d?.prev ?? 0;
      const r = analisi.riordinoPerCliente.get(id);
      return {
        id,
        nome: nomi.get(id)?.nome ?? "Cliente N/D",
        citta: nomi.get(id)?.citta ?? null,
        curr,
        prev,
        diff: curr - prev,
        pct: variazionePct(curr, prev),
        ordini: analisi.ordiniPerCliente.get(id) ?? 0,
        ultimo: r?.ultimo_ordine_data ?? null,
        frequenza: r?.media_giorni_riordino ? Math.round(r.media_giorni_riordino) : null,
        ritardo: r?.da_ricontattare ? r.giorni_ritardo : 0,
        segmento: segmentoCliente(curr, prev),
      };
    }).filter((r) => r.curr !== 0 || r.prev !== 0 || r.ritardo > 0);
  }, [analisi.yoy, analisi.riordinoPerCliente, analisi.ordiniPerCliente, clienti]);

  const conteggi = useMemo(() => {
    const c: Record<Filtro, number> = { tutti: righe.length, crescita: 0, calo: 0, nuovo: 0, fermo: 0, stabile: 0, ritardo: 0 };
    for (const r of righe) { c[r.segmento] += 1; if (r.ritardo > 0) c.ritardo += 1; }
    return c;
  }, [righe]);

  const termine = cerca.trim().toLowerCase();
  const visibili = righe
    .filter((r) => (filtro === "tutti" ? true : filtro === "ritardo" ? r.ritardo > 0 : r.segmento === filtro))
    .filter((r) => !termine || `${r.nome} ${r.citta ?? ""}`.toLowerCase().includes(termine))
    .sort((a, b) => (filtro === "calo" || filtro === "fermo" ? a.diff - b.diff : filtro === "ritardo" ? b.ritardo - a.ritardo : b.curr - a.curr));

  if (analisi.caricamento && !analisi.yoy) return <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}</div>;

  return (
    <section className="space-y-4" aria-label="Clienti dell'azienda">
      <div className="relative">
        <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={cerca} onChange={(e) => setCerca(e.target.value)} placeholder="Cerca cliente o città…" className="h-11 pl-11" />
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtra clienti">
        {(Object.keys(FILTRI) as Filtro[]).filter((f) => f === "tutti" || conteggi[f] > 0).map((f) => (
          <button key={f} type="button" aria-pressed={filtro === f} onClick={() => setFiltro(f)} className={`min-h-11 rounded-full border px-3 text-sm font-medium transition-colors ${filtro === f ? "border-foreground bg-foreground text-background" : "bg-card text-foreground"}`}>
            {FILTRI[f]} <span className="tabular-nums opacity-70">{conteggi[f]}</span>
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Confronto con gli stessi giorni del {annoPrec}. Nuovi: nessun acquisto in quei giorni del {annoPrec}. Fermi: acquistavano allora, non ancora quest'anno. Da ricontattare: oltre la loro frequenza abituale di riordino.</p>

      {visibili.length === 0 ? (
        <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground shadow-card">Nessun cliente per questo filtro.</p>
      ) : (
        <>
          {/* iPhone e tablet: card compatte */}
          <ul className="space-y-2 lg:hidden">
            {visibili.map((r) => (
              <li key={r.id}>
                <Link to={`/clienti/${r.id}`} className="block rounded-xl border bg-card p-4 shadow-card transition-colors hover:bg-muted/30">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate text-sm font-semibold">{r.nome}</span>
                    <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(r.curr)}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="tabular-nums">{annoPrec}: {formatCurrency(r.prev)} · {r.diff >= 0 ? "+" : "−"}{formatCurrency(Math.abs(r.diff))}</span>
                    <VariazioneAnnua valore={r.pct} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="tabular-nums">{formatNumberIT(r.ordini)} ordini</span>
                    <span className="tabular-nums">ultimo {dataBreve(r.ultimo)}</span>
                    {r.frequenza && <span className="tabular-nums">ogni {r.frequenza} gg</span>}
                    {r.ritardo > 0 && <StatusBadge tone="danger" label={`Riordino +${r.ritardo} gg`} />}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          {/* Computer: tabella analitica */}
          <div className="hidden overflow-hidden rounded-xl border bg-card shadow-card lg:block">
            <table className="w-full table-fixed text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="w-[26%] px-4 py-3 font-medium">Cliente</th>
                  <th className="px-3 py-3 text-right font-medium">Periodo</th>
                  <th className="px-3 py-3 text-right font-medium">{annoPrec}</th>
                  <th className="px-3 py-3 text-right font-medium">Differenza</th>
                  <th className="w-[8%] px-3 py-3 text-right font-medium">Var.</th>
                  <th className="w-[7%] px-3 py-3 text-right font-medium">Ordini</th>
                  <th className="px-3 py-3 text-right font-medium">Ultimo ordine</th>
                  <th className="px-4 py-3 text-right font-medium">Frequenza</th>
                </tr>
              </thead>
              <tbody>
                {visibili.map((r) => (
                  <tr key={r.id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="px-4 py-2"><Link to={`/clienti/${r.id}`} className="flex min-h-11 flex-col justify-center"><span className="truncate font-semibold">{r.nome}</span>{r.citta && <span className="truncate text-xs text-muted-foreground">{r.citta}</span>}</Link></td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatCurrency(r.curr)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{formatCurrency(r.prev)}</td>
                    <td className={`px-3 py-2 text-right tabular-nums ${r.diff >= 0 ? "text-success" : "text-destructive"}`}>{r.diff >= 0 ? "+" : "−"}{formatCurrency(Math.abs(r.diff))}</td>
                    <td className="px-3 py-2 text-right">{r.pct == null ? <span className="text-muted-foreground">N/D</span> : <VariazioneAnnua valore={r.pct} />}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatNumberIT(r.ordini)}</td>
                    <td className="px-3 py-2 text-right text-xs tabular-nums text-muted-foreground">{dataBreve(r.ultimo)}</td>
                    <td className="px-4 py-2 text-right text-xs tabular-nums">{r.ritardo > 0 ? <StatusBadge tone="danger" label={`+${r.ritardo} gg`} /> : r.frequenza ? `ogni ${r.frequenza} gg` : <span className="text-muted-foreground">N/D</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <Link to={`/ordini?azienda=${aziendaId}`} className="inline-flex min-h-11 items-center text-sm font-medium text-primary">Vedi tutti gli ordini dell'azienda</Link>
    </section>
  );
}
