/** Nomi dei file e testi del periodo del report Statistiche. */

import type { DateRange } from "@/lib/productStats";

export type TipoReport = "completo" | "sintesi" | "azienda" | "clienti" | "prodotti" | "opportunita" | "mandanti";

export const TIPI_REPORT: { id: TipoReport; titolo: string; descrizione: string; base: string }[] = [
  { id: "completo", titolo: "Report commerciale completo", descrizione: "Sintesi, grafici, classifica clienti, opportunità e, per ogni azienda, prodotti e dettaglio clienti.", base: "Report_Commerciale" },
  { id: "sintesi", titolo: "Sintesi direzionale", descrizione: "KPI, andamento mensile, grafici, classifica e sintesi commerciale. Poche pagine.", base: "Sintesi_Direzionale" },
  { id: "azienda", titolo: "Report per azienda", descrizione: "Una sezione per ogni azienda: KPI, prodotti (economico e volumi) e clienti.", base: "Report_Azienda" },
  { id: "clienti", titolo: "Dettaglio clienti", descrizione: "Gerarchia completa cliente → linea → prodotto con subtotali e stati.", base: "Dettaglio_Clienti" },
  { id: "prodotti", titolo: "Dettaglio prodotti", descrizione: "Tutti i prodotti, venduti e non, in tabella economica e volumi.", base: "Dettaglio_Prodotti" },
  { id: "opportunita", titolo: "Opportunità commerciali", descrizione: "Clienti e prodotti da recuperare, clienti in calo e spazi di sviluppo.", base: "Opportunita_Commerciali" },
  { id: "mandanti", titolo: "Pacchetto per le aziende (ZIP)", descrizione: "Un PDF per ogni azienda con solo i suoi dati, da inviare alla mandante. Nessuna provvigione né dato interno.", base: "Report_Commerciale" },
];

/** Testo sicuro per i nomi file: lettere, cifre e trattini bassi, maiuscolo. */
export function perNomeFile(s: string): string {
  return s
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/_+/g, "_")
    .toUpperCase() || "SENZA_NOME";
}

const intero = (p: DateRange) => p.from.endsWith("-01-01") && p.to.endsWith("-12-31") && p.from.slice(0, 4) === p.to.slice(0, 4);
const daInizioAnno = (p: DateRange) => p.from.endsWith("-01-01") && p.from.slice(0, 4) === p.to.slice(0, 4);
const meseIntero = (p: DateRange) => {
  if (!p.from.endsWith("-01") || p.from.slice(0, 7) !== p.to.slice(0, 7)) return false;
  const [y, m] = p.from.split("-").map(Number);
  return Number(p.to.slice(8, 10)) === new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** Etichetta compatta del periodo per i nomi file: 2026, 2026-03, 2026-01-01_2026-06-30. */
export function etichettaPeriodoFile(p: DateRange): string {
  if (intero(p) || daInizioAnno(p)) return p.from.slice(0, 4);
  if (meseIntero(p)) return p.from.slice(0, 7);
  return `${p.from}_${p.to}`;
}

/** AMG_Report_Commerciale_POLARA_2026_vs_2025.pdf */
export function nomeFileReport(o: { tipo: TipoReport; azienda: string | null; periodo: DateRange; confronto: DateRange | null }): string {
  const base = TIPI_REPORT.find((t) => t.id === o.tipo)?.base ?? "Report";
  const chi = o.azienda ? perNomeFile(o.azienda) : "Tutte_le_aziende";
  const quando = etichettaPeriodoFile(o.periodo);
  const vs = o.confronto ? `_vs_${etichettaPeriodoFile(o.confronto).slice(0, intero(o.periodo) || daInizioAnno(o.periodo) ? 4 : undefined)}` : "";
  return `AMG_${base}_${chi}_${quando}${vs}.pdf`;
}

export const dataItaliana = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
export const periodoItaliano = (p: DateRange) => `${dataItaliana(p.from)} – ${dataItaliana(p.to)}`;
