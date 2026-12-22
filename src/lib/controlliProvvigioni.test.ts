import { describe, expect, it } from "vitest";
import { controlliProvvigioni } from "./controlliProvvigioni";
import type { Commission } from "@/lib/fiscal/engine";

const base = (o: Partial<Commission>): Commission => ({ id: "x", source: "ordine", sourceId: "x", number: "1", companyId: "A", company: "A", customerId: null, customer: "", competence: "2026-03-01", competenceUntil: null, subjectId: null, mandateId: null, gross: 10, estimated: false, paidSnapshot: null, paidDate: null, status: "da_pagare", fiscal: {}, receipts: [], issues: [], revenue: 100, notes: null, ...o });

describe("controlliProvvigioni", () => {
  it("segnala righe senza importo, previste, da statistiche, duplicati e incassi oltre il maturato", () => {
    const r = controlliProvvigioni([
      base({ id: "1", gross: null }),
      base({ id: "2", estimated: true, gross: 5 }),
      base({ id: "3", source: "statistica", estimated: true, gross: 7 }),
      base({ id: "4", fiscal: { duplicate_of: "2" } }),
      base({ id: "5", gross: 10, receipts: [{ id: "r", source: "ordine", source_id: "5", received_on: "2026-04-01", gross_amount: 12, enasarco_withheld: null, bank_amount: null, verification: "ok" }] }),
      base({ id: "6", competence: null }),
      base({ id: "7", competence: "2025-01-01", gross: null }),
    ], "2026-01-01", "2026-12-31");
    const m = new Map(r.map((c) => [c.id, c]));
    expect(m.get("senza_importo")?.righe).toBe(1);
    expect(m.get("previste")?.importo).toBe(12);
    expect(m.get("da_statistiche")?.importo).toBe(7);
    expect(m.get("duplicati")?.righe).toBe(1);
    expect(m.get("incassato_oltre")?.importo).toBeCloseTo(2);
    expect(m.get("senza_competenza")?.righe).toBe(1);
  });
  it("nessun controllo se tutto torna", () => {
    expect(controlliProvvigioni([base({})], "2026-01-01", "2026-12-31")).toEqual([]);
  });
});
