import { describe, expect, it } from "vitest";
import {
  aggregaClientiPerProdotti,
  aggregaOrdini,
  aggregaProdotti,
  conta,
  euro,
  giorniPrima,
  nettoCascata,
  nomeConFormato,
  paroleRicerca,
  perQuestoCliente,
  prezzoAlPezzo,
  promoValida,
  punteggio,
  ripartisciTotale,
  scontiPredefiniti,
  scontoEquivalente,
  testoSconti,
  trovaAzienda,
  vantaggioPromo,
  type OrdineVendita,
} from "../../supabase/functions/_shared/chatCommerciale";
import { allocateRevenueByRiga } from "./metricsEngine";

// Strumenti dell'assistente commerciale (funzione chat-cliente): stessi calcoli dell'app.

describe("prezzi", () => {
  it("netto con sconti a cascata e sconto equivalente", () => {
    expect(nettoCascata(2, [10, 5, 0])).toBeCloseTo(1.71, 10);
    expect(scontoEquivalente([10, 5])).toBeCloseTo(14.5, 10);
    expect(testoSconti([10, 5, 0])).toBe("10+5%");
    expect(testoSconti([0, 0, 0])).toBe("");
    expect(testoSconti([2.5])).toBe("2,50%");
  });

  it("sconti predefiniti: del prodotto se presenti, altrimenti dell'azienda (come il modulo ordine)", () => {
    const az = { id: "a", nome: "Zuegg", default_sc1: 10, default_sc2: 5, default_sc3: 0 };
    expect(scontiPredefiniti({ id: "p", nome: "x", sc1_default: 0, sc2_default: 3 }, az)).toEqual([10, 3, 0]);
    expect(scontiPredefiniti({ id: "p", nome: "x" }, null)).toEqual([0, 0, 0]);
  });

  it("formato italiano e plurali", () => {
    expect(euro(12450.8)).toBe("12.450,80 €");
    expect(euro(1234.5)).toBe("1.234,50 €");
    expect(conta(1, "cliente", "clienti")).toBe("1 cliente");
    expect(conta(3, "cliente", "clienti")).toBe("3 clienti");
  });

  it("prezzo riferito al pezzo salvo listino a cartone o a kg", () => {
    expect(prezzoAlPezzo({ prezzo_riferimento: null })).toBe(true);
    expect(prezzoAlPezzo({ prezzo_riferimento: "bottiglia" })).toBe(true);
    expect(prezzoAlPezzo({ prezzo_riferimento: "cartone" })).toBe(false);
  });

  it("nome con formato senza ripetere la misura", () => {
    expect(nomeConFormato("Birra di Natale 75cl", "750ml")).toBe("Birra di Natale 75cl");
    expect(nomeConFormato("Prosecco DOC", "75 cl")).toBe("Prosecco DOC 75 cl");
  });
});

describe("ricerca", () => {
  it("parole senza accenti e articoli, con la radice per singolare/plurale", () => {
    expect(paroleRicerca("Gli spumanti brut della casa")).toEqual(["spumant", "brut", "casa"]);
    expect(paroleRicerca("Nettare pesca 200ml")).toEqual(["nettar", "pesc", "200ml"]);
    expect(paroleRicerca("")).toEqual([]);
  });

  it("punteggio: quante parole trova nel prodotto", () => {
    const parole = paroleRicerca("spumante extra dry");
    expect(punteggio("Spumante Extra Dry 75cl Toser", parole)).toBe(3);
    expect(punteggio("Prosecco brut", parole)).toBe(0);
  });

  it("azienda per nome anche parziale, senza indovinare tra due uguali", () => {
    const aziende = [{ nome: "Zuegg S.p.A." }, { nome: "Toser Vini S.P.A." }, { nome: "Schenk Italia S.P.A." }];
    expect(trovaAzienda("zuegg", aziende)?.nome).toBe("Zuegg S.p.A.");
    expect(trovaAzienda("Toser", aziende)?.nome).toBe("Toser Vini S.P.A.");
    expect(trovaAzienda("Borgo Molino", aziende)).toBeNull();
  });
});

const ordini: OrdineVendita[] = [
  {
    id: "o1", cliente_id: "c1", azienda_id: "a1", totale: 100, status: "completato", data_ordine: "2026-11-02",
    clienti: { nome: "Bar Uno", citta: "Siena" }, aziende: { nome: "Zuegg" },
    ordini_righe: [
      { prodotto_id: "p1", quantita_cartoni: 2, quantita_pezzi: 0, pezzi_per_cartone: 6, prezzo_unitario: 2, sc1: 10, prodotti: { nome: "Nettare mela", formato: "1L" } },
      { prodotto_id: "p2", quantita_cartoni: 1, quantita_pezzi: 0, pezzi_per_cartone: 24, prezzo_unitario: 1, prodotti: { nome: "Succo pera", formato: "200ml" } },
      { prodotto_id: "p1", quantita_cartoni: 1, pezzi_per_cartone: 6, prezzo_unitario: 0, is_omaggio: true },
    ],
  },
  {
    id: "o2", cliente_id: "c2", azienda_id: "a1", totale: 50, status: "spedito", data_ordine: "2026-10-01",
    clienti: { nome: "Bar Due", citta: "Prato" }, aziende: { nome: "Zuegg" },
    ordini_righe: [{ prodotto_id: "p1", quantita_cartoni: 4, pezzi_per_cartone: 6, prezzo_unitario: 2 }],
  },
  { id: "o3", cliente_id: "c1", azienda_id: "a1", totale: 999, status: "annullato", data_ordine: "2026-10-05", ordini_righe: [] },
  { id: "o4", cliente_id: "c1", azienda_id: "a1", totale: 999, status: "completato", deleted_at: "2026-10-06", data_ordine: "2026-10-05", ordini_righe: [] },
];

describe("aggregati di vendita", () => {
  it("quota del totale per riga identica a metricsEngine (omaggi a 0)", () => {
    const o = ordini[0];
    const nostra = ripartisciTotale(o);
    const app = allocateRevenueByRiga({ ...o, ordini_righe: o.ordini_righe!.map((r) => ({ ...r, prodotti: { pezzi_per_cartone: r.pezzi_per_cartone } })) });
    nostra.forEach((v, i) => expect(v).toBeCloseTo(app[i], 10));
    expect(nostra.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 10);
    expect(nostra[2]).toBe(0);
  });

  it("per azienda e per cliente: fatturato = ordini.totale, esclusi annullati e cestino", () => {
    const az = aggregaOrdini(ordini, "azienda");
    expect(az).toHaveLength(1);
    expect(az[0]).toMatchObject({ nome: "Zuegg", fatturato: 150, ordini: 2 });
    expect(az[0].clienti.size).toBe(2);
    const cli = aggregaOrdini(ordini, "cliente");
    expect(cli.map((c) => [c.nome, c.fatturato, c.ultimo])).toEqual([["Bar Uno", 100, "2026-11-02"], ["Bar Due", 50, "2026-10-01"]]);
  });

  it("per prodotto: cartoni e pezzi senza omaggi, netto medio ponderato sui pezzi", () => {
    const p1 = aggregaProdotti(ordini).find((a) => a.chiave === "p1")!;
    expect(p1.cartoni).toBe(6);
    expect(p1.pezzi).toBe(36);
    expect(p1.clienti.size).toBe(2);
    expect(p1.ordini).toBe(2);
    // 12 pz a 1,80 + 24 pz a 2,00 = 69,60 / 36
    expect(p1.valoreNettoPezzi / p1.pezziPagati).toBeCloseTo(69.6 / 36, 10);
    expect(aggregaProdotti(ordini, (id) => id !== "p1").map((a) => a.chiave)).toEqual(["p2"]);
  });

  it("chi compra un prodotto, dal cliente con più pezzi", () => {
    const lista = aggregaClientiPerProdotti(ordini, new Set(["p1"]));
    expect(lista.map((c) => [c.nome, c.extra, c.cartoni, c.ordini])).toEqual([["Bar Due", "Prato", 4, 1], ["Bar Uno", "Siena", 2, 1]]);
  });
});

describe("promozioni", () => {
  const promo = { id: "x", nome: "Natale", tipo: "sconto_percentuale", valore: 10, data_inizio: "2026-12-01", data_fine: "2026-12-31", attivo: true, tutti_clienti: false, cartoni_acquisto: 10, cartoni_omaggio: 1, canvass_clienti: [{ cliente_id: "c1" }] };
  it("valida oggi solo se attiva e nel periodo (o in un periodo aggiuntivo)", () => {
    expect(promoValida(promo, "2026-12-11")).toBe(true);
    expect(promoValida(promo, "2027-01-02")).toBe(false);
    expect(promoValida({ ...promo, attivo: false }, "2026-12-11")).toBe(false);
    expect(promoValida({ ...promo, canvass_periodi: [{ data_inizio: "2027-01-01", data_fine: "2027-01-31" }] }, "2027-01-02")).toBe(true);
  });
  it("per chi vale e cosa dà", () => {
    expect(perQuestoCliente(promo, "c1")).toBe("si");
    expect(perQuestoCliente(promo, "c2")).toBe("no");
    expect(perQuestoCliente({ ...promo, tutti_clienti: true }, "c2")).toBe("tutti");
    expect(vantaggioPromo(promo)).toBe("sconto 10% + 10+1 ct omaggio");
    expect(vantaggioPromo({ tipo: "prezzo_fisso", valore: 1.5 })).toBe("prezzo fisso 1,50 €");
  });
  it("date: n giorni prima", () => {
    expect(giorniPrima("2026-03-01", 1)).toBe("2026-02-28");
  });
});
