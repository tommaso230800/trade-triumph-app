import { describe, expect, it } from "vitest";
import { designIniziale, isDesign } from "./useTheme";

describe("designIniziale", () => {
  it("la scelta del profilo vince su quella del dispositivo", () => {
    expect(designIniziale("tremor", "pannelli", "classico")).toBe("tremor");
  });
  it("senza scelta di profilo usa l'ultima di quel profilo su questo dispositivo", () => {
    expect(designIniziale(undefined, "unslop", "pannelli")).toBe("unslop");
  });
  it("chi non ha mai scelto mantiene la vista attuale del dispositivo", () => {
    expect(designIniziale(undefined, null, "pannelli")).toBe("pannelli");
  });
  it("valori sconosciuti ricadono sul Classico", () => {
    expect(designIniziale("viola", "x", null)).toBe("classico");
    expect(isDesign("classico")).toBe(true);
    expect(isDesign("dark")).toBe(false);
  });
});
