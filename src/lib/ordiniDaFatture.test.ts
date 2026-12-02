import { describe, expect, it } from "vitest";
import { NOTA_SENZA_NOTIFICA, notaOrdineDaFattura, numeroFatturaDaNota, ordiniDaCreare } from "./ordiniDaFatture";
import { conFattureIncorporate } from "./fattureIncorporate";
import { filtraVoci, vociDaStatistiche, type OrdineBase, type StatisticaEsterna } from "./statisticheEsterne";
import { ZUEGG_2026_FATTURE } from "@/data/fattureZuegg2026";

const nomi = [...new Set(ZUEGG_2026_FATTURE.map((r) => r[2]))].sort();
const clienti = nomi.map((n, i) => ({ id: `c${i}`, nome: n }));
const aziende = [{ id: "zuegg", nome: "ZUEGG S.P.A." }];
const totali = new Map<string, number>();
ZUEGG_2026_FATTURE.forEach((r) => totali.set(r[2], (totali.get(r[2]) ?? 0) + r[3]));
const progressivi: StatisticaEsterna[] = nomi
  .filter((n) => !n.startsWith("Servizi"))
  .map((n, i) => ({ id: `p${i}`, azienda_id: "zuegg", cliente_id: clienti[nomi.indexOf(n)].id, periodo_dal: "2026-01-01", periodo_al: "2026-12-02", fatturato: totali.get(n)! / 100 }));
const dati = conFattureIncorporate({ statistiche: progressivi, fatture: [], importi: [] }, aziende, clienti);

describe("ordini dalle fatture storiche", () => {
  it("nota leggibile e collegamento al numero di fattura", () => {
    const f = dati.fatture.find((x) => x.numero === "90808271")!;
    const nota = notaOrdineDaFattura(f);
    expect(nota).toBe("Fattura storica n. 90808271 (FH) del 25/11/2026 · scadenza 31/01/2027 · RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21 · ordine senza prodotti");
    expect(numeroFatturaDaNota(nota)).toBe("90808271");
    expect(numeroFatturaDaNota("ordine normale")).toBeNull();
    expect(numeroFatturaDaNota(NOTA_SENZA_NOTIFICA)).toBeNull();
  });

  it("189 ordini: data e importo della fattura, completati e verificati, senza prodotti, nati senza notifica", () => {
    const piano = ordiniDaCreare(dati.fatture, new Set(), "zuegg");
    expect(piano).toHaveLength(189);
    expect(piano.reduce((t, p) => t + Math.round(p.ordine.totale * 100), 0)).toBe(53888211);
    expect(piano.every((p) => p.ordine.status === "completato" && p.ordine.verificato_conferma && p.ordine.prodotti === 0)).toBe(true);
    expect(piano.every((p) => p.ordine.note === NOTA_SENZA_NOTIFICA && p.ordine.data_ordine === p.fattura.data_documento)).toBe(true);
    // Michelozzi: due fatture lo stesso giorno = due ordini distinti
    expect(piano.filter((p) => p.ordine.data_ordine === "2026-03-20" && p.fattura.nome_cliente_documento === "MICHELOZZI SRL").map((p) => p.fattura.numero)).toEqual(["90779588", "90779589"]);
  });

  it("rilanciare non duplica: le fatture già trasformate vengono saltate", () => {
    const fatte = new Set(dati.fatture.slice(0, 120).map((f) => f.numero));
    expect(ordiniDaCreare(dati.fatture, fatte, "zuegg")).toHaveLength(69);
    expect(ordiniDaCreare(dati.fatture, new Set(dati.fatture.map((f) => f.numero)), "zuegg")).toHaveLength(0);
  });

  it("dopo la creazione il fatturato non cambia: contano gli ordini, non anche le fatture", () => {
    const ordini: OrdineBase[] = ordiniDaCreare(dati.fatture, new Set(), "zuegg").map((p, i) => ({
      id: `o${i}`, cliente_id: p.ordine.cliente_id, azienda_id: "zuegg", data_ordine: p.ordine.data_ordine, totale: p.ordine.totale, status: "completato",
    }));
    const fattureNeiTotali = dati.fatture.filter(() => false); // tutte convertite
    const voci = vociDaStatistiche(dati.statistiche, ordini, { fatture: fattureNeiTotali, importi: dati.importi, ordiniNonRettificabili: new Set(ordini.map((o) => o.id)) });
    const vociAnno = filtraVoci(voci, { start: "2026-01-01", end: "2026-12-31" });
    expect(vociAnno.reduce((t, v) => t + v.totale, 0)).toBe(0); // nessuna voce extra, nessuna rettifica
    const ordiniCent = ordini.reduce((t, o) => t + Math.round(Number(o.totale) * 100), 0);
    expect(ordiniCent).toBe(53888211);
    const dicembre = ordini.filter((o) => o.data_ordine!.startsWith("2026-12"));
    expect(dicembre).toHaveLength(0);
  });
});
