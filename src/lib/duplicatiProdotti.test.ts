import { describe, expect, it } from "vitest";
import { normalizzaNome, trovaDuplicatiProdotti, type ProdottoConfronto } from "./duplicatiProdotti";

const p = (o: Partial<ProdottoConfronto>): ProdottoConfronto => ({ id: "x", azienda_id: "A", nome: "X", codice: null, prezzo_listino: 1, pezzi_per_cartone: 6, formato: null, brand_id: null, ...o });

describe("duplicati prodotti", () => {
  it("normalizza accenti, punteggiatura e decimali", () => {
    expect(normalizzaNome("Tè  freddo PESCA 0,33L")).toBe("te freddo pesca 0.33l");
  });
  it("trova stesso codice e stesso nome, elenca le differenze, non mescola aziende", () => {
    const g = trovaDuplicatiProdotti([
      p({ id: "1", codice: "SF1", nome: "Succo pera" }),
      p({ id: "2", codice: "sf1 ", nome: "Succo pera 200ml", prezzo_listino: 1.2 }),
      p({ id: "3", nome: "Tè freddo pesca" }),
      p({ id: "4", nome: "te freddo  pesca", pezzi_per_cartone: 24 }),
      p({ id: "5", azienda_id: "B", nome: "Tè freddo pesca" }),
      p({ id: "6", nome: "Tè freddo pesca", deleted_at: "2026-01-01" }),
    ]);
    expect(g).toHaveLength(2);
    const cod = g.find((x) => x.motivo === "stesso_codice")!;
    expect(cod.prodotti.map((x) => x.id)).toEqual(["1", "2"]);
    expect(cod.differenze.map((d) => d.campo)).toEqual(["nome", "codice", "prezzo"]);
    const nome = g.find((x) => x.motivo === "stesso_nome")!;
    expect(nome.prodotti.map((x) => x.id)).toEqual(["3", "4"]);
    expect(nome.differenze.find((d) => d.campo === "pezzi per cartone")?.valori).toEqual(["6", "24"]);
  });
});
