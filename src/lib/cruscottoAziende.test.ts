import { describe, expect, it } from "vitest";
import { metricheAziende, ordinaAziende, variazionePct, type RigaAzienda } from "./cruscottoAziende";

describe("cruscotto aziende", () => {
  it("conta ordini, clienti attivi e ultimo ordine; le statistiche portano clienti ma non ordini", () => {
    const m = metricheAziende(
      [
        { azienda_id: "A", cliente_id: "c1", totale: 100, data_ordine: "2026-03-02" },
        { azienda_id: "A", cliente_id: "c1", totale: 50, data_ordine: "2026-05-10" },
        { azienda_id: "A", cliente_id: "c2", totale: 0, data_ordine: "2026-04-01" },
        { azienda_id: "B", cliente_id: "c3", totale: 10, data_ordine: null, created_at: "2026-01-05T10:00:00Z" },
      ],
      [{ azienda_id: "A", cliente_id: "c4", totale: 300 }, { azienda_id: "C", cliente_id: "c5", totale: 80 }],
    );
    expect(m.get("A")).toEqual({ ordini: 3, clientiAttivi: 2, ultimoOrdine: "2026-05-10" });
    expect(m.get("B")).toEqual({ ordini: 1, clientiAttivi: 1, ultimoOrdine: "2026-01-05" });
    expect(m.get("C")).toEqual({ ordini: 0, clientiAttivi: 1, ultimoOrdine: null });
  });

  it("variazione: denominatore zero o dato mancante = N/D", () => {
    expect(variazionePct(120, 100)).toBeCloseTo(20);
    expect(variazionePct(100, 0)).toBeNull();
    expect(variazionePct(0, 0)).toBeNull();
    expect(variazionePct(100, null)).toBeNull();
    expect(variazionePct(0, 50)).toBe(-100);
  });

  it("ordinamento: i dati N/D finiscono sempre in fondo", () => {
    const r = (id: string, fatturato: number | null, variazione: number | null): RigaAzienda => ({ id, nome: id, fatturato, precedente: null, variazione, clientiAttivi: null, ordini: null, provvigioni: null, ultimoOrdine: null });
    const righe = [r("a", 10, null), r("b", null, 5), r("c", 30, -2)];
    expect(ordinaAziende(righe, "fatturato").map((x) => x.id)).toEqual(["c", "a", "b"]);
    expect(ordinaAziende(righe, "crescita").map((x) => x.id)).toEqual(["b", "c", "a"]);
  });
});

import { provvigioniPerAzienda, segmentoCliente } from "./cruscottoAziende";
describe("provvigioni e segmenti", () => {
  it("somma per azienda nel periodo, esclude duplicati; senza importo = N/D", () => {
    const m = provvigioniPerAzienda([
      { companyId: "A", competence: "2026-03-01", gross: 10 },
      { companyId: "A", competence: "2026-04-01", gross: 5.5 },
      { companyId: "A", competence: "2025-12-31", gross: 99 },
      { companyId: "A", competence: "2026-05-01", gross: 7, fiscal: { duplicate_of: "x" } },
      { companyId: "B", competence: "2026-02-01", gross: null },
    ], "2026-01-01", "2026-12-22");
    expect(m.get("A")).toBeCloseTo(15.5);
    expect(m.get("B")).toBeNull();
    expect(m.has("C")).toBe(false);
  });
  it("segmenti con criteri espliciti", () => {
    expect(segmentoCliente(100, 0)).toBe("nuovo");
    expect(segmentoCliente(0, 100)).toBe("fermo");
    expect(segmentoCliente(120, 100)).toBe("crescita");
    expect(segmentoCliente(80, 100)).toBe("calo");
    expect(segmentoCliente(100, 100)).toBe("stabile");
  });
});
