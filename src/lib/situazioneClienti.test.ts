import { describe, it, expect } from "vitest";
import { quandoFa, ritardoPerCliente, ultimoOrdinePerCliente, variazioneAnnua } from "./situazioneClienti";

describe("situazione clienti nell'elenco", () => {
  it("ultimo ordine: la data più recente per cliente, con la stessa data economica della scheda", () => {
    const m = ultimoOrdinePerCliente([
      { cliente_id: "a", data_ordine: "2026-03-01" },
      { cliente_id: "a", data_ordine: "2026-11-20" },
      { cliente_id: "b", data_ordine: null, data_conferma: "2026-05-02", created_at: "2026-05-01T10:00:00Z" },
      { cliente_id: null, data_ordine: "2026-12-01" },
    ]);
    expect(m.get("a")).toBe("2026-11-20");
    expect(m.get("b")).toBe("2026-05-02");
    expect(m.size).toBe(2);
  });
  it("variazione: solo se l'anno scorso c'era fatturato", () => {
    expect(variazioneAnnua(1100, 1000)).toBeCloseTo(10);
    expect(variazioneAnnua(0, 500)).toBe(-100);
    expect(variazioneAnnua(800, 0)).toBeNull();
  });
  it("ritardo: il fornitore più in ritardo, ignorando chi è in regola", () => {
    const m = ritardoPerCliente([
      { cliente_id: "a", giorni_ritardo: 4, azienda_nome: "Zuegg" },
      { cliente_id: "a", giorni_ritardo: 15.4, azienda_nome: "Ricola" },
      { cliente_id: "b", giorni_ritardo: 0, azienda_nome: "Polara" },
      { cliente_id: "c", giorni_ritardo: -3, azienda_nome: "Polara" },
    ]);
    expect(m.get("a")).toEqual({ giorni: 15, aziende: ["Zuegg", "Ricola"] });
    expect(m.has("b")).toBe(false);
    expect(m.has("c")).toBe(false);
  });
  it("quando: oggi, ieri, giorni fa, poi data breve", () => {
    const oggi = new Date(2026, 11, 14);
    expect(quandoFa("2026-12-14", oggi)).toBe("oggi");
    expect(quandoFa("2026-12-13", oggi)).toBe("ieri");
    expect(quandoFa("2026-12-02", oggi)).toBe("12 gg fa");
    expect(quandoFa("2026-03-05", oggi)).toBe("05/03/26");
    expect(quandoFa(null, oggi)).toBeNull();
  });
});
