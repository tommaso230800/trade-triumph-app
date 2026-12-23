import { describe, expect, it } from "vitest";
import { calcolaPallet, cartoniProdotto, configurazioneAttendibile, dettaglioPallet } from "./pallet";

const cfg = { cartoniPerStrato: 10, strati: 5 };

describe("pallet 10 cartoni per strato × 5 strati", () => {
  it("37 cartoni: 3 strati pieni, 7 nel quarto, 3 allo strato, 13 al pallet", () => {
    const r = calcolaPallet(37, 0, cfg);
    expect(r).toMatchObject({ stato: "ok", perPallet: 50, palletCompleti: 0, palletTotali: 1, mancantiStrato: 3, mancantiPallet: 13 });
    const d = dettaglioPallet(0, 37, 0, cfg)!;
    expect(d.stratiPieni).toBe(3);
    expect(d.cartoniStratoParziale).toBe(7);
    expect(d.strati).toHaveLength(4);
    expect(d.strati[3]).toEqual({ venduti: 7, omaggio: 0, vuoti: 3 });
  });

  it("0 cartoni: quantità da completare, nessun disegno", () => {
    expect(calcolaPallet(0, 0, cfg)).toEqual({ stato: "quantita_mancante", perPallet: 50 });
    expect(dettaglioPallet(0, 0, 0, cfg)).toBeNull();
  });

  it("50 cartoni: pallet completo e nessuna aggiunta da suggerire", () => {
    const r = calcolaPallet(50, 0, cfg);
    expect(r).toMatchObject({ stato: "ok", palletCompleti: 1, palletTotali: 1, mancantiStrato: 0, mancantiPallet: 0 });
    expect(dettaglioPallet(0, 50, 0, cfg)).toMatchObject({ stratiPieni: 5, cartoniStratoParziale: 0 });
    expect(dettaglioPallet(1, 50, 0, cfg)).toBeNull();
  });

  it("51 cartoni: un pallet completo e un cartone sul secondo", () => {
    const r = calcolaPallet(51, 0, cfg);
    expect(r).toMatchObject({ palletCompleti: 1, palletTotali: 2, mancantiStrato: 9, mancantiPallet: 49 });
    expect(dettaglioPallet(1, 51, 0, cfg)).toMatchObject({ cartoni: 1, stratiPieni: 0, cartoniStratoParziale: 1 });
  });

  it("strato chiuso ma pallet aperto: propone solo il pallet", () => {
    expect(calcolaPallet(40, 0, cfg)).toMatchObject({ mancantiStrato: 0, mancantiPallet: 10 });
  });

  it("omaggi: viaggiano sul pallet ma restano distinti dai venduti", () => {
    const r = calcolaPallet(35, 2, cfg);
    expect(r).toMatchObject({ cartoni: 37, mancantiStrato: 3, mancantiPallet: 13 });
    const d = dettaglioPallet(0, 35, 2, cfg)!;
    expect(d).toMatchObject({ venduti: 35, omaggio: 2 });
    expect(d.strati[3]).toEqual({ venduti: 5, omaggio: 2, vuoti: 3 });
  });
});

describe("dati mancanti e più prodotti", () => {
  it("configurazione assente, a zero o lasciata a 1 × 1: da completare", () => {
    for (const c of [{}, { cartoniPerStrato: 0, strati: 5 }, { cartoniPerStrato: 1, strati: 1 }, { cartoniPerStrato: 2.5, strati: 4 }, { cartoniPerStrato: null, strati: null }]) {
      expect(configurazioneAttendibile(c)).toBe(false);
      expect(calcolaPallet(37, 0, c)).toEqual({ stato: "configurazione_mancante" });
    }
  });

  it("ogni prodotto conta i propri cartoni: nessun pallet misto", () => {
    const righe = [
      { prodotto_id: "a", quantita_cartoni: 37 },
      { prodotto_id: "a", quantita_cartoni: 5, is_omaggio: true },
      { prodotto_id: "b", quantita_cartoni: 20 },
    ];
    expect(cartoniProdotto(righe, "a")).toEqual({ venduti: 37, omaggio: 5 });
    expect(cartoniProdotto(righe, "b")).toEqual({ venduti: 20, omaggio: 0 });
    expect(calcolaPallet(20, 0, { cartoniPerStrato: 8, strati: 6 })).toMatchObject({ perPallet: 48, mancantiStrato: 4, mancantiPallet: 28 });
  });
});
