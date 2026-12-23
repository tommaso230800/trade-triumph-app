import { describe, expect, it } from "vitest";
import { righeDaSelezione } from "./presentazione";

describe("dalla presentazione alla bozza d'ordine", () => {
  it("porta solo prodotti in catalogo, una volta sola, a zero cartoni", () => {
    expect(righeDaSelezione(["a", "b", "a", "eliminato"], [{ id: "a" }, { id: "b" }, { id: "c" }])).toEqual([
      { prodotto_id: "a", quantita_cartoni: 0 },
      { prodotto_id: "b", quantita_cartoni: 0 },
    ]);
  });
  it("nessuna selezione, nessuna riga", () => {
    expect(righeDaSelezione([], [{ id: "a" }])).toEqual([]);
  });
});
