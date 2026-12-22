import { describe, expect, it } from "vitest";
import { buildAziendaColorMap, readableTextColor } from "./aziendaColor";

describe("Identità delle mandanti AMG", () => {
  const aziende = ["C&C", "Bibite Polara", "Maniva", "Casoni", "Zuegg", "Ricola",
    "Schenk Italia", "Cantine Quattro Valli", "Toser", "DOuMIX"].map(nome => ({ id: nome, nome }));

  it("riconosce le dieci mandanti indipendentemente dall'ordine", () => {
    const colori = buildAziendaColorMap([...aziende].reverse(), true);
    expect(aziende.map(({ id }) => colori.get(id))).toEqual([
      "#f7ca25", "#f47b16", "#30b5eb", "#788232", "#182f67",
      "#a2f51d", "#821c39", "#f21e23", "#000000", "#fa87ba",
    ]);
    expect(readableTextColor(colori.get("C&C")!)).toBe("#12141a");
    expect(readableTextColor(colori.get("Zuegg")!)).toBe("#ffffff");
  });

  it("dà la precedenza al colore registrato e conserva la palette dei design precedenti", () => {
    const colore = "#e42a17";
    const [prima] = aziende;
    expect(buildAziendaColorMap([{ ...prima, colore }], true).get(prima.id)).toBe(colore);
    expect(buildAziendaColorMap([prima]).get(prima.id)).toBe("hsl(var(--azienda-1))");
    expect(buildAziendaColorMap([{ id: "4", nome: "4Valli" }], true).get("4")).toBe("#f21e23");
  });
});
