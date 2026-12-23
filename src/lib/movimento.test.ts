import { afterEach, describe, expect, it, vi } from "vitest";
import { movimentoRidotto } from "./movimento";

const finto = (salvato: string | null, dispositivo: boolean) => {
  vi.stubGlobal("localStorage", { getItem: () => salvato, setItem: () => {}, removeItem: () => {} });
  vi.stubGlobal("window", { matchMedia: () => ({ matches: dispositivo }) });
};

describe("meno movimento", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("vale con l'interruttore dell'app anche se il dispositivo non lo chiede", () => {
    finto("1", false);
    expect(movimentoRidotto()).toBe(true);
  });
  it("vale con l'impostazione del dispositivo anche a interruttore spento", () => {
    finto(null, true);
    expect(movimentoRidotto()).toBe(true);
  });
  it("spento quando nessuno dei due lo chiede", () => {
    finto(null, false);
    expect(movimentoRidotto()).toBe(false);
  });
});
