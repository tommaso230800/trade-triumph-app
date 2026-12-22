import { describe, expect, it } from "vitest";
import { conteggiDaGestire, ordiniAttiviAnno } from "./ordiniDaGestire";

const o = (id: string, status: string, extra: Record<string, unknown> = {}) => ({ id, status, data_ordine: "2026-05-02", created_at: "2026-05-02T10:00:00Z", ...extra });

describe("Da gestire in Dashboard", () => {
  it("stessa base della pagina Ordini: anno in corso, senza annullati e stand-by", () => {
    const tutti = [o("1", "in_attesa"), o("2", "annullato"), o("3", "stand_by"), o("4", "completato", { data_ordine: "2025-12-30" })];
    expect(ordiniAttiviAnno(tutti, 2026).map((x) => x.id)).toEqual(["1"]);
  });

  it("conta attesa, verifica e stati email; senza esiti le email restano N/D", () => {
    const attivi = [o("1", "in_attesa"), o("2", "completato"), o("3", "completato", { verificato_conferma: true }), o("4", "spedito")];
    const senza = conteggiDaGestire(attivi, undefined);
    expect(senza).toMatchObject({ attivi: 4, inAttesa: 1, daVerificare: 1, daInviare: null, nonConsegnate: null, confermate: null });
    const con = conteggiDaGestire(attivi, {
      "1": { status: null, confermata: false, respinta: false },
      "2": { status: "error", confermata: false, respinta: false },
      "3": { status: "sent", confermata: true, respinta: false },
    });
    expect(con).toMatchObject({ daInviare: 1, nonConsegnate: 1, confermate: 1 });
  });
});
