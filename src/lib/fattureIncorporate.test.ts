import { describe, expect, it } from "vitest";
import { abbinaPrudente, conFattureIncorporate, IMPORT_INCORPORATO } from "./fattureIncorporate";
import { centesimi, riepilogoAnnuale, type FatturaEsterna } from "./fattureEsterne";
import { filtraVoci, vociDaStatistiche, type StatisticaEsterna } from "./statisticheEsterne";
import { ZUEGG_2026_FATTURE } from "@/data/fattureZuegg2026";

// Anagrafiche simulate a partire dai nomi in fattura ("La Stazione SNC" abbreviata).
const nomi = [...new Set(ZUEGG_2026_FATTURE.map((r) => r[2]))].sort();
const clienti = nomi.map((n, i) => ({ id: `c${i}`, nome: n.startsWith("LA STAZIONE") ? "La Stazione SNC" : n }));
const idDi = (n: string) => clienti[nomi.indexOf(n)].id;
const aziende = [{ id: "zuegg", nome: "ZUEGG S.P.A." }, { id: "cc", nome: "C & C S.R.L." }];
const totali = new Map<string, number>();
ZUEGG_2026_FATTURE.forEach((r) => totali.set(r[2], (totali.get(r[2]) ?? 0) + r[3]));
// 24 progressivi al 02/12/2026 come caricati a mano (Servizi Innovativi assente).
const progressivi: StatisticaEsterna[] = nomi
  .filter((n) => !n.startsWith("Servizi"))
  .map((n, i) => ({ id: `p${i}`, azienda_id: "zuegg", cliente_id: idDi(n), periodo_dal: "2026-01-01", periodo_al: "2026-12-02", fatturato: totali.get(n)! / 100, stato: "attiva" }));
const altroProgressivo: StatisticaEsterna = { id: "px", azienda_id: "cc", cliente_id: "c0", periodo_dal: "2026-01-01", periodo_al: "2026-12-02", fatturato: 1000 };

const CONTROLLO: [number, number, number, string][] = [[1,7,7,"28.127,75"],[2,10,11,"27.040,59"],[3,13,17,"50.864,99"],[4,13,16,"49.955,77"],[5,17,23,"63.795,77"],[6,15,23,"75.511,97"],[7,17,30,"89.874,60"],[8,11,15,"47.937,57"],[9,12,15,"48.765,47"],[10,14,21,"36.220,21"],[11,10,11,"20.787,42"],[12,0,0,"0,00"]];
const meseCent = (voci: ReturnType<typeof vociDaStatistiche>, m: number) =>
  Math.round(filtraVoci(voci, { start: new Date(2026, m - 1, 1), end: new Date(2026, m, 0) }).reduce((t, v) => t + v.totale * 100, 0));

describe("fatture Zuegg incorporate", () => {
  const dati = conFattureIncorporate({ statistiche: [...progressivi, altroProgressivo], fatture: [], importi: [] }, aziende, clienti);

  it("dati incorporati: 189 fatture, 25 clienti, 538.882,11 €", () => {
    expect(ZUEGG_2026_FATTURE).toHaveLength(189);
    expect(dati.fatture).toHaveLength(189);
    expect(dati.nonAbbinate).toEqual([]);
    const r = riepilogoAnnuale(dati.fatture, 2026);
    expect(r).toMatchObject({ clienti: 25, fatture: 189, totaleCent: 53888211 });
    CONTROLLO.forEach(([m, cl, n, tot]) => expect([r.mesi[m - 1].clienti.length, r.mesi[m - 1].fatture, r.mesi[m - 1].totaleCent]).toEqual([cl, n, centesimi(tot)]));
  });

  it("sostituisce in memoria i 24 progressivi che tornano; gli altri restano", () => {
    expect(dati.statistiche.filter((s) => s.stato === "sostituita" && s.sostituita_da_import === IMPORT_INCORPORATO)).toHaveLength(24);
    expect(dati.statistiche.find((s) => s.id === "px")!.stato ?? "attiva").toBe("attiva");
    expect(dati.importi).toEqual([expect.objectContaining({ id: IMPORT_INCORPORATO, azienda_id: "zuegg", sostituisce_ordini: true })]);
  });

  it("prima: tutto a dicembre; dopo: mese per mese, dicembre 0", () => {
    const prima = vociDaStatistiche(progressivi, []);
    expect(meseCent(prima, 12)).toBe(53861512);
    const dopo = vociDaStatistiche(dati.statistiche.filter((s) => s.azienda_id === "zuegg"), [], { fatture: dati.fatture, importi: dati.importi });
    CONTROLLO.forEach(([m, , , tot]) => expect(meseCent(dopo, m)).toBe(centesimi(tot)));
  });

  it("le fatture già nel database hanno la precedenza: mai contate due volte", () => {
    const nelDb: FatturaEsterna[] = dati.fatture.slice(0, 100).map((f) => ({ ...f, id: `db-${f.numero}`, import_id: "imp-db" }));
    const misto = conFattureIncorporate({ statistiche: progressivi, fatture: nelDb, importi: [] }, aziende, clienti);
    expect(misto.fatture).toHaveLength(189);
    expect(new Set(misto.fatture.map((f) => f.numero)).size).toBe(189);
    const tutte = conFattureIncorporate({ statistiche: progressivi, fatture: dati.fatture.map((f) => ({ ...f, id: `db-${f.numero}` })), importi: [] }, aziende, clienti);
    expect(tutte.fatture.every((f) => f.id.startsWith("db-"))).toBe(true);
    expect(tutte.statistiche.filter((s) => s.stato === "sostituita")).toHaveLength(0);
  });

  it("un progressivo diverso dalle fatture resta attivo (e vale solo la parte non coperta)", () => {
    const alterati = progressivi.map((p) => (p.cliente_id === idDi("LA STAZIONE SNC DI FARNETANI M") ? { ...p, fatturato: 1000 } : p));
    const d = conFattureIncorporate({ statistiche: alterati, fatture: [], importi: [] }, aziende, clienti);
    const stazione = d.statistiche.find((s) => s.cliente_id === idDi("LA STAZIONE SNC DI FARNETANI M"))!;
    expect(stazione.stato).toBe("attiva");
    const voci = vociDaStatistiche(d.statistiche, [], { fatture: d.fatture });
    expect(Math.round(voci.filter((v) => v.cliente_id === stazione.cliente_id).reduce((t, v) => t + v.totale * 100, 0))).toBe(100000);
  });

  it("nessuna azienda Zuegg o più di una: non fa nulla", () => {
    expect(conFattureIncorporate({ statistiche: progressivi, fatture: [], importi: [] }, [{ id: "cc", nome: "C & C" }], clienti).fatture).toHaveLength(0);
    expect(conFattureIncorporate({ statistiche: progressivi, fatture: [], importi: [] }, [...aziende, { id: "z2", nome: "Zuegg Bis" }], clienti).fatture).toHaveLength(0);
  });

  it("cliente senza anagrafica: le sue fatture non vengono usate e vengono segnalate", () => {
    const senzaServizi = clienti.filter((c) => !c.nome.startsWith("Servizi"));
    const d = conFattureIncorporate({ statistiche: progressivi, fatture: [], importi: [] }, aziende, senzaServizi);
    expect(d.fatture).toHaveLength(188);
    expect(d.nonAbbinate).toEqual(["Servizi Innovativi S.r.l"]);
  });
});

describe("abbinamento prudente", () => {
  const cl = [{ id: "a", nome: "La Stazione SNC" }, { id: "b", nome: "MICHELOZZI SRL" }, { id: "c", nome: "Michelozzi S.r.l." }, { id: "d", nome: "Bar Stazione Nord" }];
  it("nome abbreviato con candidato unico", () => {
    expect(abbinaPrudente("LA STAZIONE SNC DI FARNETANI M", cl, new Set())).toBe("a");
  });
  it("omonimi: solo chi ha progressivi, altrimenti nessuno", () => {
    expect(abbinaPrudente("MICHELOZZI SRL", cl, new Set())).toBeNull();
    expect(abbinaPrudente("MICHELOZZI SRL", cl, new Set(["c"]))).toBe("c");
  });
  it("nessun candidato: nessun abbinamento", () => {
    expect(abbinaPrudente("Pasticceria Zeta", cl, new Set())).toBeNull();
  });
});
