import { describe, expect, it } from "vitest";
import {
  abbinaAnagrafica,
  centesimi,
  dataCalendario,
  formatCentesimi,
  leggiTabellaFatture,
  meseSolare,
  numeriDuplicati,
  ordiniSovrapposti,
  riconcilia,
  riepilogoAnnuale,
  somiglianzaNomi,
  type FatturaEsterna,
} from "./fattureEsterne";
import { filtraVoci, vociDaStatistiche, type StatisticaEsterna } from "./statisticheEsterne";

// Dati di prova inventati: nessun cliente reale.
const f = (id: string, data: string, importo: string, cliente = "c1", extra: Partial<FatturaEsterna> = {}): FatturaEsterna => ({
  id, azienda_id: "az", cliente_id: cliente, tipo_documento: "fattura", codice_documento: "FX", numero: id,
  data_documento: data, importo: centesimi(importo)! / 100, ...extra,
});

describe("importi e date", () => {
  it("legge gli importi italiani in centesimi interi", () => {
    expect(centesimi("15.522,53")).toBe(1552253);
    expect(centesimi("166,71")).toBe(16671);
    expect(centesimi("1.633,00")).toBe(163300);
    expect(centesimi("4.571,00")).toBe(457100);
    expect(centesimi("1.234")).toBe(123400);
    expect(centesimi("12.5")).toBe(1250);
    expect(centesimi("€ 0,07")).toBe(7);
    expect(centesimi("1,234")).toBeNull();
    expect(centesimi("15,522.53")).toBe(1552253); // Excel in formato inglese
    expect(centesimi("1.234.567,89")).toBe(123456789);
    expect(centesimi("1.23,45")).toBeNull();
    expect(centesimi("abc")).toBeNull();
  });
  it("formato italiano con punto delle migliaia anche sotto 10.000", () => {
    expect(formatCentesimi(235952)).toBe("2.359,52 €");
    expect(formatCentesimi(53888211)).toBe("538.882,11 €");
    expect(formatCentesimi(7)).toBe("0,07 €");
    expect(formatCentesimi(-12984)).toBe("-129,84 €");
  });
  it("somma senza errori di arrotondamento", () => {
    const tot = ["0,10", "0,20", "0,70", "1.000,01"].reduce((t, x) => t + centesimi(x)!, 0);
    expect(tot).toBe(100101);
  });
  it("date di calendario italiane, senza fusi orari", () => {
    expect(dataCalendario("31/01/2027")).toBe("2027-01-31");
    expect(dataCalendario("1/2/2026")).toBe("2026-02-01");
    expect(dataCalendario("2026-11-25")).toBe("2026-11-25");
    expect(dataCalendario("30/02/2026")).toBeNull();
    expect(dataCalendario("29/02/2028")).toBe("2028-02-29");
    expect(dataCalendario("")).toBeNull();
  });
  it("mese solare: dal giorno 1 incluso al giorno 1 del mese dopo escluso", () => {
    expect(meseSolare(2026, 1)).toEqual({ dal: "2026-01-01", alEscluso: "2026-02-01" });
    expect(meseSolare(2026, 12)).toEqual({ dal: "2026-12-01", alEscluso: "2027-01-01" });
  });
});

describe("lettura della tabella", () => {
  const md = `| Data fattura | Numero fattura | Cliente | Importo EUR | Scadenza | Pagamento |
|---|---|---|---:|---|---|
| 31/01/2026 | 1001 | ALFA SRL | 1.000,50 | 31/03/2026 | RIBA 60GG SC. 3% |
| 01/02/2026 | 1002 | BETA SNC | 99,99 | 01/02/2026 | ANTICIPATO |
|  | 1003 | GAMMA | 10,00 |  |  |`;
  it("legge Markdown con intestazione e segnala la data mancante", () => {
    const r = leggiTabellaFatture(md);
    expect(r).toHaveLength(3);
    expect(r[0]).toMatchObject({ data: "2026-01-31", numero: "1001", cliente: "ALFA SRL", importoCent: 100050, scadenza: "2026-03-31", pagamento: "RIBA 60GG SC. 3%", errori: [] });
    expect(r[2].errori).toContain("Data mancante");
  });
  it("legge CSV con punto e virgola e righe di Excel", () => {
    const csv = "Data fattura;Numero fattura;Cliente;Importo EUR\n05/02/2026;7;DELTA;2.000,00";
    expect(leggiTabellaFatture(csv)[0]).toMatchObject({ numero: "7", importoCent: 200000 });
    const xls = [["Data", "Numero", "Cliente", "Importo"], ["05/02/2026", "8", "EPSILON", "3,5"]];
    expect(leggiTabellaFatture(xls)[0]).toMatchObject({ numero: "8", importoCent: 350 });
  });
  it("l'importo resta quello scritto: gli sconti nelle condizioni non si riapplicano", () => {
    expect(leggiTabellaFatture(md)[0].importoCent).toBe(100050);
  });
  it("trova i numeri ripetuti nello stesso elenco", () => {
    expect([...numeriDuplicati([{ numero: "1" }, { numero: "2" }, { numero: "1" }])]).toEqual(["1"]);
  });
});

describe("riepilogo mensile", () => {
  const fatture = [
    f("a", "2026-01-31", "100,00"),
    f("b", "2026-02-01", "50,00"),
    f("c", "2026-03-20", "10,00"),
    f("d", "2026-03-20", "20,00"), // stesso cliente, stesso giorno: due fatture distinte
    f("e", "2026-03-20", "5,00", "c2"),
    f("g", "2026-11-25", "266,99", "c3", { scadenza: "2027-01-31" }), // scadenza nell'anno dopo
    f("h", "2025-12-31", "999,00"),
  ];
  const r = riepilogoAnnuale(fatture, 2026);
  it("assegna ogni fattura al mese della data di emissione", () => {
    expect(r.mesi[0]).toMatchObject({ fatture: 1, totaleCent: 10000 });
    expect(r.mesi[1]).toMatchObject({ fatture: 1, totaleCent: 5000 });
    expect(r.mesi[10]).toMatchObject({ fatture: 1, totaleCent: 26699 });
    expect(r.mesi[11]).toMatchObject({ fatture: 0, totaleCent: 0, clienti: [] });
  });
  it("conserva più fatture dello stesso cliente nello stesso giorno", () => {
    const c1 = r.mesi[2].clienti.find((c) => c.cliente_id === "c1")!;
    expect(c1.fatture.map((x) => x.numero)).toEqual(["c", "d"]);
    expect(c1.giorni).toEqual(["20", "20"]);
    expect(c1.totaleCent).toBe(3000);
    expect(r.mesi[2].clienti).toHaveLength(2);
  });
  it("totale annuale: clienti distinti, fatture e importo; l'anno precedente resta fuori", () => {
    expect(r).toMatchObject({ clienti: 3, fatture: 6, totaleCent: 45199 });
    expect(riepilogoAnnuale(fatture, 2025)).toMatchObject({ clienti: 1, fatture: 1, totaleCent: 99900 });
  });
});

describe("abbinamento anagrafiche", () => {
  const clienti = [
    { id: "1", nome: "La Stazione SNC" },
    { id: "2", nome: "Maestrini snc di Lusini N. Orlando" },
    { id: "3", nome: "Bar Sport" },
    { id: "4", nome: "Bar Sport" },
    { id: "5", nome: "Servizi Innovativi S.r.l." },
  ];
  it("riconosce il nome abbreviato e quello troncato", () => {
    expect(somiglianzaNomi("LA STAZIONE SNC DI FARNETANI M", "La Stazione SNC")).toBeGreaterThanOrEqual(0.6);
    expect(abbinaAnagrafica("LA STAZIONE SNC DI FARNETANI M", clienti)).toMatchObject({ esito: "probabile", cliente: { id: "1" } });
    expect(abbinaAnagrafica("Maestrini snc di Lusini N. Orl", clienti)).toMatchObject({ cliente: { id: "2" } });
  });
  it("forme societarie diverse = stesso nome", () => {
    expect(abbinaAnagrafica("Servizi Innovativi S.r.l", clienti)).toMatchObject({ esito: "esatto", cliente: { id: "5" } });
  });
  it("omonimi: ambiguo, a meno che uno solo abbia già statistiche con l'azienda", () => {
    expect(abbinaAnagrafica("BAR SPORT", clienti)).toMatchObject({ esito: "ambiguo", cliente: null });
    expect(abbinaAnagrafica("BAR SPORT", clienti, new Set(["4"]))).toMatchObject({ esito: "esatto", cliente: { id: "4" } });
  });
  it("nessun abbinamento inventato", () => {
    expect(abbinaAnagrafica("Pasticceria Zeta", clienti)).toMatchObject({ esito: "nessuno", cliente: null });
  });
});

describe("riconciliazione e voci", () => {
  const prog = (id: string, cliente: string, fatt: number, al = "2026-12-02", extra: Partial<StatisticaEsterna> = {}): StatisticaEsterna => ({
    id, azienda_id: "az", cliente_id: cliente, periodo_dal: "2026-01-01", periodo_al: al, fatturato: fatt, ...extra,
  });
  const fatture = [f("a", "2026-01-10", "100,00"), f("b", "2026-03-05", "50,25"), f("c", "2026-02-02", "70,00", "c2")];
  const perCliente = new Map<string, { data: string; importoCent: number }[]>();
  fatture.forEach((x) => perCliente.set(x.cliente_id, [...(perCliente.get(x.cliente_id) ?? []), { data: x.data_documento, importoCent: centesimi(x.importo)! }]));
  const perimetro = { dal: "2026-01-01", al: "2026-11-30" };

  it("segnala uguali, differenze e clienti senza progressivo", () => {
    const r = riconcilia("az", perimetro, perCliente, [prog("p1", "c1", 150.25), prog("p2", "c2", 80)]);
    const c1 = r.find((x) => x.cliente_id === "c1")!;
    const c2 = r.find((x) => x.cliente_id === "c2")!;
    expect(c1).toMatchObject({ esito: "uguale", differenzaCent: 0 });
    expect(c2).toMatchObject({ esito: "differenza", differenzaCent: -1000 });
    expect(riconcilia("az", perimetro, perCliente, [])[0].esito).toBe("nuovo");
  });

  it("prima: il progressivo finisce tutto a dicembre; dopo la sostituzione: mese per mese", () => {
    const prima = vociDaStatistiche([prog("p1", "c1", 150.25)], []);
    expect(filtraVoci(prima, { start: "2026-12-01", end: "2026-12-31" }).reduce((t, v) => t + v.totale, 0)).toBe(150.25);
    const dopo = vociDaStatistiche([prog("p1", "c1", 150.25, "2026-12-02", { stato: "sostituita" })], [], { fatture: fatture.filter((x) => x.cliente_id === "c1") });
    expect(filtraVoci(dopo, { start: "2026-12-01", end: "2026-12-31" })).toHaveLength(0);
    expect(filtraVoci(dopo, { start: "2026-01-01", end: "2026-01-31" }).map((v) => v.totale)).toEqual([100]);
    expect(filtraVoci(dopo, { start: "2026-03-01", end: "2026-03-31" }).map((v) => v.totale)).toEqual([50.25]);
  });

  it("progressivo non sostituito: vale solo la parte non coperta dalle fatture (niente doppi)", () => {
    const voci = vociDaStatistiche([prog("p2", "c2", 80)], [], { fatture: fatture.filter((x) => x.cliente_id === "c2") });
    expect(voci.find((v) => v.tipo === "progressivo")!.totale).toBe(10);
    expect(voci.reduce((t, v) => t + v.totale, 0)).toBe(80);
  });

  it("ordini dell'app coperti dalle fatture: rettifica alla stessa data, ordine intatto", () => {
    const ordini = [
      { id: "o1", cliente_id: "c1", azienda_id: "az", data_ordine: "2026-03-01", totale: 40, status: "completato" },
      { id: "o2", cliente_id: "c1", azienda_id: "az", data_ordine: "2026-12-10", totale: 30, status: "completato" }, // dicembre, fuori perimetro: resta
      { id: "o3", cliente_id: "c9", azienda_id: "az", data_ordine: "2026-03-01", totale: 20, status: "completato" }, // cliente senza fatture: resta
    ];
    expect(ordiniSovrapposti(ordini, "az", new Set(["c1", "c2"]), perimetro).map((o) => o.id)).toEqual(["o1"]);
    const voci = vociDaStatistiche([], ordini, {
      fatture,
      importi: [{ id: "imp", azienda_id: "az", periodo_dal: perimetro.dal, periodo_al: perimetro.al, sostituisce_ordini: true }],
    });
    const rett = voci.filter((v) => v.tipo === "rettifica_ordine");
    expect(rett).toEqual([expect.objectContaining({ ordine_id: "o1", totale: -40, data_ordine: "2026-03-01" })]);
    const senza = vociDaStatistiche([], ordini, { fatture, importi: [{ id: "imp", azienda_id: "az", periodo_dal: perimetro.dal, periodo_al: perimetro.al, sostituisce_ordini: false }] });
    expect(senza.filter((v) => v.tipo === "rettifica_ordine")).toHaveLength(0);
  });

  it("import ripetuto: stesse fatture (stessa chiave) danno gli stessi conteggi", () => {
    const chiave = (x: FatturaEsterna) => `${x.azienda_id}|${x.tipo_documento}|${x.numero}`;
    const upsert = (db: Map<string, FatturaEsterna>, righe: FatturaEsterna[]) => righe.forEach((x) => db.set(chiave(x), x));
    const db = new Map<string, FatturaEsterna>();
    upsert(db, fatture);
    const conteggi = () => {
      const r = riepilogoAnnuale([...db.values()], 2026);
      return { clienti: r.clienti, fatture: r.fatture, totaleCent: r.totaleCent, mesi: r.mesi.map((m) => [m.clienti.length, m.fatture, m.totaleCent]) };
    };
    const prima = conteggi();
    upsert(db, fatture.map((x) => ({ ...x, id: x.id + "-bis" })));
    expect(db.size).toBe(fatture.length);
    expect(conteggi()).toEqual(prima);
  });
});
