import { describe, expect, it } from "vitest";
import { ORDINI_ZUEGG_2026 } from "@/data/ordiniZuegg2026";
import { PRODOTTI_ZUEGG_2026 } from "@/data/prodottiZuegg2026";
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
import { PEZZI_PER_FORMATO } from "@/lib/importProdottiZuegg";

const AZ = "zuegg";
// Catalogo come dopo l'import: tutti i 115 prodotti, pezzi per cartone inseriti dall'agente (qui 12 per i formati non noti al file).
const catalogo: ProdottoCrm[] = PRODOTTI_ZUEGG_2026.map((p, i) => ({
  id: `p${i}`, codice: p.codice, nome: p.nome, pezzi_per_cartone: PEZZI_PER_FORMATO[p.formato] ?? 12,
}));
const sedi = [...new Set(ORDINI_ZUEGG_2026.map(chiaveSede))];
const tuttiScelti = Object.fromEntries(sedi.map((s, i) => [s, `c${i}`]));
const somma = (xs: number[]) => Math.round(xs.reduce((s, x) => s + x * 100, 0)) / 100;

describe("file ordini", () => {
  it("185 ordini, 1.869 righe, 543.113,47 €, totale = somma righe", () => {
    expect(ORDINI_ZUEGG_2026).toHaveLength(185);
    expect(ORDINI_ZUEGG_2026.reduce((s, o) => s + o.righe.length, 0)).toBe(1869);
    expect(somma(ORDINI_ZUEGG_2026.map((o) => o.totale))).toBe(543113.47);
    for (const o of ORDINI_ZUEGG_2026) expect(somma(o.righe.map((r) => r[2]))).toBe(o.totale);
    expect(new Set(ORDINI_ZUEGG_2026.map((o) => o.numero)).size).toBe(185);
  });
});

describe("clienti", () => {
  it("ragione sociale normalizzata", () => {
    expect(chiaveCliente("M.N.G. SRL")).toBe("mng");
    expect(chiaveCliente("CE.D.A.S. DI SALVINI EMANUELA")).toBe("cedas salvini emanuela");
    expect(chiaveCliente("OVD DI PISCITELLO EMANUELE & C.")).toBe("ovd piscitello emanuele");
    expect(chiaveCliente("Prinz B. & F. S.r.l.")).toBe(chiaveCliente("PRINZ B. & F. S.R.L."));
  });

  it("abbina per nome, usa la città per gli omonimi, non inventa", () => {
    const clienti = [
      { id: "prinz", nome: "Prinz B. & F. Srl", citta: "Campi Bisenzio" },
      { id: "mic-pt", nome: "Michelozzi Srl", citta: "Pistoia" },
      { id: "mic-pf", nome: "MICHELOZZI SRL", citta: "Portoferraio" },
      { id: "labro", nome: "Labrodolci", citta: "Collesalvetti" },
      { id: "stazione", nome: "Bar La Stazione", citta: "Sinalunga" },
    ];
    const alias = [{ cliente_id: "stazione", denominazione_alternativa: "LA STAZIONE SNC DI FARNETANI M.", azienda_id: AZ }];
    const a = abbinaClienti(ORDINI_ZUEGG_2026, clienti, alias, AZ);
    const di = (cliente: string, localita?: string) => a.find((x) => x.cliente === cliente && (!localita || x.localita === localita))!;
    expect(a).toHaveLength(27);
    expect(di("PRINZ B. & F. S.R.L.")).toMatchObject({ esito: "auto", clienteId: "prinz" });
    expect(di("MICHELOZZI SRL", "PISTOIA")).toMatchObject({ esito: "auto", clienteId: "mic-pt" });
    expect(di("MICHELOZZI SRL", "PORTOFERRAIO")).toMatchObject({ esito: "auto", clienteId: "mic-pf" });
    expect(di("LABRODOLCI SRL")).toMatchObject({ esito: "auto", clienteId: "labro" });
    expect(di("LA STAZIONE SNC DI FARNETANI M.")).toMatchObject({ esito: "auto", clienteId: "stazione" });
    expect(di("NESTI&BONSIGNORI SPA")).toMatchObject({ esito: "nessuno", clienteId: null });
  });

  it("nome solo simile: proposta da confermare, mai automatica", () => {
    const a = abbinaClienti(ORDINI_ZUEGG_2026, [{ id: "vanni", nome: "Vanni Ademaro", citta: null }, { id: "x", nome: "Vanni Bar", citta: null }], [], AZ);
    expect(a.find((x) => x.cliente === "VANNI ADEMARO S.R.L.")).toMatchObject({ esito: "auto", clienteId: "vanni" });
    const b = abbinaClienti(ORDINI_ZUEGG_2026, [{ id: "dc", nome: "Dolcecoen Grosseto", citta: null }], [], AZ);
    expect(b.find((x) => x.cliente === "DOLCECOEN SNC")).toMatchObject({ esito: "proposta", clienteId: "dc" });
  });
});

describe("piano di import", () => {
  it("con catalogo completo e clienti scelti: 185 pronti, totali identici al centesimo", () => {
    const piano = pianificaOrdini(ORDINI_ZUEGG_2026, { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: [] });
    expect(piano.every((p) => p.esito === "pronto")).toBe(true);
    for (const p of piano) {
      expect(p.righe).toHaveLength(p.ordine.righe.length);
      expect(Math.abs(totaleRighe(p.righe) - p.ordine.totale)).toBeLessThanOrEqual(0.0100001);
    }
    expect(piano.flatMap((p) => p.righe).filter((r) => r.is_omaggio)).toHaveLength(18);
    expect(piano.flatMap((p) => p.righe).filter((r) => r.is_omaggio).every((r) => r.prezzo_unitario === 0)).toBe(true);
  });

  it("prezzo a pezzo dal netto della riga e pezzi del prodotto nel CRM", () => {
    const piano = pianificaOrdini(ORDINI_ZUEGG_2026.filter((o) => o.numero === "597938"), { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: [] });
    // P0938071 SK BAR 200ml Pera: 22 cartoni, 243,94 € → 11,0882 €/cartone → 0,462008 €/pezzo (24 pz)
    expect(piano[0].righe[0]).toMatchObject({ quantita_cartoni: 22, pezzi_per_cartone: 24, prezzo_unitario: 0.462008, is_omaggio: false });
  });

  it("pezzi per cartone a 1 (non indicati) o prodotto assente: l'ordine resta fuori intero", () => {
    const senza = catalogo.map((p) => (p.codice === "P0938071" ? { ...p, pezzi_per_cartone: 1 } : p));
    const piano = pianificaOrdini(ORDINI_ZUEGG_2026, { prodotti: senza, clientiScelti: tuttiScelti, esistenti: [] });
    const fuori = piano.filter((p) => p.esito === "pezzi_mancanti");
    expect(fuori.length).toBeGreaterThan(0);
    expect(fuori.every((p) => p.righe.length === 0 && p.ordine.righe.some((r) => r[0] === "P0938071"))).toBe(true);
    const senzaProd = pianificaOrdini(ORDINI_ZUEGG_2026, { prodotti: catalogo.filter((p) => p.codice !== "P0938071"), clientiScelti: tuttiScelti, esistenti: [] });
    expect(senzaProd.filter((p) => p.esito === "prodotto_mancante").length).toBe(fuori.length);
  });

  it("si può rilanciare: gli ordini già nel CRM (stesso numero) si saltano", () => {
    const esistenti = ORDINI_ZUEGG_2026.map((o, i) => ({ id: `o${i}`, codice: o.numero, cliente_id: "c", data_ordine: o.data, totale: o.totale, deleted_at: null }));
    const piano = pianificaOrdini(ORDINI_ZUEGG_2026, { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti });
    expect(piano.filter((p) => p.esito === "pronto")).toHaveLength(0);
    expect(piano.filter((p) => p.esito === "gia_presente")).toHaveLength(185);
  });

  it("nel cestino, cliente mancante, possibile doppione inserito a mano", () => {
    const o = ORDINI_ZUEGG_2026[0];
    const cestino = pianificaOrdini([o], { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: [{ id: "x", codice: o.numero, cliente_id: null, data_ordine: o.data, totale: 1, deleted_at: "2026-12-01" }] });
    expect(cestino[0].esito).toBe("nel_cestino");
    expect(pianificaOrdini([o], { prodotti: catalogo, clientiScelti: {}, esistenti: [] })[0].esito).toBe("senza_cliente");
    const manuale = [{ id: "m", codice: null, cliente_id: tuttiScelti[chiaveSede(o)], data_ordine: o.data, totale: 975.76, deleted_at: null }];
    expect(pianificaOrdini([o], { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: manuale })[0].esito).toBe("possibile_doppione");
    expect(pianificaOrdini([o], { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: manuale, importaComunque: new Set([o.numero]) })[0].esito).toBe("pronto");
  });

  it("testata: codice = numero Zuegg, nota con marcatore (niente notifiche), stand-by per il bloccato", () => {
    const piano = pianificaOrdini(ORDINI_ZUEGG_2026, { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: [] });
    const t = testataOrdine(piano[0]);
    expect(t).toMatchObject({ codice: "597938", data_ordine: "2026-01-07", status: "completato", totale: 975.76, prodotti: 88 });
    expect(t.note.startsWith(MARCATORE_IMPORT)).toBe(true);
    const bloccato = testataOrdine(piano.find((p) => p.ordine.numero === "625224")!);
    expect(bloccato).toMatchObject({ status: "stand_by", stand_by_motivo: "In attesa conferma azienda" });
  });

  it("fatturato per mese escluso lo stand-by: 542.961,38 €", () => {
    const piano = pianificaOrdini(ORDINI_ZUEGG_2026, { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: [] });
    const mesi = fatturatoPerMese(piano);
    expect(somma(mesi.map((m) => m.totale))).toBe(542961.38);
    expect(mesi.find((m) => m.mese === "giu")!.totale).toBe(88885.6);
    expect(somma(mesi.map((m) => m.fuori))).toBe(0);
  });
});

describe("annulla import e rifai", () => {
  it("prende solo gli ordini creati da questo import, anche nel cestino; mai quelli a mano", () => {
    const piano = pianificaOrdini(ORDINI_ZUEGG_2026.slice(0, 3), { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: [] });
    const importati = piano.map((p, i) => ({ id: `i${i}`, ...testataOrdine(p), cliente_id: p.clienteId, deleted_at: i === 2 ? "2026-12-03" : null }));
    const esistenti = [
      ...importati,
      { id: "a-mano", codice: null, cliente_id: "c0", data_ordine: "2026-01-07", totale: 10, deleted_at: null, note: "ordine telefonico" },
      { id: "stesso-numero-a-mano", codice: ORDINI_ZUEGG_2026[5].numero, cliente_id: "c0", data_ordine: "2026-01-07", totale: 10, deleted_at: null, note: "inserito a mano" },
      { id: "altro-numero", codice: "999999", cliente_id: "c0", data_ordine: "2026-01-07", totale: 10, deleted_at: null, note: `${MARCATORE_IMPORT} Ordine Zuegg n. 999999` },
    ];
    expect(ordiniDaQuestoImport(esistenti, ORDINI_ZUEGG_2026).map((o) => o.id)).toEqual(["i0", "i1", "i2"]);
  });
});

describe("codice ordine riscritto dal database (ORD-anno-numero)", () => {
  // Il trigger set_order_code sostituisce sempre il codice: gli importati si riconoscono dalla nota.
  const piano = pianificaOrdini(ORDINI_ZUEGG_2026, { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: [] });
  const importati = piano.map((p, i) => ({
    id: `i${i}`, ...testataOrdine(p), codice: `ORD-2026-${String(i + 1).padStart(4, "0")}`, cliente_id: p.clienteId, deleted_at: null,
  }));

  it("numero dalla nota", () => {
    expect(numeroDaNota("[Import storico] Ordine Zuegg n. 597938 · Rif. cliente: x")).toBe("597938");
    expect(numeroDaNota("[Import storico] Ordine Zuegg n. 625224")).toBe("625224");
    expect(numeroDaNota("Ordine Zuegg n. 597938")).toBeNull();
  });

  it("dopo l'import: 185 già nel CRM, nessun falso doppione", () => {
    const dopo = pianificaOrdini(ORDINI_ZUEGG_2026, { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: importati });
    expect(dopo.filter((p) => p.esito === "gia_presente")).toHaveLength(185);
  });

  it("annulla import li trova tutti, nessun ordine a mano", () => {
    const aMano = { id: "m", codice: "ORD-2026-9999", cliente_id: "c0", data_ordine: "2026-01-07", totale: 1, deleted_at: null, note: null };
    expect(ordiniDaQuestoImport([...importati, aMano], ORDINI_ZUEGG_2026)).toHaveLength(185);
  });

  it("un ordine a mano con stesso cliente e data resta segnalato come possibile doppione", () => {
    const o = ORDINI_ZUEGG_2026[0];
    const aMano = { id: "m", codice: "ORD-2026-9999", cliente_id: tuttiScelti[chiaveSede(o)], data_ordine: o.data, totale: 1, deleted_at: null, note: "telefono" };
    expect(pianificaOrdini([o], { prodotti: catalogo, clientiScelti: tuttiScelti, esistenti: [aMano] })[0].esito).toBe("possibile_doppione");
  });
});
