import { describe, expect, it } from "vitest";
import {
  kinds,
  readClassification,
} from "../../supabase/functions/sync-email-orders/classification";

describe("Elementi commerciali privati", () => {
  const base = {
    tipo: "attivita",
    titolo: "Rispondere alla mandante",
    verifica: false,
  };
  it("scarta anche gli elementi suggeriti per un messaggio classificato personale", () => {
    expect(readClassification({ lavoro: false, elementi: [base] }, 1)).toEqual(
      [],
    );
  });
  it("distingue classificazione fallita e posta di lavoro informativa", () => {
    expect(() => readClassification({}, 0)).toThrow();
    expect(readClassification({ lavoro: true, elementi: [] }, 0)).toEqual([]);
  });
  it.each(kinds)("riconosce %s anche dal solo testo", (tipo) => {
    const [item] = readClassification(
      { lavoro: true, elementi: [{ ...base, tipo }] },
      0,
    );
    expect(item).toMatchObject({ tipo, scadenza: null, indice_file: null });
  });
  it("mantiene distinti più adempimenti e le loro date", () => {
    const items = readClassification(
      {
        lavoro: true,
        elementi: [
          { ...base, tipo: "listino", indice_file: 0 },
          { ...base, tipo: "sollecito", scadenza: "2026-12-05", ora: "11:30" },
        ],
      },
      1,
    );
    expect(items[0]).toMatchObject({ indice_file: 0, scadenza: null });
    expect(items[1]).toMatchObject({ scadenza: "2026-12-05", ora: "11:30" });
  });
  it("non inventa date o documenti per riferimenti non validi", () => {
    const [item] = readClassification(
      {
        lavoro: true,
        elementi: [{ ...base, scadenza: "2026-02-31", indice_file: 4 }],
      },
      1,
    );
    expect(item).toMatchObject({
      scadenza: null,
      indice_file: null,
      verifica: true,
    });
  });
});
