import { describe, expect, it } from "vitest";
import { eGiaSalvato, messaggioErroreSalvataggio, nuovoIdOrdine } from "./salvataggioOrdine";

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
