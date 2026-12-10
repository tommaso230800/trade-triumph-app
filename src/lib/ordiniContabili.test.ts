import { describe, expect, it, vi, beforeEach } from "vitest";

/**
 * Regola unica del fatturato: dati finti solo in memoria, nessun accesso al
 * database. Il client Supabase è sostituito da un finto PostgREST che applica
 * i filtri usati dal caricatore e, come quello vero, restituisce al massimo
 * 1.000 righe per risposta.
 */

type Riga = Record<string, any>;
let tabella: Riga[] = [];
let erroreAllaPagina: number | null = null;
let chiamate = 0;

function query(righe: Riga[]) {
  let out = [...righe];
  const q: any = {
    select: () => q,
    is: (col: string, v: null) => ((out = out.filter((r) => (r[col] ?? null) === v)), q),
    not: (col: string, _op: "in", lista: string) => {
      const valori = lista.replace(/[()]/g, "").split(",");
      out = out.filter((r) => !valori.includes(String(r[col])));
      return q;
    },
    gte: (col: string, v: string) => ((out = out.filter((r) => r[col] != null && r[col] >= v)), q),
    lte: (col: string, v: string) => ((out = out.filter((r) => r[col] != null && r[col] <= v)), q),
    in: (col: string, v: string[]) => ((out = out.filter((r) => v.includes(r[col]))), q),
    order: (col: string) => ((out = [...out].sort((a, b) => String(a[col]).localeCompare(String(b[col])))), q),
    range: async (from: number, to: number) => {
      const pagina = chiamate++;
      if (erroreAllaPagina === pagina) return { data: null, error: { message: "rete assente" } };
      // Limite PostgREST: mai più di 1.000 righe per risposta.
      return { data: out.slice(from, Math.min(to + 1, from + 1000)), error: null };
    },
  };
  return q;
}

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => query(tabella) },
}));

const { caricaOrdiniContabili, leggiTutto, FILTRO_STATI_ESCLUSI } = await import("./ordiniContabili");
const { isCounted, orderDate, aggregateTotals } = await import("./metricsEngine");

const ordine = (i: number, extra: Partial<Riga> = {}): Riga => ({
  id: `o${String(i).padStart(5, "0")}`,
  cliente_id: `c${i % 7}`,
  azienda_id: `a${i % 3}`,
  data_ordine: `2026-${String((i % 12) + 1).padStart(2, "0")}-15`,
  totale: 100,
  status: "completato",
  deleted_at: null,
  ...extra,
});

beforeEach(() => {
  tabella = [];
  erroreAllaPagina = null;
  chiamate = 0;
});

describe("isCounted — regola unica", () => {
  it("esclude annullati, stand-by e cestino; conta in attesa, spedito, completato", () => {
    expect(isCounted({ status: "annullato" })).toBe(false);
    expect(isCounted({ status: "stand_by" })).toBe(false);
    expect(isCounted({ status: "completato", deleted_at: "2026-12-01" })).toBe(false);
    expect(isCounted({ status: "in_attesa" })).toBe(true);
    expect(isCounted({ status: "spedito" })).toBe(true);
    expect(isCounted({ status: "completato", deleted_at: null })).toBe(true);
  });

  it("il filtro del database usa lo stesso elenco di stati", () => {
    expect(FILTRO_STATI_ESCLUSI).toBe("(annullato,stand_by)");
  });

  it("data di riferimento: data ordine, poi conferma, poi creazione", () => {
    expect(orderDate({ id: "x", totale: 1, data_ordine: "2026-03-01", data_conferma: "2026-04-01" })).toBe("2026-03-01");
    expect(orderDate({ id: "x", totale: 1, data_ordine: null, data_conferma: "2026-04-01" })).toBe("2026-04-01");
    expect(orderDate({ id: "x", totale: 1, created_at: "2026-05-01T10:00:00Z" })).toBe("2026-05-01T10:00:00Z");
  });

  it("aggregateTotals non conta gli ordini nel cestino", () => {
    const r = aggregateTotals([
      { id: "1", totale: 100, status: "completato" },
      { id: "2", totale: 50, status: "completato", deleted_at: "2026-11-30" },
      { id: "3", totale: 30, status: "annullato" },
    ]);
    expect(r).toEqual({ fatturato: 100, count: 1, ticketMedio: 100 });
  });
});

describe("caricaOrdiniContabili — nessun taglio a 1.000", () => {
  it("con 2.500 ordini li legge tutti, a blocchi", async () => {
    tabella = Array.from({ length: 2500 }, (_, i) => ordine(i));
    const out = await caricaOrdiniContabili();
    expect(out).toHaveLength(2500);
    expect(out.reduce((s: number, o: any) => s + o.totale, 0)).toBe(250000);
    expect(chiamate).toBe(3);
  });

  it("lascia fuori cestino, annullati e stand-by", async () => {
    tabella = [
      ordine(1),
      ordine(2, { status: "annullato" }),
      ordine(3, { status: "stand_by" }),
      ordine(4, { deleted_at: "2026-12-01" }),
      ordine(5, { status: "in_attesa" }),
    ];
    const out = await caricaOrdiniContabili();
    expect(out.map((o: any) => o.id).sort()).toEqual(["o00001", "o00005"]);
  });

  it("applica periodo, cliente e azienda", async () => {
    tabella = Array.from({ length: 1200 }, (_, i) => ordine(i));
    const out = await caricaOrdiniContabili({
      dal: new Date(2026, 2, 1),
      al: new Date(2026, 2, 31),
      aziendaIds: ["a2"],
    });
    expect(out.length).toBeGreaterThan(0);
    expect(out.every((o: any) => o.data_ordine.startsWith("2026-03") && o.azienda_id === "a2")).toBe(true);
    const atteso = tabella.filter((o) => o.data_ordine.startsWith("2026-03") && o.azienda_id === "a2").length;
    expect(out).toHaveLength(atteso);
  });

  it("un errore a metà viene lanciato, mai un totale parziale", async () => {
    tabella = Array.from({ length: 2500 }, (_, i) => ordine(i));
    erroreAllaPagina = 1;
    await expect(caricaOrdiniContabili()).rejects.toMatchObject({ message: "rete assente" });
  });

  it("leggiTutto si ferma al blocco incompleto", async () => {
    const dati = Array.from({ length: 1000 }, (_, i) => i);
    let n = 0;
    const out = await leggiTutto<number>(async (from, to) => {
      n++;
      return { data: dati.slice(from, to + 1), error: null };
    });
    expect(out).toHaveLength(1000);
    expect(n).toBe(2); // il secondo blocco vuoto chiude la lettura
  });
});

describe("coerenza dei totali", () => {
  it("totale, somma per mese, per cliente e per azienda coincidono al centesimo", async () => {
    tabella = Array.from({ length: 1800 }, (_, i) =>
      ordine(i, {
        totale: Math.round((37.13 + (i % 97) * 1.07) * 100) / 100,
        ...(i % 50 === 0 ? { deleted_at: "2026-10-01" } : {}),
        ...(i % 41 === 0 ? { status: "annullato" } : {}),
      }),
    );
    const out = await caricaOrdiniContabili();
    const cent = (n: number) => Math.round(n * 100);
    const totale = out.reduce((s: number, o: any) => s + cent(o.totale), 0);
    const somma = (chiave: (o: any) => string) => {
      const m = new Map<string, number>();
      out.forEach((o: any) => m.set(chiave(o), (m.get(chiave(o)) ?? 0) + cent(o.totale)));
      return [...m.values()].reduce((a, b) => a + b, 0);
    };
    expect(somma((o) => o.data_ordine.slice(0, 7))).toBe(totale);
    expect(somma((o) => o.cliente_id)).toBe(totale);
    expect(somma((o) => o.azienda_id)).toBe(totale);
    // E coincide con la regola applicata in memoria (isCounted).
    const atteso = tabella.filter((o) => isCounted(o)).reduce((s, o) => s + cent(o.totale), 0);
    expect(totale).toBe(atteso);
  });
});
