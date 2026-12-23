import { describe, expect, it } from "vitest";
import { confezioneProdotto, disposizioneCartone, prezzoCartone, tipoConfezione } from "./confezione";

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

describe("confezione letta dal nome quando il formato tace", () => {
  it("espositore e vino solo se il nome lo dichiara", () => {
    expect(confezioneProdotto({ formato: null, nome: "ESPOSITORE RICOLA 36 pz - 2026" })).toEqual({ tipo: "espositore", daNome: true });
    expect(confezioneProdotto({ formato: null, nome: "RICOLA POCKET EXPOx36" })).toEqual({ tipo: "espositore", daNome: true });
    expect(confezioneProdotto({ formato: null, nome: "FF FISHERMAN DISPLAY SLIM X48" }).tipo).toBe("espositore");
    expect(confezioneProdotto({ formato: null, nome: "Montepulciano d'Abruzzo DOC" })).toEqual({ tipo: "vino", daNome: true });
    expect(confezioneProdotto({ formato: "", nome: "Prosecco DOC Brut" }).tipo).toBe("vino");
  });

  it("il formato scritto vince e i casi dubbi restano generici", () => {
    expect(confezioneProdotto({ formato: "Latta · 800 g", nome: "Pomodoro DOC" })).toEqual({ tipo: "latta", daNome: false });
    for (const nome of ["LIMONCELLO IGP SORRENTO 350GR/LT", "Rosso DOC bag in box 10 lt", "Cabernet varietale", "Export quality 500g", ""]) {
      expect(confezioneProdotto({ formato: null, nome })).toEqual({ tipo: "generico", daNome: false });
    }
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
