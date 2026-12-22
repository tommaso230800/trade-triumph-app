import { describe, expect, it } from "vitest";
import { RigheDaVerificare, righeGiaPresenti, verificaRigheCreate, eGiaSalvato, messaggioErroreSalvataggio, nuovoIdOrdine } from "./salvataggioOrdine";

describe("salvataggio ordine", () => {
  it("genera ID ordine validi e diversi", () => {
    const a = nuovoIdOrdine(); const b = nuovoIdOrdine();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a).not.toBe(b);
  });
  it("riconosce un ordine già salvato al secondo tentativo", () => {
    expect(eGiaSalvato({ code: "23505", message: "duplicate key value violates unique constraint \"ordini_pkey\"" })).toBe(true);
    expect(eGiaSalvato({ status: 409 })).toBe(true);
    expect(eGiaSalvato({ code: "42501" })).toBe(false);
    expect(eGiaSalvato(null)).toBe(false);
  });
  it("spiega l'errore senza testo tecnico e dice che i dati restano", () => {
    expect(messaggioErroreSalvataggio(new TypeError("Failed to fetch"))).toMatch(/restano qui/);
    expect(messaggioErroreSalvataggio({ message: "permission denied" })).toMatch(/restano qui/);
  });
});

describe("conferma dopo tutte le righe", () => {
  it("riconosce una risposta completa per la testata corretta", () => {
    const id = nuovoIdOrdine();
    const righe = [1, 2].map(() => ({ id: nuovoIdOrdine(), ordine_id: id }));
    expect(() => verificaRigheCreate(id, 2, righe)).not.toThrow();
    for (const risposta of [null, [], righe.slice(1), [righe[0], righe[0]]]) {
      expect(() => verificaRigheCreate(id, 2, risposta)).toThrow(RigheDaVerificare);
    }
    expect(() => verificaRigheCreate(nuovoIdOrdine(), 2, righe)).toThrow(RigheDaVerificare);
    expect(() => verificaRigheCreate(id, 0, [])).toThrow(RigheDaVerificare);
  });

  it("su ripresa distingue tutte le righe, nessuna riga e lettura incerta", () => {
    expect(righeGiaPresenti({ count: 2, error: null }, 2)).toBe(true);
    expect(righeGiaPresenti({ count: 0, error: null }, 2)).toBe(false);
    for (const count of [1, 3, null]) {
      expect(() => righeGiaPresenti({ count, error: null }, 2)).toThrow(RigheDaVerificare);
    }
    expect(() => righeGiaPresenti({ count: 0, error: new Error() }, 2)).toThrow(RigheDaVerificare);
  });
});
