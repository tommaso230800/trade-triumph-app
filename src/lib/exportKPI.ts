import { csvCell } from "@/lib/csvSafe";
import { formatEuro, formatNumber, formatPercent } from "@/lib/format";
import { nomeFile, nota, nuovoReport, riepilogo, salva, sezione, tabella, type Report, type Tono } from "@/lib/pdfReport";

const fmtEUR = (n: number) => formatEuro(n || 0);
const fmtPct = (n: number) => `${formatNumber(n || 0, 1)}%`;
const fmtNum = (n: number) => formatNumber(n || 0);

export type KPIExportData = {
  periodoLabel: string;
  fatturatoTotale: number;
  ordiniTotali: number;
  cartoniTotali: number;
  pezziTotali: number;
  scontrinoMedio: number;
  scontoMedio: number;
  scontoCascataMedio: number;
  scontoMerceMedio: number;
  costoAcquistoTotale: number;
  utileLordo: number;
  marginePercentuale: number;
  trendPercentage: number;
  mom: number;
  yoy: number;
  yoyPrevFatturato: number;
  clientiKPI: Array<{
    nome: string;
    azienda: string | null;
    fatturato: number;
    fatturato_2025: number | null;
    ordini_count: number;
  }>;
  prodottiKPI: Array<{
    nome: string;
    azienda_nome: string;
    brand_nome: string | null;
    fatturato_totale: number;
    quantita_venduta: number;
  }>;
  aziendeKPI: Array<{
    nome: string;
    fatturato_totale: number;
    ordini_count: number;
  }>;
};

const csvEscape = (v: unknown) => csvCell(v, ";");

export function exportKPIToCSV(d: KPIExportData) {
  const rows: string[] = [];
  rows.push(`KPI Export;${d.periodoLabel}`);
  rows.push("");
  rows.push("Sezione;Metrica;Valore");
  rows.push(`Riepilogo;Fatturato Totale;${d.fatturatoTotale.toFixed(2)}`);
  rows.push(`Riepilogo;Ordini;${d.ordiniTotali}`);
  rows.push(`Riepilogo;Cartoni;${d.cartoniTotali}`);
  rows.push(`Riepilogo;Pezzi;${d.pezziTotali}`);
  rows.push(`Riepilogo;Scontrino Medio;${d.scontrinoMedio.toFixed(2)}`);
  rows.push(`Riepilogo;Trend periodo precedente %;${d.trendPercentage.toFixed(2)}`);
  rows.push(`Confronto;MoM %;${d.mom.toFixed(2)}`);
  // Dato mancante = N/D, mai zero.
  rows.push(`Confronto;YoY %;${d.yoyPrevFatturato ? d.yoy.toFixed(2) : "N/D"}`);
  rows.push(`Confronto;Fatturato anno precedente;${d.yoyPrevFatturato ? d.yoyPrevFatturato.toFixed(2) : "N/D"}`);
  rows.push(`Sconti;Sconto cascata medio %;${d.scontoCascataMedio.toFixed(2)}`);
  rows.push(`Sconti;Sconto globale medio %;${d.scontoMedio.toFixed(2)}`);
  // Senza costi di acquisto l'utile coinciderebbe col fatturato: come in pagina, N/D.
  const costiMancanti = d.fatturatoTotale > 0 && Math.abs(d.utileLordo - d.fatturatoTotale) < 0.005;
  rows.push(`Margine;Costo acquisto totale;${costiMancanti ? "N/D" : d.costoAcquistoTotale.toFixed(2)}`);
  rows.push(`Margine;Utile lordo;${costiMancanti ? "N/D" : d.utileLordo.toFixed(2)}`);
  rows.push(`Margine;Margine %;${costiMancanti ? "N/D" : d.marginePercentuale.toFixed(2)}`);
  rows.push("");
  rows.push("Top Clienti");
  rows.push("Cliente;Azienda;Ordini;Fatturato periodo;Fatturato 2025");
  d.clientiKPI.slice(0, 50).forEach((c) =>
    rows.push(
      [c.nome, c.azienda || "", c.ordini_count, c.fatturato.toFixed(2), c.fatturato_2025 == null ? "N/D" : c.fatturato_2025.toFixed(2)]
        .map(csvEscape)
        .join(";")
    )
  );
  rows.push("");
  rows.push("Top Aziende");
  rows.push("Azienda;Ordini;Fatturato");
  d.aziendeKPI.slice(0, 50).forEach((a) =>
    rows.push([a.nome, a.ordini_count, a.fatturato_totale.toFixed(2)].map(csvEscape).join(";"))
  );
  rows.push("");
  rows.push("Top Prodotti");
  rows.push("Prodotto;Azienda;Brand;Pezzi;Fatturato");
  d.prodottiKPI.slice(0, 100).forEach((p) =>
    rows.push(
      [p.nome, p.azienda_nome, p.brand_nome || "", p.quantita_venduta, p.fatturato_totale.toFixed(2)]
        .map(csvEscape)
        .join(";")
    )
  );

  const blob = new Blob(["\uFEFF" + rows.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `kpi_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Report "Analisi" (senza scaricarlo): usato dall'esportazione e dai test. */
export function reportKPI(d: KPIExportData): Report {
  const tono = (n: number): Tono => (n > 0 ? "positivo" : n < 0 ? "negativo" : "neutro");
  const pctSegno = (n: number) => formatPercent(n || 0, 1, { signed: true });
  const r = nuovoReport({ titolo: "Analisi vendite", sottotitolo: `Periodo: ${d.periodoLabel}` });

  riepilogo(r, [
    { etichetta: "Fatturato", valore: fmtEUR(d.fatturatoTotale), nota: d.yoyPrevFatturato ? `anno prec. ${fmtEUR(d.yoyPrevFatturato)}` : undefined },
    { etichetta: "Vs anno precedente", valore: d.yoyPrevFatturato ? pctSegno(d.yoy) : "N/D", tono: d.yoyPrevFatturato ? tono(d.yoy) : "neutro",
      nota: d.yoyPrevFatturato ? `${d.fatturatoTotale - d.yoyPrevFatturato >= 0 ? "+" : ""}${fmtEUR(d.fatturatoTotale - d.yoyPrevFatturato)}` : undefined },
    { etichetta: "Ordini", valore: fmtNum(d.ordiniTotali) },
    { etichetta: "Ordine medio", valore: fmtEUR(d.scontrinoMedio) },
  ]);
  riepilogo(r, [
    { etichetta: "Vs periodo precedente", valore: pctSegno(d.trendPercentage), tono: tono(d.trendPercentage) },
    { etichetta: "Mese su mese", valore: pctSegno(d.mom), tono: tono(d.mom) },
    { etichetta: "Cartoni", valore: fmtNum(d.cartoniTotali) },
    { etichetta: "Pezzi", valore: fmtNum(d.pezziTotali) },
  ], { protagonista: false });

  sezione(r, "Margine e sconti");
  tabella(r, {
    colonne: [{ titolo: "Voce" }, { titolo: "Valore", numero: true, larghezza: 45 }],
    righe: [
      ["Costo di acquisto", fmtEUR(d.costoAcquistoTotale)],
      ["Utile lordo", fmtEUR(d.utileLordo)],
      ["Margine", fmtPct(d.marginePercentuale)],
      ["Sconto a cascata medio", fmtPct(d.scontoCascataMedio)],
      ["Sconto globale medio", fmtPct(d.scontoMedio)],
    ],
    toni: [[null, null], [null, d.utileLordo < 0 ? "negativo" : null], [null, d.marginePercentuale < 0 ? "negativo" : null], [null, null], [null, null]],
  });

  const quota = (n: number) => (d.fatturatoTotale > 0 ? fmtPct((n / d.fatturatoTotale) * 100) : "N/D");
  const clienti = d.clientiKPI.slice(0, 15);
  sezione(r, "Clienti principali", `primi ${clienti.length} di ${fmtNum(d.clientiKPI.length)}`);
  tabella(r, {
    colonne: [{ titolo: "Cliente" }, { titolo: "Azienda", larghezza: 40, secondaria: true }, { titolo: "Ordini", numero: true, larghezza: 16 },
      { titolo: "Fatturato", numero: true, larghezza: 28 }, { titolo: "Quota", numero: true, larghezza: 16 }, { titolo: "Fatt. 2025", numero: true, larghezza: 28 }],
    righe: clienti.map((c) => [c.nome, c.azienda || "", fmtNum(c.ordini_count), fmtEUR(c.fatturato), quota(c.fatturato), c.fatturato_2025 == null ? "N/D" : fmtEUR(c.fatturato_2025)]),
    vuoto: "Nessun cliente nel periodo.",
  });

  const aziende = d.aziendeKPI.slice(0, 15);
  sezione(r, "Aziende", `primi ${aziende.length} di ${fmtNum(d.aziendeKPI.length)}`);
  tabella(r, {
    colonne: [{ titolo: "Azienda" }, { titolo: "Ordini", numero: true, larghezza: 18 }, { titolo: "Fatturato", numero: true, larghezza: 30 }, { titolo: "Quota", numero: true, larghezza: 18 }],
    righe: aziende.map((a) => [a.nome, fmtNum(a.ordini_count), fmtEUR(a.fatturato_totale), quota(a.fatturato_totale)]),
    vuoto: "Nessuna azienda nel periodo.",
  });

  const prodotti = d.prodottiKPI.slice(0, 20);
  sezione(r, "Prodotti più venduti", `primi ${prodotti.length} di ${fmtNum(d.prodottiKPI.length)}`);
  tabella(r, {
    colonne: [{ titolo: "Prodotto" }, { titolo: "Azienda", larghezza: 40, secondaria: true }, { titolo: "Pezzi", numero: true, larghezza: 20 }, { titolo: "Fatturato", numero: true, larghezza: 30 }],
    righe: prodotti.map((p) => [p.nome, p.azienda_nome, fmtNum(p.quantita_venduta), fmtEUR(p.fatturato_totale)]),
    vuoto: "Nessun prodotto venduto nel periodo.",
  });
  nota(r, "Stessi dati e filtri della pagina Analisi. Quota = fatturato sul totale del periodo. Fatt. 2025 = fatturato 2025 registrato sul cliente.");
  return r;
}

export function exportKPIToPDF(d: KPIExportData) {
  salva(reportKPI(d), nomeFile(`Analisi_${d.periodoLabel}`));
}
