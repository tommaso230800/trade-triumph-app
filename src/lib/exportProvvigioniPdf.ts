import type { PeriodoFilter, ProvvigioneRow } from "@/hooks/useProvvigioniAnalytics";
import { formatEuro, formatNumber } from "@/lib/format";
import type { Immagine } from "@/lib/reportStatistiche/pdf/motore";
import { logoAmg } from "@/lib/reportStatistiche/risorse";
import { dataIt, nomeFile, nuovoReport, nota, riepilogo, salva, tabella, type Report, type Tono } from "./pdfReport";

/** Caricato solo su richiesta dalla pagina Provvigioni (import dinamico). */

const MESI = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];

export function periodoProvvigioniLabel(p: PeriodoFilter): string {
  if (p.tipo === "tutti") return "Tutti i periodi";
  if (p.tipo === "anno") return `Anno ${p.year}`;
  if (p.tipo === "trimestre") return `Q${p.quarter} ${p.year}`;
  return `${MESI[p.month] ?? "N/D"} ${p.year}`; // mese 0-11, come nel filtro della pagina
}

const STATO: Record<ProvvigioneRow["statoProvvigione"], { label: string; tono: Tono }> = {
  pagata: { label: "Pagata", tono: "positivo" },
  da_pagare: { label: "Non pagata", tono: "attenzione" },
  parziale: { label: "Parziale", tono: "attenzione" },
  scaduta: { label: "Scaduta", tono: "negativo" },
  contestazione: { label: "In contestazione", tono: "negativo" },
};

type RigaPdf = Pick<ProvvigioneRow, "data" | "numero" | "aziendaNome" | "clienteNome" | "imponibile" | "percentualeProvv" | "provvigioneMaturata" | "provvigionePagata" | "statoProvvigione" | "trimestrePagamento" | "annoPagamento">;

const somma = (xs: number[]) => Math.round(xs.reduce((s, x) => s + (Number(x) || 0) * 100, 0)) / 100;

/** Report "Provvigioni" (senza scaricarlo). `filtri`: descrizione dei filtri attivi, già in italiano. */
export function reportProvvigioni(righe: RigaPdf[], opz: { periodo: string; filtri?: string[]; logo?: Immagine | null }): Report {
  const imponibile = somma(righe.map((r) => r.imponibile));
  const maturata = somma(righe.map((r) => r.provvigioneMaturata));
  const pagata = somma(righe.map((r) => r.provvigionePagata));
  const residuo = Math.round((maturata - pagata) * 100) / 100;
  const scadute = righe.filter((r) => r.statoProvvigione === "scaduta");

  const r = nuovoReport({
    titolo: "Provvigioni",
    sottotitolo: [opz.periodo, ...(opz.filtri ?? []), `${formatNumber(righe.length)} voci`].join(" · "),
    orizzontale: true,
    logo: opz.logo,
  });
  riepilogo(r, [
    { etichetta: "Provvigioni maturate", valore: formatEuro(maturata) },
    { etichetta: "Pagate", valore: formatEuro(pagata), tono: pagata > 0 ? "positivo" : "neutro" },
    { etichetta: "Da incassare", valore: formatEuro(residuo), tono: residuo > 0 ? "attenzione" : "neutro" },
    {
      etichetta: "Scadute",
      valore: formatEuro(somma(scadute.map((x) => x.provvigioneMaturata - x.provvigionePagata))),
      nota: `${formatNumber(scadute.length)} voci`,
      tono: scadute.length ? "negativo" : "neutro",
    },
  ]);
  tabella(r, {
    colonne: [
      { titolo: "Data", larghezza: 22 },
      { titolo: "Numero", larghezza: 30, secondaria: true },
      { titolo: "Azienda", larghezza: 36 },
      { titolo: "Cliente" },
      { titolo: "Imponibile", numero: true, larghezza: 24 },
      { titolo: "%", numero: true, larghezza: 13 },
      { titolo: "Maturata", numero: true, larghezza: 22 },
      { titolo: "Pagata", numero: true, larghezza: 22 },
      { titolo: "Stato", larghezza: 26 },
      { titolo: "Pagamento", larghezza: 18 },
    ],
    righe: righe.map((x) => [
      dataIt(x.data),
      x.numero || "N/D",
      x.aziendaNome || "N/D",
      x.clienteNome || "N/D",
      formatEuro(x.imponibile),
      `${formatNumber(x.percentualeProvv, 2).replace(/,?0+$/, "")}%`,
      formatEuro(x.provvigioneMaturata),
      formatEuro(x.provvigionePagata),
      STATO[x.statoProvvigione]?.label ?? x.statoProvvigione,
      x.trimestrePagamento ? `Q${x.trimestrePagamento} ${x.annoPagamento ?? ""}`.trim() : "—",
    ]),
    toni: righe.map((x) => [null, null, null, null, null, null, null, null, STATO[x.statoProvvigione]?.tono ?? null, null]),
    totale: ["", "", "", "Totale", formatEuro(imponibile), "", formatEuro(maturata), formatEuro(pagata), "", ""],
    vuoto: "Nessuna provvigione con questi filtri.",
  });
  nota(r, "Importi come in pagina Provvigioni, con gli stessi filtri. \"Da incassare\" = maturate meno pagate.");
  return r;
}

export async function exportProvvigioniToPDF(righe: RigaPdf[], opz: { periodo: string; filtri?: string[]; trimestre?: number }) {
  const base = opz.trimestre ? `Provvigioni_Q${opz.trimestre}` : "Provvigioni";
  salva(reportProvvigioni(righe, { ...opz, logo: await logoAmg() }), nomeFile(base));
}
