import { describe, expect, it } from "vitest";
import { componiDatiWidget, percorsoDaLink } from "./widgetIphone";

describe("percorsoDaLink", () => {
  it("traduce solo i link ammessi", () => {
    expect(percorsoDaLink("amghoreca://ordini/nuovo")).toBe("/ordini?nuovo=1");
    expect(percorsoDaLink("amghoreca://cerca/")).toBe("/clienti?cerca=1");
    expect(percorsoDaLink("AMGHORECA://Promemoria")).toBe("/promemoria");
    expect(percorsoDaLink("amghoreca://impostazioni")).toBeNull();
    expect(percorsoDaLink("https://evil.example/ordini/nuovo")).toBeNull();
    expect(percorsoDaLink("amghoreca://ordini/nuovo?x=1")).toBeNull();
  });
});

describe("componiDatiWidget", () => {
  it("conta ordini in attesa e promemoria scaduti o di oggi, senza inventare valori", () => {
    const d = componiDatiWidget({
      fatturatoMese: 12450.8,
      fatturatoAnnoScorso: null,
      variazionePct: null,
      ordini: [{ status: "in_attesa" }, { status: "spedito" }, { status: "in_attesa" }, { status: "annullato" }],
      promemoria: [
        { titolo: "Domani", stato: "da_fare", data_promemoria: "2026-12-17" },
        { titolo: "Oggi", stato: "da_fare", data_promemoria: "2026-12-16T09:00:00" },
        { titolo: "Ieri", stato: "da_fare", data_promemoria: "2026-12-15" },
        { titolo: "Fatto", stato: "fatto", data_promemoria: "2026-12-10" },
        { titolo: "Senza data", stato: "da_fare", data_promemoria: null },
      ],
      oggi: new Date(2026, 11, 16, 10, 0),
    });
    expect(d.ordiniInAttesa).toBe(2);
    expect(d.promemoriaOggi).toBe(2);
    expect(d.promemoriaTitoli).toEqual(["Ieri", "Oggi"]);
    expect(d.fatturatoAnnoScorso).toBeNull();
    expect(d.variazionePct).toBeNull();
    expect(d.mese).toBe("dicembre 2026");
  });
});
