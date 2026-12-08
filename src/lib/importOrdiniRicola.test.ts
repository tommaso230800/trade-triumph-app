import { describe, expect, it } from "vitest";
import { ARTICOLI_RICOLA, ORDINI_RICOLA_2026 } from "@/data/ordiniRicola2026";
import { totaleRighe } from "@/lib/importOrdiniZuegg";
import {
  abbinaArticoli,
  chiaveSedeRicola,
  daNotaAnnullato,
  fatturatoPerMeseRicola,
  notaAnnullato,
  numeroRicolaDaNota,
  ordiniAnnullatiDaImport,
  ordiniDaAnnullare,
  ordiniImportatiRicola,
  pezziDaArticolo,
  pianificaOrdiniRicola,
  prodottoNuovo,
  risolviArticoli,
  testataOrdineRicola,
  type OrdineRicolaCrm,
  type ProdottoRicolaCrm,
} from "@/lib/importOrdiniRicola";

// Catalogo Ricola come nel CRM l'08/12/2026: 38 prodotti con codice, 2 espositori senza codice.
const CODICI_CRM = [
  "1009772", "1009761", "1011509", "1009766", "1010456", "1009773", "1010563", "1011249", "1009713", "1009954", "1012519",
  "1000285", "1007383", "1010526", "1009556", "1010566", "1011243", "1008095", "1010535", "1010632", "1009258", "1009469",
  "1010697", "1011242", "1010635", "1009585", "1009951", "1011497", "1012327", "1012568", "1008223", "1008225", "1009032",
  "1015083", "1015085", "1015087", "1015089", "1010948",
];
const catalogo: ProdottoRicolaCrm[] = [
  ...CODICI_CRM.map((c) => ({ id: `p${c}`, codice: c, nome: `Prodotto ${c}`, pezzi_per_cartone: 20, prezzo_listino: 1.41, prezzo_vendita: 1.41 })),
  { id: "espo36", codice: null, nome: "ESPOSITORE RICOLA 36 pz - 2026", pezzi_per_cartone: 1, prezzo_listino: 40.61, prezzo_vendita: 40.61 },
  { id: "fisher", codice: null, nome: "EXPO FISHERMANN", pezzi_per_cartone: 1, prezzo_listino: 39.55, prezzo_vendita: 39.55 },
];
const somma = (xs: number[]) => Math.round(xs.reduce((s, x) => s + x * 100, 0)) / 100;
const sedi = [...new Set(ORDINI_RICOLA_2026.map(chiaveSedeRicola))];
const tuttiScelti = Object.fromEntries(sedi.map((s, i) => [s, `c${i}`]));

describe("file ordini Ricola", () => {
  it("87 ordini, 140.440,09 €, totale di ogni ordine = somma dei netti di riga", () => {
    expect(ORDINI_RICOLA_2026).toHaveLength(87);
    expect(somma(ORDINI_RICOLA_2026.map((o) => o.totale))).toBe(140440.09);
    for (const o of ORDINI_RICOLA_2026) expect(somma(o.righe.map((r) => r[2]))).toBe(o.totale);
    const codici = new Set(ARTICOLI_RICOLA.map((a) => a.codice));
    for (const o of ORDINI_RICOLA_2026) for (const [c] of o.righe) expect(codici.has(c)).toBe(true);
    expect(ORDINI_RICOLA_2026.every((o) => o.data >= "2026-01-01" && o.data <= "2026-12-08")).toBe(true);
  });
});

describe("articoli", () => {
  it("pezzi: cartoni dalla descrizione, espositori e pezzi singoli 1, mai inventati", () => {
    expect(pezziDaArticolo({ nome: "AST.50G ORIGINALE ERBE BALS 20", unita: "CT" })).toBe(20);
    expect(pezziDaArticolo({ nome: "CONFEZ.10AST.GR.50 MELA MENTA", unita: "CT" })).toBe(10);
    expect(pezziDaArticolo({ nome: "RI MICRO EXPO 36 AST 50G 5G", unita: "SET" })).toBe(1);
    expect(pezziDaArticolo({ nome: "CAMP.1000PZ LAMP MEL (63M-1X2,5G)", unita: "CT" })).toBeNull();
  });

  it("per codice; i due espositori senza codice proposti per prezzo; promo a 0 € a parte", () => {
    const ab = abbinaArticoli(ARTICOLI_RICOLA, ORDINI_RICOLA_2026, catalogo);
    const per = new Map(ab.map((a) => [a.articolo.codice, a]));
    expect(per.get("1008095")).toMatchObject({ esito: "codice", prodotto: { id: "p1008095" } });
    expect(per.get("1013079")).toMatchObject({ esito: "proposta", prodotto: { id: "espo36" } });
    expect(per.get("1013068")).toMatchObject({ esito: "proposta", prodotto: { id: "fisher" } });
    for (const c of ["1013080", "8400929", "9016061"]) expect(per.get(c)?.esito).toBe("promo");
    expect(ab.filter((a) => a.esito === "codice")).toHaveLength(ARTICOLI_RICOLA.filter((a) => CODICI_CRM.includes(a.codice)).length);
    // Ogni articolo in un solo gruppo, nessuno perso.
    expect(ab).toHaveLength(ARTICOLI_RICOLA.length);
    expect(somma(ab.map((a) => a.netto))).toBe(140440.09);
  });

  it("proposta mai automatica; nuovo con i pezzi letti; prezzo a pezzo dal prezzo per unità", () => {
    const ab = abbinaArticoli(ARTICOLI_RICOLA, ORDINI_RICOLA_2026, catalogo);
    const r = risolviArticoli(ab, {}, catalogo);
    expect(r.get("1013079")).toBeNull();
    expect(r.get("1008095")).toEqual({ prodottoId: "p1008095", pezzi: 20 });
    expect(r.get("1013074")).toEqual({ prodottoId: "nuovo:1013074", pezzi: 10 });
    expect(r.get("9016061")).toBe("salta");
    const r2 = risolviArticoli(ab, { "1013079": { tipo: "prodotto", prodottoId: "espo36" } }, catalogo);
    expect(r2.get("1013079")).toEqual({ prodottoId: "espo36", pezzi: 1 });
    const a = ARTICOLI_RICOLA.find((x) => x.codice === "1013074")!;
    expect(prodottoNuovo(a, 10)).toEqual({ nome: a.nome, codice: "1013074", pezzi_per_cartone: 10, prezzo_listino: 1.45 });
  });
});

describe("piano", () => {
  const ab = abbinaArticoli(ARTICOLI_RICOLA, ORDINI_RICOLA_2026, catalogo);
  const scelte = Object.fromEntries(
    ab.filter((a) => a.esito === "proposta" || (a.esito === "nuovo" && !a.pezziLetti))
      .map((a) => [a.articolo.codice, a.esito === "proposta" ? { tipo: "prodotto" as const, prodottoId: a.prodotto!.id } : { tipo: "nuovo" as const, pezzi: 1 }]),
  );
  const articoli = risolviArticoli(ab, scelte, catalogo);

  it("tutto scelto: 87 pronti (o solo promo), totali delle righe identici al centesimo", () => {
    const piano = pianificaOrdiniRicola(ORDINI_RICOLA_2026, { articoli, clientiScelti: tuttiScelti, esistenti: [] });
    const pronti = piano.filter((p) => p.esito === "pronto");
    expect(piano.every((p) => p.esito === "pronto" || p.esito === "solo_promo")).toBe(true);
    for (const p of pronti) expect(totaleRighe(p.righe)).toBe(p.ordine.totale);
    expect(somma(pronti.map((p) => p.ordine.totale))).toBe(140440.09);
    const mesi = fatturatoPerMeseRicola(piano);
    expect(somma(mesi.map((m) => m.entrano))).toBe(140440.09);
    expect(somma(mesi.map((m) => m.fuori))).toBe(0);
  });

  it("senza cliente o articolo non sistemato: fuori, mai importato a metà", () => {
    const piano = pianificaOrdiniRicola(ORDINI_RICOLA_2026, { articoli: risolviArticoli(ab, {}, catalogo), clientiScelti: {}, esistenti: [] });
    expect(piano.every((p) => p.esito === "senza_cliente")).toBe(true);
    const piano2 = pianificaOrdiniRicola(ORDINI_RICOLA_2026, { articoli: risolviArticoli(ab, {}, catalogo), clientiScelti: tuttiScelti, esistenti: [] });
    const conEspo = piano2.filter((p) => p.ordine.righe.some(([c]) => c === "1013079"));
    expect(conEspo.length).toBeGreaterThan(0);
    for (const p of conEspo) expect(p).toMatchObject({ esito: "articoli_da_sistemare", righe: [] });
  });

  it("testata: numero Ricola come codice, nota con il marcatore (niente notifiche), stato del portale", () => {
    const piano = pianificaOrdiniRicola(ORDINI_RICOLA_2026, { articoli, clientiScelti: tuttiScelti, esistenti: [] });
    const p = piano.find((x) => x.esito === "pronto")!;
    const t = testataOrdineRicola(p);
    expect(t).toMatchObject({ codice: p.ordine.numero, data_ordine: p.ordine.data, status: p.ordine.status, totale: p.ordine.totale, cliente_id: p.clienteId });
    expect(numeroRicolaDaNota(t.note)).toBe(p.ordine.numero);
    expect(t.note.startsWith("[Import storico]")).toBe(true);
  });

  it("rilanciabile: già importato o nel cestino non si rifà", () => {
    const [o1, o2] = ORDINI_RICOLA_2026;
    const esistenti: OrdineRicolaCrm[] = [
      { id: "x1", codice: o1.numero, cliente_id: "c0", data_ordine: o1.data, totale: o1.totale, deleted_at: null, note: `[Import storico] Ordine Ricola n. ${o1.numero}`, status: "completato" },
      { id: "x2", codice: o2.numero, cliente_id: "c0", data_ordine: o2.data, totale: o2.totale, deleted_at: "2026-12-08", note: `[Import storico] Ordine Ricola n. ${o2.numero}`, status: "completato" },
    ];
    const piano = pianificaOrdiniRicola(ORDINI_RICOLA_2026, { articoli, clientiScelti: tuttiScelti, esistenti });
    expect(piano[0].esito).toBe("gia_presente");
    expect(piano[1].esito).toBe("nel_cestino");
    expect(ordiniImportatiRicola(esistenti)).toHaveLength(2);
  });
});

describe("ordini inseriti a mano", () => {
  const base = { cliente_id: "c", codice: null, totale: 100, deleted_at: null };
  const esistenti: OrdineRicolaCrm[] = [
    { ...base, id: "a", data_ordine: "2026-02-10", note: "Ordine al telefono", status: "completato" },
    { ...base, id: "b", data_ordine: "2026-03-01", note: null, status: "in_attesa" },
    { ...base, id: "c", data_ordine: "2025-12-15", note: "Storico 2025 ricostruito", status: "completato" },
    { ...base, id: "d", data_ordine: "2026-01-20", note: null, status: "annullato" },
    { ...base, id: "e", data_ordine: "2026-01-21", note: null, status: "completato", deleted_at: "2026-11-01" },
    { ...base, id: "f", data_ordine: "2026-04-01", note: "[Import storico] Ordine Ricola n. 2186201", status: "completato" },
  ];

  it("si annullano solo quelli del 2026 attivi: il 2025, gli annullati, il cestino e gli importati non si toccano", () => {
    expect(ordiniDaAnnullare(esistenti).map((e) => e.id)).toEqual(["a", "b"]);
  });

  it("la nota conserva stato e nota di prima, così l'annullamento si disfa", () => {
    const n = notaAnnullato("completato", "Ordine al telefono\nseconda riga");
    expect(n.startsWith("[Import storico]")).toBe(true);
    expect(daNotaAnnullato(n)).toEqual({ status: "completato", note: "Ordine al telefono\nseconda riga" });
    expect(daNotaAnnullato(notaAnnullato("in_attesa", null))).toEqual({ status: "in_attesa", note: null });
    expect(daNotaAnnullato("Ordine al telefono")).toBeNull();
    const dopo = [{ ...esistenti[0], status: "annullato", note: n }, esistenti[3]];
    expect(ordiniAnnullatiDaImport(dopo).map((e) => e.id)).toEqual(["a"]);
  });
});

describe("dopo aver creato i prodotti", () => {
  it("lo stesso codice nel CRM vince sulla scelta 'nuovo' salvata", () => {
    const art = ARTICOLI_RICOLA.find((a) => a.codice === "1013074")!;
    const conNuovo = [...catalogo, { id: "creato", codice: "1013074", nome: art.nome, pezzi_per_cartone: 10 }];
    const ab = abbinaArticoli(ARTICOLI_RICOLA, ORDINI_RICOLA_2026, conNuovo);
    const r = risolviArticoli(ab, { "1013074": { tipo: "nuovo", pezzi: 10 } }, conNuovo);
    expect(r.get("1013074")).toEqual({ prodottoId: "creato", pezzi: 10 });
  });
});

describe("clienti da creare", () => {
  it("dati per sedi del file; sedi già scelte escluse; stessa partita IVA = cliente esistente", async () => {
    const { CLIENTI_RICOLA_DA_CREARE } = await import("@/data/clientiRicolaDaCreare");
    const { clientiDaCreare } = await import("@/lib/importOrdiniRicola");
    const sediFile = new Set(sedi);
    for (const c of CLIENTI_RICOLA_DA_CREARE) for (const s of c.sedi) expect(sediFile.has(s)).toBe(true);
    const clienti = [{ id: "ser", nome: "Serenissima", citta: "Vicenza", partita_iva: "IT01617950249" }];
    const out = clientiDaCreare(CLIENTI_RICOLA_DA_CREARE, clienti, { "MAURONE SRL|PISA": "c1" });
    expect(out.find((x) => x.dati.nome === "MAURONE SRL")).toBeUndefined();
    expect(out.find((x) => x.dati.nome === "SERENISSIMA RISTORAZIONE SPA")?.esistente?.id).toBe("ser");
    expect(out.find((x) => x.dati.nome === "FINESCHI MICHELE")?.esistente).toBeNull();
  });
});
