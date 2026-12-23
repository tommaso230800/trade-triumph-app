import { describe, expect, it } from "vitest";
import { disposizioneCartone, prezzoCartone, tipoConfezione } from "./confezione";

describe("tipo di confezione dal formato", () => {
  it("riconosce solo la parola scritta nel formato", () => {
    expect(tipoConfezione("Latta · 800 g")).toBe("latta");
    expect(tipoConfezione("Vetro · 1550 g · sgocc. 1000 g")).toBe("vetro");
    expect(tipoConfezione("PET · 1 lt")).toBe("pet");
    expect(tipoConfezione("Busta · 1000 g")).toBe("busta");
    expect(tipoConfezione("Bustina · 2 g")).toBe("busta");
    expect(tipoConfezione("Secchiello · 5 kg")).toBe("secchiello");
    expect(tipoConfezione("Vasch. plast. · 25 g")).toBe("vaschetta");
  });

  it("millilitri e grammi da soli non indicano la forma", () => {
    for (const f of ["1000ml", "200ml", "320g", "3x200ml", "1L", "", null, undefined]) expect(tipoConfezione(f)).toBe("generico");
  });
});

describe("cartone aperto", () => {
  it("la griglia contiene sempre tutti i pezzi", () => {
    for (const n of [1, 6, 12, 24, 25, 48, 100, 240]) {
      const d = disposizioneCartone(n)!;
      expect(d.colonne * d.file * d.livelli).toBeGreaterThanOrEqual(n);
    }
    expect(disposizioneCartone(12)).toMatchObject({ livelli: 1 });
  });

  it("senza pezzi per cartone non c'è disegno", () => {
    expect(disposizioneCartone(0)).toBeNull();
    expect(disposizioneCartone(null)).toBeNull();
    expect(disposizioneCartone(2.5)).toBeNull();
  });

  it("prezzo del cartone = prezzo a pezzo × pezzi; N/D se manca un dato", () => {
    expect(prezzoCartone(1.25, 12)).toBe(15);
    expect(prezzoCartone(0.55, 24)).toBe(13.2);
    expect(prezzoCartone(0, 12)).toBeNull();
    expect(prezzoCartone(1.25, 0)).toBeNull();
  });
});
