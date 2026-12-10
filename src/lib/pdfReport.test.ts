import { describe, expect, it } from "vitest";
import { chiudi, dataIt, nomeFile } from "@/lib/pdfReport";
import { reportOrdini } from "@/lib/exportOrdiniPdf";
import { periodoProvvigioniLabel, reportProvvigioni } from "@/lib/exportProvvigioniPdf";
import { reportKPI } from "@/lib/exportKPI";

const ordine = (i: number, status: string) => ({
  codice: `ORD-${i}`, data_ordine: `2026-0${(i % 9) + 1}-10`, totale: 100 + i, status, verificato_conferma: i % 2 === 0,
  clienti: { nome: `Cliente ${i}` }, aziende: { nome: "Ricola" },
});

describe("report PDF", () => {
  it("date e nomi file in formato italiano, senza fuso", () => {
    expect(dataIt("2026-03-07")).toBe("07/03/2026");
    expect(dataIt("2026-03-07T23:30:00Z")).toBe("07/03/2026");
    expect(dataIt(null)).toBe("N/D");
    expect(nomeFile("Analisi_Marzo 2026", new Date(2026, 11, 10))).toBe("Analisi_Marzo_2026_2026-12-10.pdf");
  });

  it("ordini: molte righe su più pagine, anche elenco vuoto", () => {
    const molti = reportOrdini(Array.from({ length: 80 }, (_, i) => ordine(i, i % 7 === 0 ? "annullato" : "completato")) as never);
    expect(molti.doc.getNumberOfPages()).toBeGreaterThan(1);
    expect(chiudi(molti).byteLength).toBeGreaterThan(1000);
    expect(() => chiudi(reportOrdini([]))).not.toThrow();
  });

  it("provvigioni: periodo leggibile (mese 0-11 come nel filtro)", () => {
    expect(periodoProvvigioniLabel({ tipo: "mese", year: 2026, month: 0 })).toBe("Gennaio 2026");
    expect(periodoProvvigioniLabel({ tipo: "trimestre", year: 2026, quarter: 3 })).toBe("Q3 2026");
    expect(periodoProvvigioniLabel({ tipo: "tutti" })).toBe("Tutti i periodi");
    expect(() => chiudi(reportProvvigioni([], { periodo: "Anno 2026" }))).not.toThrow();
  });

  it("analisi: senza dati e senza anno precedente non si rompe", () => {
    const vuoto = { periodoLabel: "2026", fatturatoTotale: 0, ordiniTotali: 0, cartoniTotali: 0, pezziTotali: 0, scontrinoMedio: 0, scontoMedio: 0, scontoCascataMedio: 0,
      scontoMerceMedio: 0, costoAcquistoTotale: 0, utileLordo: 0, marginePercentuale: 0, trendPercentage: 0, mom: 0, yoy: 0, yoyPrevFatturato: 0, clientiKPI: [], prodottiKPI: [], aziendeKPI: [] };
    expect(chiudi(reportKPI(vuoto)).byteLength).toBeGreaterThan(1000);
  });
});
