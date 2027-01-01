import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultPeriodo, loadPeriodo, savePeriodo } from "./periodFilter";

const memoria = new Map<string, string>();
beforeEach(() => {
  memoria.clear();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (k: string) => memoria.get(k) ?? null,
      setItem: (k: string, v: string) => void memoria.set(k, v),
      removeItem: (k: string) => void memoria.delete(k),
    },
  });
});

describe("periodo memorizzato", () => {
  it("ricorda una scelta esplicita ma non il predefinito, che segue l'anno in corso", () => {
    savePeriodo({ kind: "month", year: 2026, month: 11 });
    expect(loadPeriodo()).toEqual({ kind: "month", year: 2026, month: 11 });
    savePeriodo(defaultPeriodo());
    expect(memoria.size).toBe(0);
    expect(loadPeriodo()).toEqual(defaultPeriodo());
  });
  it("il vecchio valore dell'anno prima non blocca la lista a gennaio", () => {
    memoria.set("amg_periodo_filtro_v1", "y:2026");
    expect(loadPeriodo()).toEqual(defaultPeriodo());
  });
});
