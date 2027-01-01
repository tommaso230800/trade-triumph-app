import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { format } from "date-fns";
import { it } from "date-fns/locale";

/** Nome della sezione dal primo tratto dell'indirizzo (stessi nomi del menu). */
const SEZIONI: Record<string, string> = {
  "": "Oggi", andamento:"Andamento", lavoro:"Lavoro",
  ordini: "Ordini",
  mail: "Mail",
  analytics: "Analytics",
  statistiche: "Statistiche prodotti",
  kpi: "KPI",
  provvigioni: "Provvigioni",
  "fiscalita-netto": "Provvigioni",
  fiscalita: "Provvigioni",
  netto: "Provvigioni",
  canvass: "Canvass/PFA",
  promemoria: "Promemoria",
  conversazioni: "Conversazioni",
  riordino: "Riordino",
  "intelligenza-commerciale": "Intelligenza",
  aziende: "Aziende",
  clienti: "Clienti",
  "prepara-visita": "Prepara Visita",
  "ai-commerciale": "AI Commerciale",
  impostazioni: "Impostazioni",
  "pannello-dati": "Pannello dati",
  notifiche: "Centro notifiche",
  diagnostica: "Diagnostica",
  proposte: "Proposte",
  posta: "Posta",
  mappa: "Mappa",
};

function nomeSezione(pathname: string): string | null {
  const primo = pathname.split("/")[1] ?? "";
  return SEZIONI[primo] ?? null;
}

/**
 * Design Arioso, da iPad orizzontale in su: dove sono (AMG › sezione) e
 * che giorno/ora è, in due pillole a sinistra della ricerca. Negli altri
 * design non compare.
 */
export function BarraContesto() {
  const { pathname } = useLocation();
  const sezione = nomeSezione(pathname);
  const [ora, setOra] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setOra(new Date()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  return (
    <div className="hidden min-w-0 items-center gap-2 arioso:lg:flex">
      <nav aria-label="Posizione" className="flex h-11 min-w-0 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm shadow-xs">
        <Link to="/" className="shrink-0 font-semibold text-foreground">AMG</Link>
        {sezione && (
          <>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="truncate text-muted-foreground">{sezione}</span>
          </>
        )}
      </nav>
      <p className="hidden h-11 items-center gap-2 whitespace-nowrap px-2 text-sm tabular-nums text-muted-foreground xl:flex">
        {format(ora, "EEE d MMM", { locale: it })}
        <span className="font-semibold text-foreground">{format(ora, "HH:mm")}</span>
      </p>
    </div>
  );
}
