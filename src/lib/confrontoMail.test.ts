import { describe, expect, it } from "vitest";
import { classificaConferma, preparaConfrontoMail } from "../../supabase/functions/_shared/assistenteConferme";
import { parametriMail } from "./mail";

describe("Mail e DOT", () => {
  const allegato = { nome: "test.pdf", tipo: "conferma", imponibile: 35, righe: 2 };
  const collegamenti = [{ tipo: "ordine", id: "a", etichetta: "Ordine" }];
  const azione = (totale: number) => ({ stato: "applicata", candidati: [{ id: "a", codice: null, data: null, totale }] });
  it("non perde i conflitti di importo quando un ordine ricorre in due azioni", () => {
    const d = preparaConfrontoMail({ allegati: [allegato], azioni: [azione(34), azione(35)], collegamenti });
    expect(d.candidati.size).toBe(1);
    expect(classificaConferma({ ...d, candidati: [...d.candidati.values()], collegato: d.col }).categoria).toBe("probabile");
  });
  it("non certifica più allegati o collegamenti", () => {
    const d = preparaConfrontoMail({ allegati: [allegato, allegato], azioni: [], collegamenti: [...collegamenti, ...collegamenti] });
    expect(d.col).toBeNull();
    expect(d.avvisi).toHaveLength(2);
  });
  it("senza allegati non inventa un importo", () => {
    expect(preparaConfrontoMail({ allegati: [], azioni: [] }).documento.imponibile).toBeNull();
  });
  it("conserva le ricerche letterali e isola il riepilogo dai filtri", () => {
    expect(parametriMail({ vista: "oggi", categoria: "ordine" })).toBe("");
    expect(parametriMail({ vista: "tutte", q: "oggi", cliente: "" })).toBe("q=oggi");
    expect(parametriMail({ vista: "da_abbinare", q: "tutte" })).toBe("vista=da_abbinare&q=tutte");
  });
});
