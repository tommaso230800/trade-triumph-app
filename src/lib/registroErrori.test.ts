import { describe, it, expect, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { daIgnorare, messaggioErrore, nomeOperazione, raggruppaErrori } from "./registroErrori";

describe("registro errori", () => {
  it("messaggio leggibile da qualsiasi errore", () => {
    expect(messaggioErrore(new Error("Ordine non salvato"))).toBe("Ordine non salvato");
    expect(messaggioErrore({ message: "violates row-level security", details: "ordini" })).toBe("violates row-level security · ordini");
    expect(messaggioErrore("testo")).toBe("testo");
    expect(messaggioErrore(null)).toBe("Errore sconosciuto");
  });
  it("ignora rete assente e richieste annullate", () => {
    expect(daIgnorare(new Error("Failed to fetch"), false)).toBe(true);
    expect(daIgnorare({ name: "AbortError" }, true)).toBe(true);
    expect(daIgnorare(new Error("x"), true)).toBe(false);
  });
  it("nome dell'operazione dalla chiave", () => {
    expect(nomeOperazione(["ordini", { anno: 2026 }])).toBe("ordini");
    expect(nomeOperazione(undefined)).toBeNull();
  });
  it("raggruppa gli errori uguali tenendo il più recente", () => {
    const g = raggruppaErrori([
      { id: "3", source: "salvataggio", message: "A", created_at: "2026-12-14T10:00:00Z" },
      { id: "2", source: "salvataggio", message: "A", created_at: "2026-12-13T10:00:00Z" },
      { id: "1", source: "caricamento", message: "A", created_at: "2026-12-12T10:00:00Z" },
    ]);
    expect(g.map((x) => [x.id, x.volte])).toEqual([["3", 2], ["1", 1]]);
  });
});
