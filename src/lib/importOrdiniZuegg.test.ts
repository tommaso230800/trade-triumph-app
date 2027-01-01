import { describe, expect, it } from "vitest";
import type { OrdineZuegg } from "@/lib/datiImport";
import {
  abbinaClienti,
  chiaveCliente,
  chiaveSede,
  fatturatoPerMese,
  pianificaOrdini,
  testataOrdine,
  totaleRighe,
  MARCATORE_IMPORT,
  ordiniDaQuestoImport,
  numeroDaNota,
  type ProdottoCrm,
} from "@/lib/importOrdiniZuegg";

// Dati INVENTATI: clienti, numeri d'ordine e importi non esistono. I dati veri non stanno mai nel codice.
const base = { riferimento: null, consegna: null, statoZuegg: "Chiuso", status: "completato" as const, note: null };
const ORDINI: OrdineZuegg[] = [
  { ...base, numero: "900001", data: "2026-01-07", cliente: "ALFA BEVANDE S.R.L.", localita: "PISA", riferimento: "ordine di prova", consegna: "2026-01-14", totale: 365.87, righe: [["P1", 22, 243.94, 0], ["P2", 11, 121.93, 0]] },
  { ...base, numero: "900002", data: "2026-01-20", cliente: "ALFA BEVANDE S.R.L.", localita: "LIVORNO", totale: 50, righe: [["P2", 5, 50, 0], ["P2", 1, 0, 1]] },
  { ...base, numero: "900003", data: "2026-06-03", cliente: "BETA SNC DI ROSSI M.", localita: "SIENA", totale: 100.01, righe: [["P1", 7, 100.01, 0]] },
  { ...base, numero: "900004", data: "2026-06-18", cliente: "GAMMA MARIO S.R.L.", localita: "LUCCA", statoZuegg: "Aperto", status: "in_attesa", totale: 33.33, righe: [["P3", 3, 33.33, 0]] },
  { ...base, numero: "900005", data: "2026-12-02", cliente: "DELTA SPA", localita: "PRATO", statoZuegg: "Bloccato", status: "stand_by", totale: 152.1, righe: [["P2", 9, 152.1, 0]] },
];
const catalogo: ProdottoCrm[] = [
  { id: "p1", codice: "P1", nome: "Succo prova 200ml", pezzi_per_cartone: 24 },
  { id: "p2", codice: "P2", nome: "Succo prova 1L", pezzi_per_cartone: 6 },
  { id: "p3", codice: "P3", nome: "Confettura prova", pezzi_per_cartone: 12 },
];

const AZ = "zuegg";
const sedi = [...new Set(ORDINI.map(chiaveSede))];
const tuttiScelti = Object.fromEntries(sedi.map((s, i) => [s, `c${i}`]));
const somma = (xs: number[]) => Math.round(xs.reduce((s, x) => s + x * 100, 0)) / 100;

describe("clienti", () => {
  it("ragione sociale normalizzata", () => {
    expect(chiaveCliente("A.B.C. SRL")).toBe("abc");
    expect(chiaveCliente("AL.F.A. DI ROSSI MARIA")).toBe("alfa rossi maria");
    expect(chiaveCliente("ABC DI ROSSI MARIO & C.")).toBe("abc rossi mario");
    expect(chiaveCliente("Prova B. & F. S.r.l.")).toBe(chiaveCliente("PROVA B. & F. S.R.L."));
  });

  it("abbina per nome, usa la città per gli omonimi, non inventa", () => {
    const clienti = [
      { id: "alfa-pi", nome: "Alfa Bevande Srl", citta: "Pisa" },
      { id: "alfa-li", nome: "ALFA BEVANDE SRL", citta: "Livorno" },
      { id: "gamma", nome: "Gamma Mario", citta: "Capannori" },
      { id: "bar", nome: "Bar Beta", citta: "Siena" },
    ];
    const alias = [{ cliente_id: "bar", denominazione_alternativa: "BETA SNC DI ROSSI M.", azienda_id: AZ }];
    const a = abbinaClienti(ORDINI, clienti, alias, AZ);
    const di = (cliente: string, localita?: string) => a.find((x) => x.cliente === cliente && (!localita || x.localita === localita))!;
    expect(a).toHaveLength(5);
    expect(di("ALFA BEVANDE S.R.L.", "PISA")).toMatchObject({ esito: "auto", clienteId: "alfa-pi" });
    expect(di("ALFA BEVANDE S.R.L.", "LIVORNO")).toMatchObject({ esito: "auto", clienteId: "alfa-li" });
    expect(di("GAMMA MARIO S.R.L.")).toMatchObject({ esito: "auto", clienteId: "gamma" });
    expect(di("BETA SNC DI ROSSI M.")).toMatchObject({ esito: "auto", clienteId: "bar" });
    expect(di("DELTA SPA")).toMatchObject({ esito: "nessuno", clienteId: null });
  });

  it("nome solo simile: proposta da confermare, mai automatica", () => {
    const a = abbinaClienti(ORDINI, [{ id: "g", nome: "Gamma Mario", citta: null }, { id: "x", nome: "Gamma Bar", citta: null }], [], AZ);
    expect(a.find((x) => x.cliente === "GAMMA MARIO S.R.L.")).toMatchObject({ esito: "auto", clienteId: "g" });
    const b = abbinaClienti(ORDINI, [{ id: "d", nome: "Delta Grosseto", citta: null }], [], AZ);
    expect(b.find((x) => x.cliente === "DELTA SPA")).toMatchObject({ esito: "proposta", clienteId: "d" });
  });
});

describe("piano di import", () => {
  it("con catalogo completo e clienti scelti: tutti pronti, totali identici al centesimo", () => {
    const piano = pianificaOrdini(ORDINI, { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: [] });
    expect(piano.every((p) => p.esito === "pronto")).toBe(true);
    for (const p of piano) {
      expect(p.righe).toHaveLength(p.ordine.righe.length);
      expect(Math.abs(totaleRighe(p.righe) - p.ordine.totale)).toBeLessThanOrEqual(0.0100001);
    }
    const omaggi = piano.flatMap((p) => p.righe).filter((r) => r.is_omaggio);
    expect(omaggi).toHaveLength(1);
    expect(omaggi[0].prezzo_unitario).toBe(0);
  });

  it("prezzo a pezzo dal netto della riga e pezzi del prodotto nel CRM", () => {
    const piano = pianificaOrdini([ORDINI[0]], { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: [] });
    // 22 cartoni, 243,94 € → 11,0882 €/cartone → 0,462008 €/pezzo (24 pz)
    expect(piano[0].righe[0]).toMatchObject({ quantita_cartoni: 22, pezzi_per_cartone: 24, prezzo_unitario: 0.462008, is_omaggio: false });
  });

  it("pezzi per cartone a 1 (non indicati) o prodotto assente: l'ordine resta fuori intero", () => {
    const senza = catalogo.map((p) => (p.codice === "P1" ? { ...p, pezzi_per_cartone: 1 } : p));
    const fuori = pianificaOrdini(ORDINI, { prodotti: senza, clientiScelti: tuttiScelti, esistenti: [] }).filter((p) => p.esito === "pezzi_mancanti");
    expect(fuori.map((p) => p.ordine.numero)).toEqual(["900001", "900003"]);
    expect(fuori.every((p) => p.righe.length === 0)).toBe(true);
    const senzaProd = pianificaOrdini(ORDINI, { prodotti: catalogo.filter((p) => p.codice !== "P1"), clientiScelti: tuttiScelti, esistenti: [] });
    expect(senzaProd.filter((p) => p.esito === "prodotto_mancante")).toHaveLength(2);
  });

  it("si può rilanciare: gli ordini già nel CRM (stesso numero) si saltano", () => {
    const esistenti = ORDINI.map((o, i) => ({ id: `o${i}`, codice: o.numero, cliente_id: "c", data_ordine: o.data, totale: o.totale, deleted_at: null }));
    const piano = pianificaOrdini(ORDINI, { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti });
    expect(piano.every((p) => p.esito === "gia_presente")).toBe(true);
  });

  it("nel cestino, cliente mancante, possibile doppione inserito a mano", () => {
    const o = ORDINI[0];
    const cestino = pianificaOrdini([o], { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: [{ id: "x", codice: o.numero, cliente_id: null, data_ordine: o.data, totale: 1, deleted_at: "2026-12-01" }] });
    expect(cestino[0].esito).toBe("nel_cestino");
    expect(pianificaOrdini([o], { prodotti: catalogo, clientiScelti: {}, esistenti: [] })[0].esito).toBe("senza_cliente");
    const manuale = [{ id: "m", codice: null, cliente_id: tuttiScelti[chiaveSede(o)], data_ordine: o.data, totale: o.totale, deleted_at: null }];
    expect(pianificaOrdini([o], { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: manuale })[0].esito).toBe("possibile_doppione");
    expect(pianificaOrdini([o], { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: manuale, importaComunque: new Set([o.numero]) })[0].esito).toBe("pronto");
  });

  it("testata: codice = numero Zuegg, nota con marcatore (niente notifiche), stand-by per il bloccato", () => {
    const piano = pianificaOrdini(ORDINI, { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: [] });
    const t = testataOrdine(piano[0]);
    expect(t).toMatchObject({ codice: "900001", data_ordine: "2026-01-07", status: "completato", totale: 365.87, prodotti: 33 });
    expect(t.note.startsWith(MARCATORE_IMPORT)).toBe(true);
    expect(testataOrdine(piano[4])).toMatchObject({ status: "stand_by", stand_by_motivo: "In attesa conferma azienda" });
  });

  it("fatturato per mese escluso lo stand-by", () => {
    const mesi = fatturatoPerMese(pianificaOrdini(ORDINI, { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: [] }));
    expect(somma(mesi.map((m) => m.totale))).toBe(549.21);
    expect(mesi.find((m) => m.mese === "giu")!.totale).toBe(133.34);
    expect(mesi.find((m) => m.mese === "dic")!.totale).toBe(0);
    expect(somma(mesi.map((m) => m.fuori))).toBe(0);
  });
});

describe("annulla import e rifai", () => {
  it("prende solo gli ordini creati da questo import, anche nel cestino; mai quelli a mano", () => {
    const piano = pianificaOrdini(ORDINI.slice(0, 3), { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: [] });
    const importati = piano.map((p, i) => ({ id: `i${i}`, ...testataOrdine(p), cliente_id: p.clienteId, deleted_at: i === 2 ? "2026-12-03" : null }));
    const esistenti = [
      ...importati,
      { id: "a-mano", codice: null, cliente_id: "c0", data_ordine: "2026-01-07", totale: 10, deleted_at: null, note: "ordine telefonico" },
      { id: "stesso-numero-a-mano", codice: ORDINI[3].numero, cliente_id: "c0", data_ordine: "2026-01-07", totale: 10, deleted_at: null, note: "inserito a mano" },
      { id: "altro-numero", codice: "999999", cliente_id: "c0", data_ordine: "2026-01-07", totale: 10, deleted_at: null, note: `${MARCATORE_IMPORT} Ordine Zuegg n. 999999` },
    ];
    expect(ordiniDaQuestoImport(esistenti, ORDINI).map((o) => o.id)).toEqual(["i0", "i1", "i2"]);
  });
});

describe("codice ordine riscritto dal database (ORD-anno-numero)", () => {
  // Il trigger set_order_code sostituisce sempre il codice: gli importati si riconoscono dalla nota.
  const piano = pianificaOrdini(ORDINI, { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: [] });
  const importati = piano.map((p, i) => ({
    id: `i${i}`, ...testataOrdine(p), codice: `ORD-2026-${String(i + 1).padStart(4, "0")}`, cliente_id: p.clienteId, deleted_at: null,
  }));

  it("numero dalla nota", () => {
    expect(numeroDaNota("[Import storico] Ordine Zuegg n. 900001 · Rif. cliente: x")).toBe("900001");
    expect(numeroDaNota("[Import storico] Ordine Zuegg n. 900005")).toBe("900005");
    expect(numeroDaNota("Ordine Zuegg n. 900001")).toBeNull();
  });

  it("dopo l'import: tutti già nel CRM, nessun falso doppione", () => {
    const dopo = pianificaOrdini(ORDINI, { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: importati });
    expect(dopo.every((p) => p.esito === "gia_presente")).toBe(true);
  });

  it("annulla import li trova tutti, nessun ordine a mano", () => {
    const aMano = { id: "m", codice: "ORD-2026-9999", cliente_id: "c0", data_ordine: "2026-01-07", totale: 1, deleted_at: null, note: null };
    expect(ordiniDaQuestoImport([...importati, aMano], ORDINI)).toHaveLength(ORDINI.length);
  });

  it("un ordine a mano con stesso cliente e data resta segnalato come possibile doppione", () => {
    const o = ORDINI[0];
    const aMano = { id: "m", codice: "ORD-2026-9999", cliente_id: tuttiScelti[chiaveSede(o)], data_ordine: o.data, totale: 1, deleted_at: null, note: "telefono" };
    expect(pianificaOrdini([o], { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: [aMano] })[0].esito).toBe("possibile_doppione");
  });
});
