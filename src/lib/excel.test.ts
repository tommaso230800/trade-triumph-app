import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { creaExcel, serialeExcel } from "./excel";
import { fogliProvvigioni } from "./excelReport";

describe("creaExcel", () => {
  it("numeri, percentuali e date sono valori veri; i mancanti N/D; il totale segue il filtro", async () => {
    const { wb } = await creaExcel([{
      nome: "Prova/1", intestazione: ["Titolo"],
      colonne: [{ titolo: "Nome" }, { titolo: "Data", tipo: "data" }, { titolo: "Importo", tipo: "euro", totale: true }, { titolo: "%", tipo: "percento" }],
      righe: [["A", "2026-03-07", 10.5, 12.5], ["=1+1", null, null, null], ["C", "2026-12-31T23:30:00Z", 0, 0]],
    }]);
    const letto = XLSX.read(XLSX.write(wb, { bookType: "xlsx", type: "array" }), { type: "array", cellFormula: true, cellNF: true });
    const ws = letto.Sheets["Prova 1"];
    expect(ws.B4).toMatchObject({ t: "n", v: serialeExcel("2026-03-07") });
    expect(XLSX.SSF.format("dd/mm/yyyy", ws.B4.v)).toBe("07/03/2026");
    expect(XLSX.SSF.format("dd/mm/yyyy", ws.B6.v)).toBe("31/12/2026");
    expect(ws.C4).toMatchObject({ t: "n", v: 10.5 });
    expect(ws.D4.v).toBeCloseTo(0.125);
    expect(ws.C5.v).toBe("N/D");
    expect(ws.C6).toMatchObject({ t: "n", v: 0 }); // zero verificato, resta zero
    expect(ws.A5).toMatchObject({ t: "s", v: "=1+1" });
    expect(ws.A5.f).toBeUndefined();
    expect(ws["!autofilter"]?.ref).toBe("A3:D6");
    expect(ws.C8).toMatchObject({ v: 10.5, f: "SUBTOTAL(109,C4:C6)" });
  });

  it("provvigioni: percentuale mancante = N/D e i gruppi sommano al dettaglio", async () => {
    const r = (o: object) => ({ data: "2026-03-01", numero: "1", source: "ordine" as const, aziendaId: null, clienteId: null, aziendaNome: "A", clienteNome: "X", imponibile: 100, percentualeProvv: 10, provvigioneMaturata: 10, provvigionePagata: 4, trimestrePagamento: null, annoPagamento: null, dataEffettivaPagamento: null, note: null, stato: "Parziale", ...o });
    const f = fogliProvvigioni([r({}), r({ aziendaNome: "B" }), r({ provvigioneMaturata: null, percentualeProvv: null, provvigionePagata: 0 })], [], { periodo: "Anno 2026", filtri: [] });
    const { wb } = await creaExcel(f);
    expect(wb.SheetNames).toEqual(["Dettaglio", "Per azienda", "Per cliente", "Controlli"]);
    expect(f[0].righe[2][7]).toBeNull();
    expect(wb.Sheets.Dettaglio.H7.v).toBe("N/D");
    expect(f[1].righe).toEqual([["A", 2, 200, 10, 4, 6], ["B", 1, 100, 10, 4, 6]]);
    expect(f[2].righe).toEqual([["X", 3, 300, 20, 8, 12]]);
  });
});
