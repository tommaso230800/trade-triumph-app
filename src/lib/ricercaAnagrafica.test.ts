import { describe, expect, it } from "vitest";
import { cercaVoci, nomiOmonimi, normalizzaTesto } from "./ricercaAnagrafica";

const voci = [
  { value: "1", label: "Bar Centrale", searchTerms: ["Firenze", "IT01234567890"] },
  { value: "2", label: "Centrale del Latte", searchTerms: ["Prato"] },
  { value: "3", label: "Caffè Città", searchTerms: ["Siena"] },
  { value: "4", label: "C&C Wine S.r.l.", searchTerms: ["Pisa"] },
  { value: "5", label: "Bar Centrale", searchTerms: ["Lucca"] },
  { value: "6", label: "Enoteca Prince", searchTerms: ["PRINZ SRL"] },
];
const ids = (q: string) => cercaVoci(voci, q).map((r) => r.voce.value);

describe("ricerca anagrafica", () => {
  it("normalizza maiuscole, accenti, spazi e punteggiatura", () => {
    expect(normalizzaTesto("  Caffè   CITTÀ ")).toBe("caffe citta");
    expect(normalizzaTesto("C&C Wine S.r.l.")).toBe("c c wine s r l");
  });

  it("trova senza accenti e senza punteggiatura", () => {
    expect(ids("caffe citta")).toEqual(["3"]);
    expect(ids("cc wine")).toEqual(["4"]);
    expect(ids("C&C")).toContain("4");
  });

  it("mette prima chi inizia con il testo, poi chi lo contiene", () => {
    expect(ids("centrale")).toEqual(["2", "1", "5"]);
    expect(ids("bar centrale")[0]).toBe("1");
  });

  it("cerca in città, P.IVA e alias, dopo le corrispondenze nel nome", () => {
    expect(ids("lucca")).toEqual(["5"]);
    expect(ids("01234567890")).toEqual(["1"]);
    const r = cercaVoci(voci, "prinz");
    expect(r.map((x) => x.voce.value)).toEqual(["6"]);
    expect(r[0].daTermini).toBe(true);
  });

  it("più parole in qualsiasi ordine, anche tra nome e città", () => {
    expect(ids("centrale bar")).toEqual(["1", "5"]);
    expect(ids("bar lucca")).toEqual(["5"]);
    expect(cercaVoci([{ value: "x", label: "Enoteca Al Duomo" }], "enoteca duomo")).toHaveLength(1);
  });

  it("senza testo restituisce tutto in ordine alfabetico", () => {
    expect(ids("")).toHaveLength(voci.length);
    expect(ids("")[0]).toBe("1");
  });

  it("riconosce gli omonimi", () => {
    expect([...nomiOmonimi(voci)]).toEqual(["bar centrale"]);
  });

  it("regge oltre 1.000 voci", () => {
    const tante = Array.from({ length: 1500 }, (_, i) => ({ value: String(i), label: `Cliente ${i}` }));
    expect(cercaVoci(tante, "cliente 1499").map((r) => r.voce.value)[0]).toBe("1499");
    expect(cercaVoci(tante, "")).toHaveLength(1500);
  });
});
