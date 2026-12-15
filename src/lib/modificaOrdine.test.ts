import { describe, expect, it } from "vitest";
import {
  confezioneRiga,
  differenzePrezzoCliente,
  differenzeRighe,
  righeIncompatibili,
  subtotaleRiga,
  totaleDaSalvare,
  totaleMerce,
  type RigaModifica,
} from "./modificaOrdine";

const riga = (o: Partial<RigaModifica> = {}): RigaModifica => ({
  id: "r1", prodotto_id: "p1", quantita_pezzi: 0, quantita_cartoni: 2, pezzi_per_cartone: 6,
  prezzo_unitario: 2, sc1: 0, sc2: 0, sc3: 0, ...o,
});

describe("modifica ordine", () => {
  it("2 cartoni da 6 a 2 € = 12 pezzi e 24 €, anche se il catalogo passa a 12", () => {
    const { ppc, daCatalogo } = confezioneRiga(6, 12);
    expect(ppc).toBe(6);
    expect(daCatalogo).toBe(false);
    const r = riga({ pezzi_per_cartone: ppc });
    expect(subtotaleRiga(r)).toBe(24);
    expect(totaleMerce([r], 0, 0)).toBe(24);
  });

  it("usa il catalogo solo per righe storiche senza confezione, e lo segnala", () => {
    expect(confezioneRiga(null, 12)).toEqual({ ppc: 12, daCatalogo: true });
    expect(confezioneRiga(0, null)).toEqual({ ppc: 1, daCatalogo: true });
  });

  it("gli omaggi valgono zero anche con un vecchio prezzo residuo", () => {
    expect(subtotaleRiga(riga({ is_omaggio: true, prezzo_unitario: 5 }))).toBe(0);
  });

  it("sconti a cascata e sconto merce", () => {
    const r = riga({ sc1: 10, sc2: 10 });
    expect(subtotaleRiga(r)).toBeCloseTo(19.44, 6);
    expect(totaleMerce([r], 10, 1.5)).toBeCloseTo(19.44 * 0.9 - 1.5, 6);
  });

  it("cambio della sola testata: nessuna riga riscritta, totale registrato invariato", () => {
    const o = [riga()];
    const d = differenzeRighe(o, [riga()]);
    expect(d.cambiate).toBe(false);
    expect(totaleDaSalvare({ righe: [riga()], righeCambiate: false, scontoPct: 0, scontoMerce: 0, scontoPctPrima: 0, scontoMercePrima: 0 })).toBeNull();
  });

  it("ordine storico senza righe mantiene il totale anche se cambiano gli sconti", () => {
    expect(totaleDaSalvare({ righe: [], righeCambiate: false, scontoPct: 5, scontoMerce: 0, scontoPctPrima: 0, scontoMercePrima: 0 })).toBeNull();
  });

  it("riga cambiata: ricalcola totale e pezzi (omaggi esclusi dai pezzi venduti)", () => {
    const corr = [riga({ quantita_cartoni: 3 }), riga({ id: "o1", is_omaggio: true, prezzo_unitario: 0, quantita_cartoni: 1, isNew: true })];
    const d = differenzeRighe([riga()], corr);
    expect(d.aggiornate.map((r) => r.id)).toEqual(["r1"]);
    expect(d.nuove.map((r) => r.id)).toEqual(["o1"]);
    expect(totaleDaSalvare({ righe: corr, righeCambiate: d.cambiate, scontoPct: 0, scontoMerce: 0, scontoPctPrima: 0, scontoMercePrima: 0 })).toEqual({ totale: 36, prodotti: 18 });
  });

  it("riga tolta esplicitamente compare tra le rimosse", () => {
    expect(differenzeRighe([riga(), riga({ id: "r2" })], [riga()]).rimosse).toEqual(["r2"]);
  });

  it("cambio azienda: elenca i prodotti di un'altra mandante o fuori catalogo", () => {
    const az = new Map([["p1", "A"], ["p2", "B"]]);
    const righe = [riga(), riga({ id: "r2", prodotto_id: "p2" }), riga({ id: "r3", prodotto_id: "p3" })];
    expect(righeIncompatibili(righe, "A", (id) => az.get(id)).map((r) => r.id)).toEqual(["r2", "r3"]);
    expect(righeIncompatibili(righe, "", (id) => az.get(id))).toEqual([]);
  });

  it("cambio cliente: propone il riservato del nuovo, non porta con sé quello del vecchio", () => {
    const righe = [
      { id: "a", prodotto_id: "p1", prezzo_unitario: 2 },
      { id: "b", prodotto_id: "p2", prezzo_unitario: 1.5 },
      { id: "c", prodotto_id: "p3", prezzo_unitario: 4 },
    ];
    const diff = differenzePrezzoCliente({
      righe,
      riservatiNuovo: new Map([["p1", 1.8]]),
      riservatiVecchio: new Map([["p2", 1.5]]),
      prezzoSenzaRiservati: (id) => (id === "p2" ? 1.9 : 4),
    });
    expect(diff).toEqual([
      { id: "a", attuale: 2, proposto: 1.8, motivo: "riservato_nuovo" },
      { id: "b", attuale: 1.5, proposto: 1.9, motivo: "riservato_vecchio" },
    ]);
  });
});
