import { describe, it, expect } from "vitest";
import { aggiungiRecente, leggiRecenti, modelloRicerca, salvaRecente, sembraNumero, MAX_RECENTI, type Recente } from "./ricercaInterna";

const r = (id: string): Recente => ({ tipo: "cliente", id, nome: `Cliente ${id}`, percorso: `/clienti/${id}` });

describe("ricerca interna", () => {
  it("toglie i caratteri che rompono i filtri e protegge i jolly", () => {
    expect(modelloRicerca("Bar (Roma), centro")).toBe("%Bar Roma centro%");
    expect(modelloRicerca("50%_sconto")).toBe("%50\\%\\_sconto%");
  });
  it("riconosce telefoni e partite IVA", () => {
    expect(sembraNumero("347 12")).toBe(true);
    expect(sembraNumero("Bar 12")).toBe(false);
  });
  it("recenti: in testa, senza doppioni, al massimo sei", () => {
    let l: Recente[] = [];
    for (const id of ["1", "2", "3", "4", "5", "6", "7"]) l = aggiungiRecente(l, r(id));
    expect(l.map((x) => x.id)).toEqual(["7", "6", "5", "4", "3", "2"]);
    expect(aggiungiRecente(l, r("4")).map((x) => x.id)).toEqual(["4", "7", "6", "5", "3", "2"]);
    expect(l.length).toBe(MAX_RECENTI);
  });
  it("memoria rovinata o assente: nessun errore", () => {
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    mem.set("ricerca_recenti", "{rotto");
    expect(leggiRecenti(storage)).toEqual([]);
    salvaRecente(r("9"), storage);
    expect(leggiRecenti(storage).map((x) => x.id)).toEqual(["9"]);
    expect(leggiRecenti(undefined)).toEqual([]);
  });
});
