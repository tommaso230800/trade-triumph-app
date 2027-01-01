import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Sparkles, ChevronRight, TrendingUp } from "lucide-react";
import { MainLayout } from "@/components/layout/MainLayout";
import { Oggi } from "@/components/dashboard/Oggi";
import { useClienti } from "@/hooks/useClienti";
import { useOrdini } from "@/hooks/useOrdini";
import { useReorderAlerts } from "@/hooks/useReorderTracking";
import { useAuth } from "@/hooks/useAuth";
import { useKPIYoY } from "@/hooks/useKPIYoY";
import { useAdvancedKPIStats } from "@/hooks/useAdvancedKPIStats";
import { useWidgetIphone } from "@/hooks/useWidgetIphone";
import { periodStart, periodEnd } from "@/lib/periodRange";
import { formatEuroInt } from "@/lib/format";
import { dataRoma } from "@/lib/oggi";

export default function OggiAMG() {
  const { user } = useAuth();
  const ordini = useOrdini(),
    clienti = useClienti(),
    avvisi = useReorderAlerts();
  const [ora, setOra] = useState(() => new Date());
  useEffect(() => {
    const aggiorna = () => setOra(new Date());
    const t = setInterval(aggiorna, 60000);
    window.addEventListener("focus", aggiorna);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", aggiorna);
    };
  }, []);
  const giorno = dataRoma(ora);
  const filtri = useMemo(() => {
    const d = new Date(giorno + "T12:00:00");
    return {
      clienteIds: [],
      aziendaIds: [],
      brandIds: [],
      startDate: periodStart("mese", d),
      endDate: periodEnd(d),
    };
  }, [giorno]);
  const stats = useAdvancedKPIStats(filtri),
    yoy = useKPIYoY(filtri);
  const valore = stats.data?.fatturatoTotale,
    prima = yoy.data?.prev.fatturato;
  const delta = prima > 0 && valore != null ? (valore / prima - 1) * 100 : null;
  useWidgetIphone({
    pronto: stats.isSuccess && yoy.isSuccess && !stats.isPlaceholderData && !yoy.isPlaceholderData,
    fatturatoMese: valore ?? 0,
    fatturatoAnnoScorso: prima ?? null,
    variazionePct: delta,
    ordini: ordini.data,
  });
  const nome = (user?.user_metadata?.full_name as string | undefined)?.trim()?.split(" ")[0];
  return (
    <MainLayout>
      <div className="amg-today mx-auto max-w-6xl">
        <header className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm capitalize text-muted-foreground">
              {ora.toLocaleDateString("it-IT", {
                weekday: "long",
                day: "numeric",
                month: "long",
                timeZone: "Europe/Rome",
              })}
            </p>
            <h1 className="text-2xl font-bold">
              {nome ? `${ora.getHours() < 18 ? "Buongiorno" : "Buonasera"}, ${nome}` : "Oggi"}
            </h1>
          </div>
          <Link to="/lavoro/briefing" className="brief-link shrink-0">
            <Sparkles size={17} />
            Briefing
          </Link>
        </header>
        <Oggi
          ordini={ordini.data}
          clienti={clienti.data}
          ritardi={avvisi.data}
          inCorso={ordini.isLoading || avvisi.isLoading}
          errore={ordini.isError || avvisi.isError}
        >
          <Link className="month-strip" to="/andamento">
            <TrendingUp size={20} />
            <div className="flex-1">
              <span className="text-sm">Fatturato del mese</span>
              <strong className="block text-2xl tabular-nums">
                {stats.isLoading ? "…" : stats.isError ? "N/D" : formatEuroInt(valore)}
              </strong>
            </div>
            {delta != null && !yoy.isError && (
              <span className="text-right text-xs text-muted-foreground">
                {delta > 0 ? "+" : ""}
                {delta.toLocaleString("it-IT", { maximumFractionDigits: 1 })}%<br />
                su un anno fa
              </span>
            )}
            <ChevronRight size={17} />
          </Link>
          <nav
            className="flex flex-wrap justify-between gap-x-2 text-sm font-medium"
            aria-label="Collegamenti di oggi"
          >
            {["Agenda", "Opportunità", "Consegne"].map((n, i) => (
              <Link
                className="inline-flex min-h-11 items-center gap-1"
                key={n}
                to={["/lavoro/agenda", "/lavoro/occasioni", "/lavoro/consegne"][i]}
              >
                {n}
                <ArrowUpRight size={14} />
              </Link>
            ))}
          </nav>
        </Oggi>
      </div>
    </MainLayout>
  );
}
