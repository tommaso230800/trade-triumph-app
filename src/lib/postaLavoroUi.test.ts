import { describe, expect, it } from "vitest";
import {
  casellaPersonale, conteggiPosta, datiPosta, filtraPosta, postaNonAttiva, quandoPromemoria, quandoRicevuta,
} from "./postaLavoro";
import { confrontaListino } from "./confrontoListino";

describe("Posta di lavoro: profilo e filtri", () => {
  it("la casella esiste solo per il profilo autorizzato", () => {
    expect(casellaPersonale("tommaso")).toBe("tommasosalti@gmail.com");
    expect(casellaPersonale(" Tommaso ")).toBe("tommasosalti@gmail.com");
    expect(casellaPersonale("collega")).toBeNull();
    expect(casellaPersonale(null)).toBeNull();
  });

  const righe = [
    { id: "a", stato: "da_rivedere", categoria: "canvass", urgente: false },
    { id: "b", stato: "da_rivedere", categoria: "promemoria", urgente: true },
    { id: "c", stato: "fatta", categoria: "conferma_ordine", urgente: true },
    { id: "d", stato: "ignorata", categoria: "non_lavoro", urgente: false },
    { id: "e", stato: "errore", categoria: "da_classificare", urgente: false },
    { id: "f", stato: "da_rivedere", categoria: "non_lavoro", urgente: false },
  ];
  const ids = (r: { id: string }[]) => r.map((x) => x.id);

  it("da sistemare: aperte ed errori di lavoro, mai la posta non di lavoro", () => {
    expect(ids(filtraPosta(righe, "da_sistemare"))).toEqual(["a", "b", "e"]);
  });
  it("urgenti: solo quelle ancora aperte", () => {
    expect(ids(filtraPosta(righe, "urgenti"))).toEqual(["b"]);
  });
  it("filtro per tipo combinato con lo stato", () => {
    expect(ids(filtraPosta(righe, "tutte", "non_lavoro"))).toEqual(["d", "f"]);
    expect(ids(filtraPosta(righe, "fatte", "conferma_ordine"))).toEqual(["c"]);
  });
  it("conteggi coerenti con i filtri", () => {
    expect(conteggiPosta(righe)).toEqual({ da_sistemare: 3, urgenti: 1, fatte: 1, tutte: 6 });
  });
});

describe("Posta di lavoro: date e dati", () => {
  const ora = new Date("2026-12-03T15:00:00Z"); // 16:00 a Roma
  it("ricevuta oggi → ora, ieri → 'ieri', prima → giorno e mese", () => {
    expect(quandoRicevuta("2026-12-03T08:30:00Z", ora)).toBe("09:30");
    expect(quandoRicevuta("2026-12-02T20:00:00Z", ora)).toBe("ieri");
    expect(quandoRicevuta("2026-11-20T10:00:00Z", ora)).toBe("20 nov");
    expect(quandoRicevuta("2025-11-20T10:00:00Z", ora)).toBe("20 nov 2025");
    expect(quandoRicevuta("non-una-data", ora)).toBe("");
  });
  it("promemoria: data e ora proposte, altrimenti domani alle 9", () => {
    expect(quandoPromemoria("2026-12-10", "14:30", ora)).toBe("2026-12-10T14:30");
    expect(quandoPromemoria("2026-12-10", null, ora)).toBe("2026-12-10T09:00");
    expect(quandoPromemoria("10/12/2026", null, ora)).toBe("2026-12-04T09:00");
    expect(quandoPromemoria(null, null, ora)).toBe("2026-12-04T09:00");
  });
  it("dati salvati letti in modo tollerante", () => {
    expect(datiPosta(null)).toEqual({ classificazione: {}, candidati: [] });
    const c = { ordine_id: "o1", codice: "ORD-2026-0047", data_ordine: "2026-11-30", totale: 100.8 };
    expect(datiPosta({ classificazione: { categoria: "canvass" }, conferma: { candidati: [c] } })).toEqual({ classificazione: { categoria: "canvass" }, candidati: [c] });
  });
  it("riconosce la tabella non ancora creata", () => {
    expect(postaNonAttiva({ code: "42P01" })).toBe(true);
    expect(postaNonAttiva({ code: "PGRST205" })).toBe(true);
    expect(postaNonAttiva({ message: 'relation "public.posta_lavoro" does not exist' })).toBe(true);
    expect(postaNonAttiva({ code: "PGRST301", message: "JWT expired" })).toBe(false);
    expect(postaNonAttiva(null)).toBe(false);
  });
});

describe("Confronto listino con il catalogo", () => {
  const catalogo = [
    { id: "p1", codice: "A-01", nome: "Succo pesca", formato: "200ml", prezzo_listino: 1.0 },
    { id: "p2", codice: "A-02", nome: "Succo pera", formato: "200ml", prezzo_listino: 2.0 },
    { id: "p3", codice: null, nome: "Tè limone", formato: "1L", prezzo_listino: 0 },
    { id: "p4", codice: "A-04", nome: "Acqua", formato: "50cl", prezzo_listino: 0.5 },
  ];
  it("separa variati, invariati, nuovi e senza prezzo", () => {
    const e = confrontaListino(catalogo, [
      { codice: "a01", nome: "Succo pesca", formato: "200ml", prezzo_listino: 1.1 },
      { codice: "A-02", nome: "Succo pera", formato: "200ml", prezzo_listino: 2.004 },
      { codice: null, nome: "Tè Limone", formato: "1l", prezzo_listino: 1.5 },
      { codice: "A-04", nome: "Acqua", formato: "50cl", prezzo_listino: null },
      { codice: "Z-99", nome: "Nuovo", formato: null, prezzo_listino: 3 },
      { codice: "A-01", nome: "Succo pesca (doppione)", formato: "200ml", prezzo_listino: 9 },
    ]);
    expect(e.invariati).toBe(1);
    expect(e.nuovi).toBe(1);
    expect(e.senzaPrezzo).toBe(1);
    expect(e.variati.map((v) => [v.prodotto_id, v.prima, v.dopo])).toEqual([
      ["p1", 1, 1.1],
      ["p3", 0, 1.5],
    ]);
    expect(e.variati[0].variazione).toBeCloseTo(10, 6);
    expect(e.variati[1].variazione).toBeNull();
  });
});
