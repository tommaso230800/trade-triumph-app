import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  OPZIONI_PREDEFINITE, controlliQuadratura, controlloCompletezza, controlloPagina, costruisciFatti, costruisciModello,
  dataContabile, ripartisciOrdine, statoCliente, statoDa, variazione,
  type Anagrafiche, type FiltriReport, type OrdineRaw, type ProdottoInfo, type RigaRaw,
} from "./calcolo";
import { generaPdf } from "./genera";
import { nomeFileReport, perNomeFile } from "./nomi";
import { crc32, creaZip } from "./zip";
import { comparisonRange } from "@/lib/productStats";

// ─── Dati di prova (sintetici, solo per i test) ─────────────────────────────

const prodotti = new Map<string, ProdottoInfo>([
  ["p1", { id: "p1", nome: "Nettare Pesca 1L", codice: "NP1", formato: "6x1L", azienda_id: "A", brand_id: "b1", pezzi_per_cartone: 6, deleted_at: null }],
  ["p2", { id: "p2", nome: "Succo Mela 200ml", codice: "SM2", formato: "24x200ml", azienda_id: "A", brand_id: "b1", pezzi_per_cartone: 24, deleted_at: null }],
  ["p3", { id: "p3", nome: "Acqua Naturale 1,5L", codice: "AN15", formato: "6x1,5L", azienda_id: "B", brand_id: null, pezzi_per_cartone: 6, deleted_at: null }],
  ["p4", { id: "p4", nome: "Birra Rossa 33cl", codice: "BR33", formato: "24x33cl", azienda_id: "A", brand_id: "b2", pezzi_per_cartone: 24, deleted_at: null }],
  ["p5", { id: "p5", nome: "Mai Venduto 1L", codice: "MV1", formato: null, azienda_id: "A", brand_id: null, pezzi_per_cartone: 12, deleted_at: null }],
]);

const ordine = (id: string, cliente: string, azienda: string, data: string, totale: number, status = "completato", extra: Partial<OrdineRaw> = {}): OrdineRaw =>
  ({ id, cliente_id: cliente, azienda_id: azienda, data_ordine: data, data_conferma: null, created_at: `${data}T10:00:00Z`, totale, status, ...extra });
let nr = 0;
const riga = (ordine_id: string, prodotto_id: string, cart: number, prezzo: number, extra: Partial<RigaRaw> = {}): RigaRaw =>
  ({ id: `r${++nr}`, ordine_id, prodotto_id, quantita_cartoni: cart, quantita_pezzi: 0, pezzi_per_cartone: null, prezzo_unitario: prezzo, sc1: 0, sc2: 0, sc3: 0, is_omaggio: false, ...extra });

const ordini: OrdineRaw[] = [
  ordine("o1", "c1", "A", "2026-02-10", 100),
  ordine("o2", "c1", "A", "2025-02-12", 80),
  ordine("o3", "c2", "A", "2026-03-05", 60),
  ordine("o4", "c3", "A", "2025-03-01", 50), // cliente che non riordina
  ordine("o5", "c2", "B", "2026-04-01", 30),
  ordine("o6", "c1", "A", "2026-05-01", 999, "annullato"),
  ordine("o7", "c1", "A", "2026-05-02", 999, "stand_by"),
  ordine("o8", "c4", "A", "2026-06-01", 40), // ordine senza righe
  ordine("o9", "c2", "A", "2026-06-02", 25, "completato", { data_ordine: null, data_conferma: "2026-06-03" }),
];
const righe: RigaRaw[] = [
  riga("o1", "p1", 2, 5), riga("o1", "p2", 1, 1, { sc1: 10 }), riga("o1", "p4", 1, 2, { is_omaggio: true }),
  riga("o2", "p1", 2, 5), riga("o2", "p2", 1, 1),
  riga("o3", "p4", 1, 2.5),
  riga("o4", "p2", 2, 1),
  riga("o5", "p3", 5, 1),
  riga("o6", "p1", 50, 5), riga("o7", "p1", 50, 5),
  riga("o9", "p1", 1, 4, { quantita_pezzi: 2, pezzi_per_cartone: 6 }),
];

const filtri = (x: Partial<FiltriReport> = {}): FiltriReport => ({
  periodo: { from: "2026-01-01", to: "2026-12-14" }, annoConfronto: 2025, aziendaId: null, clienteId: null, prodottoId: null, ricerca: "", ...x,
});

const anagrafiche = (f: FiltriReport): Anagrafiche => ({
  aziende: new Map([["A", { id: "A", nome: "Demo Succhi", logo_url: null, deleted_at: null }], ["B", { id: "B", nome: "Acque Demo", logo_url: null, deleted_at: null }]]),
  clienti: new Map(["c1", "c2", "c3", "c4"].map((id, i) => [id, { id, nome: `Cliente ${i + 1}`, citta: "Firenze", provincia: "FI", deleted_at: null }])),
  brands: new Map([["b1", { id: "b1", name: "Frutta" }], ["b2", { id: "b2", name: "Birre" }]]),
  catalogo: [...prodotti.values()].filter((p) => !f.aziendaId || p.azienda_id === f.aziendaId),
  primoOrdineCliente: new Map([["c1", "2025-02-12"], ["c2", "2026-03-05"], ["c3", "2025-03-01"], ["c4", "2026-06-01"]]),
  primoOrdine: "2025-02-12",
});

function modello(f = filtri(), opz = OPZIONI_PREDEFINITE) {
  const ris = costruisciFatti({ filtri: f, ordini, righe, prodotti });
  return { ris, m: costruisciModello(ris, f, prodotti, anagrafiche(f), opz) };
}

// Stessa formula della funzione SQL product_sales_stats, calcolata a mano.
function attesoSql(ordineId: string, prodottoId: string): number {
  const o = ordini.find((x) => x.id === ordineId)!;
  const rr = righe.filter((r) => r.ordine_id === ordineId);
  const netto = (r: RigaRaw) => {
    const ppc = (r.pezzi_per_cartone ?? prodotti.get(r.prodotto_id!)!.pezzi_per_cartone) || 1;
    return (Number(r.quantita_pezzi) + Number(r.quantita_cartoni) * ppc) * Number(r.prezzo_unitario) * (1 - Number(r.sc1) / 100);
  };
  const tot = rr.filter((r) => !r.is_omaggio).reduce((s, r) => s + netto(r), 0);
  return rr.filter((r) => r.prodotto_id === prodottoId && !r.is_omaggio).reduce((s, r) => s + (netto(r) / tot) * Number(o.totale), 0);
}

const fontTest = () => {
  const dir = resolve(__dirname, "../../assets/fonts/report");
  const b64 = (f: string) => readFileSync(resolve(dir, f)).toString("base64");
  return { regular: b64("AMGReportSans-Regular.ttf"), semibold: b64("AMGReportSans-SemiBold.ttf"), bold: b64("AMGReportSans-Bold.ttf"), display: b64("AMGReportDisplay-Bold.ttf") };
};

async function testoPdf(bytes: Uint8Array): Promise<string[]> {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await getDocument({ data: bytes, useWorkerFetch: false, disableFontFace: true }).promise;
  const out: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const c = await (await doc.getPage(i)).getTextContent();
    out.push(c.items.map((x) => ("str" in x ? x.str : "")).join(" "));
  }
  return out;
}

describe("report Statistiche · calcolo", () => {
  it("1. ripartisce il totale ordine come la funzione SQL (sconti, prezzo storico)", () => {
    const { m } = modello();
    const p1 = m.prodotti.find((p) => p.id === "p1")!;
    expect(p1.curr.valore).toBeCloseTo(attesoSql("o1", "p1") + attesoSql("o9", "p1"), 9);
    const p2 = m.prodotti.find((p) => p.id === "p2")!;
    expect(p2.curr.valore).toBeCloseTo(attesoSql("o1", "p2"), 9);
  });

  it("2. gli omaggi valgono zero e sono contati a parte", () => {
    const { righe: r } = ripartisciOrdine(100, righe.filter((x) => x.ordine_id === "o1"), prodotti);
    const omaggio = r.find((x) => x.prodotto_id === "p4")!;
    expect(omaggio.valore).toBe(0);
    expect(omaggio.cartoni).toBe(0);
    expect(omaggio.omaggioPezzi).toBe(24);
    expect(r.reduce((s, x) => s + x.valore, 0)).toBeCloseTo(100, 9);
  });

  it("3. esclude annullati e stand-by; usa la data di conferma se manca la data ordine", () => {
    const { ris } = modello();
    expect(ris.fatti.some((f) => f.ordine_id === "o6" || f.ordine_id === "o7")).toBe(false);
    expect(ris.fatti.find((f) => f.ordine_id === "o9")?.data).toBe("2026-06-03");
    expect(dataContabile({ data_ordine: null, data_conferma: null, created_at: "2026-01-05T23:00:00Z" })).toBe("2026-01-05");
  });

  it("4. pezzi = cartoni × pezzi per cartone della riga (o del catalogo) + sfusi", () => {
    const { m } = modello();
    expect(m.prodotti.find((p) => p.id === "p1")!.curr.pezzi).toBe(2 * 6 + (1 * 6 + 2));
    expect(m.prodotti.find((p) => p.id === "p1")!.curr.sfusi).toBe(2);
  });

  it("5. confronto sullo stesso periodo, anche negli anni bisestili", () => {
    expect(comparisonRange({ from: "2024-01-01", to: "2024-02-29" }, 2023)).toEqual({ from: "2023-01-01", to: "2023-02-28" });
    expect(comparisonRange({ from: "2026-01-01", to: "2026-12-14" }, 2025)).toEqual({ from: "2025-01-01", to: "2025-12-14" });
  });

  it("6. variazioni: NUOVO, -100%, – e mai NaN", () => {
    expect(variazione(10, 0, true).tipo).toBe("nuovo");
    expect(variazione(0, 10, true)).toMatchObject({ tipo: "perso", pct: -100 });
    expect(variazione(0, 0, true).tipo).toBe("nessuno");
    expect(variazione(5, 5, false).tipo).toBe("nd");
    const v = variazione(110, 100, true);
    expect(v.tipo === "pct" && v.pct).toBeCloseTo(10, 9);
    expect(statoDa(variazione(102, 100, true))).toBe("STABILE");
    expect(statoDa(variazione(0, 100, true))).toBe("NON RIORDINATO");
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [NaN, 1], [1, NaN]]) {
      const x = variazione(a, b, true);
      if (x.tipo === "pct") expect(Number.isFinite(x.pct)).toBe(true);
    }
  });

  it("7. tutte le quadrature tornano (prodotti, clienti, aziende, mesi, ordini senza dettaglio)", () => {
    const { m } = modello();
    const k = controlliQuadratura(m);
    expect(k.filter((x) => !x.ok)).toEqual([]);
    expect(m.nonAttribuitoCurr).toBe(40); // o8 senza righe
    expect(m.totale.curr.valore + m.nonAttribuitoCurr).toBeCloseTo(m.copertura.curr.valoreOrdini, 9);
  });

  it("8. totali identici ai numeri della pagina e differenze segnalate", () => {
    const { m } = modello();
    const pagina = m.prodotti.filter((p) => p.curr.righe > 0).map((p) => ({ prodotto_id: p.id, fatturato: p.curr.valore, cartoni: p.curr.cartoni, pezzi: p.curr.pezzi }));
    expect(controlloPagina(m, { curr: pagina, prev: null }).every((x) => x.ok)).toBe(true);
    const sbagliata = pagina.map((r, i) => (i === 0 ? { ...r, fatturato: r.fatturato + 1 } : r));
    expect(controlloPagina(m, { curr: sbagliata, prev: null }).some((x) => !x.ok)).toBe(true);
  });

  it("9. completezza per id: un prodotto mancante blocca il PDF completo", () => {
    expect(controlloCompletezza(new Set(["a", "b"]), new Set(["a", "b"])).ok).toBe(true);
    const k = controlloCompletezza(new Set(["a", "b", "c"]), new Set(["a", "b"]));
    expect(k.ok).toBe(false);
    expect(k.mancanti).toEqual(["c"]);
  });

  it("10. stati dei clienti: nuovo, non riordina, in crescita/calo", () => {
    const { m } = modello();
    const stato = (id: string) => m.clienti.find((c) => c.id === id)?.stato;
    expect(stato("c2")).toBe("nuovo");
    expect(stato("c3")).toBe("perso");
    expect(stato("c1")).toBe("in crescita");
    expect(m.conteggiClienti.perso).toBe(1);
    // Se lo storico del CRM inizia dentro il periodo, nessun cliente può dirsi "nuovo";
    // senza confronto un cliente con ordini è solo "attivo", non "stabile".
    const conOrdini = { ...m.totale.curr, ordini: 2 };
    const zero = { ...m.totale.prev, ordini: 0, valore: 0 };
    const periodo = { from: "2025-01-01", to: "2025-12-31" };
    expect(statoCliente(conOrdini, zero, false, "2025-03-01", periodo, null, "2025-01-03")).toBe("attivo");
    expect(statoCliente(conOrdini, zero, false, "2025-03-01", periodo, null, "2023-05-01")).toBe("nuovo");
  });

  it("11. per ogni cliente compaiono anche i prodotti non riordinati; i mai venduti hanno la loro sezione", () => {
    const { m } = modello();
    const a = m.aziende.find((x) => x.id === "A")!;
    const c3 = a.clienti.find((c) => c.id === "c3")!;
    expect(c3.prodotti.map((r) => [r.id, r.stato])).toEqual([["p2", "NON RIORDINATO"]]);
    expect(a.maiVenduti.map((p) => p.id)).toEqual(["p5"]);
    expect(a.prodotti.some((p) => p.id === "p5")).toBe(false);
  });

  it("12. somma dei mesi = totale del periodo", () => {
    const { m } = modello();
    expect(m.mesi.length).toBe(12);
    expect(m.mesi.reduce((s, x) => s + x.curr.valore, 0)).toBeCloseTo(m.totale.curr.valore, 9);
    expect(m.mesi.reduce((s, x) => s + x.prev.valore, 0)).toBeCloseTo(m.totale.prev.valore, 9);
  });
});

describe("report Statistiche · file", () => {
  it("13. nomi file come richiesto", () => {
    expect(nomeFileReport({ tipo: "completo", azienda: "Polara", periodo: { from: "2026-01-01", to: "2026-12-14" }, confronto: { from: "2025-01-01", to: "2025-12-14" } }))
      .toBe("AMG_Report_Commerciale_POLARA_2026_vs_2025.pdf");
    expect(nomeFileReport({ tipo: "sintesi", azienda: null, periodo: { from: "2026-03-01", to: "2026-03-31" }, confronto: null }))
      .toBe("AMG_Sintesi_Direzionale_Tutte_le_aziende_2026-03.pdf");
    expect(perNomeFile("Caffè d'Italia S.r.l.")).toBe("CAFFE_D_ITALIA_S_R_L");
  });

  it("14. ZIP valido (CRC32 e struttura)", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    const zip = creaZip([{ nome: "a.pdf", dati: new Uint8Array([1, 2, 3]) }, { nome: "b.pdf", dati: new Uint8Array([4]) }]);
    const v = new DataView(zip.buffer);
    expect(v.getUint32(0, true)).toBe(0x04034b50);
    expect(v.getUint32(zip.length - 22, true)).toBe(0x06054b50);
    expect(v.getUint16(zip.length - 22 + 10, true)).toBe(2);
  });
});

describe("report Statistiche · PDF", () => {
  it("15. genera un PDF completo con testo selezionabile, tutti i prodotti e i controlli superati", async () => {
    const f = filtri();
    const { m } = modello(f);
    const pagina = { curr: m.prodotti.filter((p) => p.curr.righe > 0).map((p) => ({ prodotto_id: p.id, fatturato: p.curr.valore, cartoni: p.curr.cartoni, pezzi: p.curr.pezzi })), prev: m.prodotti.filter((p) => p.prev.righe > 0).map((p) => ({ prodotto_id: p.id, fatturato: p.prev.valore, cartoni: p.prev.cartoni, pezzi: p.prev.pezzi })) };
    const ids = new Set([...pagina.curr, ...pagina.prev].map((r) => r.prodotto_id));
    const esito = await generaPdf({ tipo: "completo", modello: m, pagina, idsPagina: ids, includiMaiVenduti: true, font: fontTest(), loghi: { amg: null, aziende: new Map() }, aziendaSingola: false, filtriTesto: [], adesso: new Date(2026, 11, 14, 9, 30) });
    if (process.env.REPORT_OUT) writeFileSync(process.env.REPORT_OUT, esito.bytes);
    expect(esito.controlli.filter((k) => !k.ok)).toEqual([]);
    expect(esito.completo).toBe(true);
    expect(esito.mancanti).toEqual([]);
    const testo = await testoPdf(esito.bytes);
    const tutto = testo.join("\n");
    for (const p of prodotti.values()) expect(tutto).toContain(p.nome!);
    expect(tutto).toContain("Documento riservato – Uso commerciale");
    expect(testo[0]).toContain("Tutte le aziende");
    expect(tutto.match(/.{40}(NaN|Infinity|undefined).{20}/g) ?? []).toEqual([]);
    expect(tutto).toContain(`Pagina 1/${esito.pagine}`);
  }, 30000);

  it("16. il PDF di una mandante contiene solo i suoi dati", async () => {
    const f = filtri({ aziendaId: "B" });
    const ris = costruisciFatti({ filtri: f, ordini, righe, prodotti });
    const m = costruisciModello(ris, f, prodotti, anagrafiche(f), OPZIONI_PREDEFINITE);
    const pagina = { curr: m.prodotti.map((p) => ({ prodotto_id: p.id, fatturato: p.curr.valore, cartoni: p.curr.cartoni, pezzi: p.curr.pezzi })), prev: [] };
    const esito = await generaPdf({ tipo: "mandanti", modello: m, pagina, idsPagina: new Set(m.prodotti.map((p) => p.id)), includiMaiVenduti: true, font: fontTest(), loghi: { amg: null, aziende: new Map() }, aziendaSingola: true, filtriTesto: [] });
    const tutto = (await testoPdf(esito.bytes)).join("\n");
    expect(tutto).toContain("Acque Demo");
    expect(tutto).not.toContain("Demo Succhi");
    expect(tutto).not.toContain("Nettare Pesca");
    expect(tutto).not.toMatch(/provvigion/i);
    expect(esito.nomeFile).toBe("AMG_Report_Commerciale_ACQUE_DEMO_2026_vs_2025.pdf");
  }, 30000);
});
