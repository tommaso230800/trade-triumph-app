import { describe, expect, it } from "vitest";
import {
  abbinaCliente,
  filtraVoci,
  giornoDopo,
  leggiImporto,
  ultimaPerCoppia,
  vociDaStatistiche,
  type OrdineBase,
  type StatisticaEsterna,
} from "./statisticheEsterne";

const stat = (id: string, al: string, fatturato: number, extra: Partial<StatisticaEsterna> = {}): StatisticaEsterna => ({
  id,
  azienda_id: "az1",
  cliente_id: "cl1",
  periodo_dal: "2026-01-01",
  periodo_al: al,
  fatturato,
  ...extra,
});
const ordine = (id: string, data: string, totale: number, extra: Partial<OrdineBase> = {}): OrdineBase => ({
  id,
  cliente_id: "cl1",
  azienda_id: "az1",
  data_ordine: data,
  totale,
  status: "completato",
  ...extra,
});
const somma = (xs: { totale: number }[]) => Math.round(xs.reduce((t, x) => t + x.totale, 0) * 100) / 100;

describe("vociDaStatistiche", () => {
  it("senza ordini nell'app la voce è l'intero progressivo, datata al giorno della statistica", () => {
    const voci = vociDaStatistiche([stat("s1", "2026-06-30", 12400)], []);
    expect(voci).toHaveLength(1);
    expect(voci[0]).toMatchObject({ dal: "2026-01-01", al: "2026-06-30", data_ordine: "2026-06-30", incremento: 12400, ordini_app: 0, totale: 12400 });
  });

  it("aggiornamenti successivi contano solo la crescita: il totale è l'ultimo progressivo", () => {
    const voci = vociDaStatistiche([stat("s2", "2026-07-31", 15000), stat("s1", "2026-06-30", 12400)], []);
    expect(voci.map((v) => [v.dal, v.al, v.totale])).toEqual([
      ["2026-01-01", "2026-06-30", 12400],
      ["2026-07-01", "2026-07-31", 2600],
    ]);
    expect(somma(voci)).toBe(15000);
  });

  it("vince la statistica: gli ordini dell'app nel tratto vengono scalati, ordini + voci = statistica", () => {
    const ordini = [ordine("o1", "2026-03-10", 1000), ordine("o2", "2026-07-15", 500)];
    const voci = vociDaStatistiche([stat("s1", "2026-06-30", 12400), stat("s2", "2026-07-31", 15000)], ordini);
    expect(voci.map((v) => v.totale)).toEqual([11400, 2100]);
    expect(somma(voci) + 1500).toBe(15000);
  });

  it("ignora ordini annullati, in stand-by, di altri clienti/aziende o fuori periodo", () => {
    const ordini = [
      ordine("a", "2026-03-10", 100, { status: "annullato" }),
      ordine("b", "2026-03-10", 100, { status: "stand_by" }),
      ordine("c", "2026-03-10", 100, { cliente_id: "altro" }),
      ordine("d", "2026-03-10", 100, { azienda_id: "altra" }),
      ordine("e", "2025-12-31", 100),
      ordine("f", "2026-07-01", 100),
    ];
    const [v] = vociDaStatistiche([stat("s1", "2026-06-30", 1000)], ordini);
    expect(v.ordini_app).toBe(0);
    expect(v.totale).toBe(1000);
  });

  it("se gli ordini superano il dato dell'azienda la voce è una rettifica negativa", () => {
    const [v] = vociDaStatistiche([stat("s1", "2026-06-30", 800)], [ordine("o1", "2026-02-01", 1000)]);
    expect(v.totale).toBe(-200);
  });

  it("una correzione al ribasso del progressivo riduce il totale", () => {
    const voci = vociDaStatistiche([stat("s1", "2026-06-30", 5000), stat("s2", "2026-07-31", 4800)], []);
    expect(somma(voci)).toBe(4800);
  });

  it("periodi diversi (anni diversi) restano separati", () => {
    const voci = vociDaStatistiche(
      [stat("a", "2025-12-31", 30000, { periodo_dal: "2025-01-01" }), stat("b", "2026-03-31", 9000)],
      [],
    );
    expect(voci.map((v) => [v.dal, v.totale])).toEqual([
      ["2025-01-01", 30000],
      ["2026-01-01", 9000],
    ]);
  });
});

describe("filtraVoci", () => {
  const voci = vociDaStatistiche(
    [stat("s1", "2026-06-30", 1000), stat("s2", "2026-06-30", 500, { cliente_id: "cl2" })],
    [],
  );
  it("filtra per periodo, cliente e azienda", () => {
    expect(filtraVoci(voci, { start: "2026-06-01", end: "2026-06-30" })).toHaveLength(2);
    expect(filtraVoci(voci, { start: "2026-07-01" })).toHaveLength(0);
    expect(filtraVoci(voci, { clienteIds: ["cl2"] })).toHaveLength(1);
    expect(filtraVoci(voci, { aziendaIds: ["az9"] })).toHaveLength(0);
  });
  it("con un filtro marchio non entra nessuna voce (le statistiche non hanno prodotti)", () => {
    expect(filtraVoci(voci, { brandIds: ["b1"] })).toHaveLength(0);
  });
  it("accetta date locali", () => {
    expect(filtraVoci(voci, { start: new Date(2026, 5, 30), end: new Date(2026, 5, 30) })).toHaveLength(2);
  });
});

describe("utilità", () => {
  it("giornoDopo attraversa mesi e anni", () => {
    expect(giornoDopo("2026-06-30")).toBe("2026-07-01");
    expect(giornoDopo("2025-12-31")).toBe("2026-01-01");
    expect(giornoDopo("2028-02-28")).toBe("2028-02-29");
  });
  it("ultimaPerCoppia prende il progressivo più recente", () => {
    const m = ultimaPerCoppia([stat("s1", "2026-06-30", 1), stat("s2", "2026-07-31", 2)]);
    expect(m.get("cl1|az1")?.id).toBe("s2");
  });
  it("leggiImporto legge i formati italiani", () => {
    expect(leggiImporto("12.450,80")).toBe(12450.8);
    expect(leggiImporto("€ 1.200")).toBe(1200);
    expect(leggiImporto("980.5")).toBe(980.5);
    expect(leggiImporto(42)).toBe(42);
    expect(leggiImporto("abc")).toBeNull();
  });
});

describe("abbinaCliente", () => {
  const clienti = [
    { id: "1", nome: "Bar Centrale S.r.l.", citta: "Firenze" },
    { id: "2", nome: "Enoteca Rossi", citta: "Prato" },
    { id: "3", nome: "Bar Centrale", citta: "Siena" },
  ];
  it("abbina in modo esatto ignorando forme societarie e punteggiatura", () => {
    expect(abbinaCliente("ENOTECA ROSSI", clienti)).toMatchObject({ sicurezza: "esatto", cliente: { id: "2" } });
  });
  it("con omonimi usa la città", () => {
    expect(abbinaCliente("Bar Centrale srl", clienti, "Siena")).toMatchObject({ sicurezza: "esatto", cliente: { id: "3" } });
  });
  it("propone solo se abbastanza simile, altrimenti nessuno", () => {
    expect(abbinaCliente("Enoteca Rossi Mario", clienti).sicurezza).toBe("probabile");
    expect(abbinaCliente("Pizzeria Da Gino", clienti)).toMatchObject({ sicurezza: "nessuno", cliente: null });
  });
});

import { periodoSovrapposto, progressivoPrecedente } from "./statisticheEsterne";

describe("controlli di periodo", () => {
  const base = [stat("s1", "2026-06-30", 1000), stat("s2", "2026-07-31", 1500)];
  it("segnala un periodo con inizio diverso che si sovrappone", () => {
    expect(periodoSovrapposto(base, "cl1", "az1", "2026-03-01", "2026-08-31")?.id).toBe("s1");
    expect(periodoSovrapposto(base, "cl1", "az1", "2026-01-01", "2026-08-31")).toBeNull();
    expect(periodoSovrapposto(base, "cl1", "az1", "2027-01-01", "2027-02-28")).toBeNull();
  });
  it("trova il progressivo precedente dello stesso periodo", () => {
    expect(progressivoPrecedente(base, "cl1", "az1", "2026-01-01", "2026-08-31")?.id).toBe("s2");
    expect(progressivoPrecedente(base, "cl1", "az1", "2026-01-01", "2026-06-30")).toBeNull();
  });
});
