import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { leggiDatiImport } from "./datiImport";

// Dati inventati.
const zuegg = {
  tipo: "amg-import-zuegg-2026",
  ordini: [{ numero: "1", data: "2026-01-02", cliente: "PROVA SRL", localita: "PISA", riferimento: null, consegna: null, statoZuegg: "Chiuso", status: "completato", totale: 10, note: null, righe: [["P1", 1, 10, 0]] }],
  prodotti: [{ riga: 2, codice: "P1", nome: "Prova", marchio: "Zuegg", formato: "200ml", categoria: "Bar", prezzoCartone: 10 }],
};

describe("file degli import", () => {
  it("accetta solo il file giusto e completo", () => {
    expect(leggiDatiImport(JSON.stringify(zuegg), "zuegg").ordini).toHaveLength(1);
    expect(() => leggiDatiImport(JSON.stringify(zuegg), "ricola")).toThrow("Questo non è il file");
    expect(() => leggiDatiImport("ciao", "zuegg")).toThrow("Questo non è il file");
    expect(() => leggiDatiImport(JSON.stringify({ ...zuegg, prodotti: [] }), "zuegg")).toThrow("incompleto");
    expect(() => leggiDatiImport(JSON.stringify({ ...zuegg, ordini: [{ ...zuegg.ordini[0], totale: "10" }] }), "zuegg")).toThrow("incompleto");
    expect(() => leggiDatiImport(JSON.stringify({ ...zuegg, ordini: [{ ...zuegg.ordini[0], righe: [["P1", 1, 10]] }] }), "zuegg")).toThrow("incompleto");
  });

  it("nessun elenco di clienti o ordini torna nel codice pubblicato", () => {
    const file = (d: string): string[] => readdirSync(d).flatMap((n) => {
      const p = join(d, n);
      return statSync(p).isDirectory() ? file(p) : [p];
    });
    const sorgenti = file(join(process.cwd(), "src")).filter((p) => /\.(ts|tsx|json)$/.test(p) && !/\.test\.tsx?$|supabase[\\/]types\.ts$/.test(p));
    const sospetti = sorgenti.filter((p) => (readFileSync(p, "utf8").match(/\b(S\.?R\.?L|S\.?N\.?C|S\.?P\.?A)\.?["']/g) ?? []).length > 3);
    expect(sospetti).toEqual([]);
  });
});
