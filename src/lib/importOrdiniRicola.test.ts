import { describe, expect, it } from "vitest";
import type { ArticoloRicola, ClienteRicolaDaCreare, OrdineRicola } from "@/lib/datiImport";
import { totaleRighe } from "@/lib/importOrdiniZuegg";
import {
  abbinaArticoli,
  chiaveSedeRicola,
  clientiDaCreare,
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

// Dati INVENTATI: articoli, clienti, numeri d'ordine e importi non esistono. I dati veri non stanno mai nel codice.
const ARTICOLI: ArticoloRicola[] = [
  { codice: "9000001", sigla: "AA01", nome: "AST.50G PROVA ERBE 20", unita: "CT", prezzoUdm: 29 },
  { codice: "9000002", sigla: "AA02", nome: "CONFEZ.10AST.GR.50 PROVA", unita: "CT", prezzoUdm: 14.5 },
  { codice: "9000003", sigla: null, nome: "RI MICRO EXPO PROVA 36", unita: "SET", prezzoUdm: 60 },
  { codice: "9000004", sigla: null, nome: "EXPO PROVA BANCO", unita: "SET", prezzoUdm: 55 },
  { codice: "9000005", sigla: null, nome: "SACCHETTO PROVA", unita: "PZ", prezzoUdm: 1 },
];
const base = { tipo: "ZOR", riferimento: null, statoRicola: "Fatturato", status: "completato" as const, controllo: null };
const ORDINI: OrdineRicola[] = [
  { ...base, numero: "7000001", data: "2026-01-15", cliente: "ALFA SRL", destinatario: "ALFA SRL", localita: "PISA", totale: 303.42, righe: [["9000001", 10, 222.2, ], ["9000003", 2, 81.22], ["9000005", 5, 0]] },
  { ...base, numero: "7000002", data: "2026-03-10", cliente: "ALFA SRL", destinatario: "ALFA SRL", localita: "LUCCA", riferimento: "rif 2", totale: 39.55, righe: [["9000004", 1, 39.55]] },
  { ...base, numero: "7000003", data: "2026-11-20", cliente: "BETA SPA", destinatario: "BETA SPA", localita: "SIENA", statoRicola: "Aperto", status: "in_attesa", controllo: "Blocco fido", totale: 130.5, righe: [["9000002", 10, 130.5]] },
  { ...base, numero: "7000004", data: "2026-11-21", cliente: "BETA SPA", destinatario: "BETA SPA", localita: "SIENA", totale: 0, righe: [["9000005", 20, 0]] },
];
const CLIENTI_DA_CREARE: ClienteRicolaDaCreare[] = [
  { sedi: ["ALFA SRL|PISA", "ALFA SRL|LUCCA"], nome: "ALFA SRL", partita_iva: "12345678901", indirizzo: null, cap: null, citta: "Pisa", provincia: "PI", telefono: null, fonte: "prova" },
  { sedi: ["BETA SPA|SIENA"], nome: "BETA SPA", partita_iva: "01234567890", indirizzo: null, cap: null, citta: "Siena", provincia: "SI", telefono: null, fonte: "prova" },
  { sedi: ["GAMMA|PRATO"], nome: "GAMMA", partita_iva: null, indirizzo: null, cap: null, citta: "Prato", provincia: "PO", telefono: null, fonte: "prova" },
];
const catalogo: ProdottoRicolaCrm[] = [
  { id: "p1", codice: "9000001", nome: "Prova erbe", pezzi_per_cartone: 20, prezzo_listino: 1.41, prezzo_vendita: 1.41 },
  { id: "espo36", codice: null, nome: "ESPOSITORE PROVA 36 pz", pezzi_per_cartone: 1, prezzo_listino: 40.61, prezzo_vendita: 40.61 },
  { id: "banco", codice: null, nome: "EXPO BANCO", pezzi_per_cartone: 1, prezzo_listino: 39.55, prezzo_vendita: 39.55 },
];
const TOTALE = 473.47;
const somma = (xs: number[]) => Math.round(xs.reduce((s, x) => s + x * 100, 0)) / 100;
const sedi = [...new Set(ORDINI.map(chiaveSedeRicola))];
const tuttiScelti = Object.fromEntries(sedi.map((s, i) => [s, `c${i}`]));

describe("articoli", () => {
  it("pezzi: cartoni dalla descrizione, espositori e pezzi singoli 1, mai inventati", () => {
    expect(pezziDaArticolo({ nome: "AST.50G PROVA ERBE 20", unita: "CT" })).toBe(20);
    expect(pezziDaArticolo({ nome: "CONFEZ.10AST.GR.50 PROVA", unita: "CT" })).toBe(10);
    expect(pezziDaArticolo({ nome: "RI MICRO EXPO 36 AST 50G 5G", unita: "SET" })).toBe(1);
    expect(pezziDaArticolo({ nome: "CAMP.1000PZ PROVA (63M-1X2,5G)", unita: "CT" })).toBeNull();
  });

  it("per codice; i due espositori senza codice proposti per prezzo; promo a 0 € a parte", () => {
    const ab = abbinaArticoli(ARTICOLI, ORDINI, catalogo);
    const per = new Map(ab.map((a) => [a.articolo.codice, a]));
    expect(per.get("9000001")).toMatchObject({ esito: "codice", prodotto: { id: "p1" } });
    expect(per.get("9000003")).toMatchObject({ esito: "proposta", prodotto: { id: "espo36" } });
    expect(per.get("9000004")).toMatchObject({ esito: "proposta", prodotto: { id: "banco" } });
    expect(per.get("9000002")?.esito).toBe("nuovo");
    expect(per.get("9000005")?.esito).toBe("promo");
    // Ogni articolo in un solo gruppo, nessuno perso.
    expect(ab).toHaveLength(ARTICOLI.length);
    expect(somma(ab.map((a) => a.netto))).toBe(TOTALE);
  });

  it("proposta mai automatica; nuovo con i pezzi letti; prezzo a pezzo dal prezzo per unità", () => {
    const ab = abbinaArticoli(ARTICOLI, ORDINI, catalogo);
    const x = risolviArticoli(ab, {}, catalogo);
    expect(x.get("9000003")).toBeNull();
    expect(x.get("9000001")).toEqual({ prodottoId: "p1", pezzi: 20 });
    expect(x.get("9000002")).toEqual({ prodottoId: "nuovo:9000002", pezzi: 10 });
    expect(x.get("9000005")).toBe("salta");
    const x2 = risolviArticoli(ab, { "9000003": { tipo: "prodotto", prodottoId: "espo36" } }, catalogo);
    expect(x2.get("9000003")).toEqual({ prodottoId: "espo36", pezzi: 1 });
    expect(prodottoNuovo(ARTICOLI[1], 10)).toEqual({ nome: ARTICOLI[1].nome, codice: "9000002", pezzi_per_cartone: 10, prezzo_listino: 1.45 });
  });
});

describe("piano", () => {
  const ab = abbinaArticoli(ARTICOLI, ORDINI, catalogo);
  const scelte = Object.fromEntries(
    ab.filter((a) => a.esito === "proposta").map((a) => [a.articolo.codice, { tipo: "prodotto" as const, prodottoId: a.prodotto!.id }]),
  );
  const articoli = risolviArticoli(ab, scelte, catalogo);

  it("tutto scelto: pronti (o solo promo), totali delle righe identici al centesimo", () => {
    const piano = pianificaOrdiniRicola(ORDINI, { articoli, clientiScelti: tuttiScelti, esistenti: [] });
    expect(piano.map((p) => p.esito)).toEqual(["pronto", "pronto", "pronto", "solo_promo"]);
    for (const p of piano.slice(0, 3)) expect(totaleRighe(p.righe)).toBe(p.ordine.totale);
    const mesi = fatturatoPerMeseRicola(piano);
    expect(somma(mesi.map((m) => m.entrano))).toBe(TOTALE);
    expect(somma(mesi.map((m) => m.fuori))).toBe(0);
  });

  it("senza cliente o articolo non sistemato: fuori, mai importato a metà", () => {
    const piano = pianificaOrdiniRicola(ORDINI, { articoli: risolviArticoli(ab, {}, catalogo), clientiScelti: {}, esistenti: [] });
    expect(piano.every((p) => p.esito === "senza_cliente")).toBe(true);
    const piano2 = pianificaOrdiniRicola(ORDINI, { articoli: risolviArticoli(ab, {}, catalogo), clientiScelti: tuttiScelti, esistenti: [] });
    expect(piano2[0]).toMatchObject({ esito: "articoli_da_sistemare", righe: [] });
  });

  it("testata: numero Ricola come codice, nota con il marcatore (niente notifiche), stato del portale", () => {
    const p = pianificaOrdiniRicola(ORDINI, { articoli, clientiScelti: tuttiScelti, esistenti: [] })[2];
    const t = testataOrdineRicola(p);
    expect(t).toMatchObject({ codice: "7000003", data_ordine: "2026-11-20", status: "in_attesa", totale: 130.5, cliente_id: p.clienteId });
    expect(numeroRicolaDaNota(t.note)).toBe("7000003");
    expect(t.note.startsWith("[Import storico]")).toBe(true);
  });

  it("rilanciabile: già importato o nel cestino non si rifà", () => {
    const [o1, o2] = ORDINI;
    const esistenti: OrdineRicolaCrm[] = [
      { id: "x1", codice: o1.numero, cliente_id: "c0", data_ordine: o1.data, totale: o1.totale, deleted_at: null, note: `[Import storico] Ordine Ricola n. ${o1.numero}`, status: "completato" },
      { id: "x2", codice: o2.numero, cliente_id: "c0", data_ordine: o2.data, totale: o2.totale, deleted_at: "2026-12-08", note: `[Import storico] Ordine Ricola n. ${o2.numero}`, status: "completato" },
    ];
    const piano = pianificaOrdiniRicola(ORDINI, { articoli, clientiScelti: tuttiScelti, esistenti });
    expect(piano[0].esito).toBe("gia_presente");
    expect(piano[1].esito).toBe("nel_cestino");
    expect(ordiniImportatiRicola(esistenti)).toHaveLength(2);
  });
});

describe("ordini inseriti a mano", () => {
  const riga = { cliente_id: "c", codice: null, totale: 100, deleted_at: null };
  const esistenti: OrdineRicolaCrm[] = [
    { ...riga, id: "a", data_ordine: "2026-02-10", note: "Ordine al telefono", status: "completato" },
    { ...riga, id: "b", data_ordine: "2026-03-01", note: null, status: "in_attesa" },
    { ...riga, id: "c", data_ordine: "2025-12-15", note: "Storico 2025 ricostruito", status: "completato" },
    { ...riga, id: "d", data_ordine: "2026-01-20", note: null, status: "annullato" },
    { ...riga, id: "e", data_ordine: "2026-01-21", note: null, status: "completato", deleted_at: "2026-11-01" },
    { ...riga, id: "f", data_ordine: "2026-04-01", note: "[Import storico] Ordine Ricola n. 7000009", status: "completato" },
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
    const conNuovo = [...catalogo, { id: "creato", codice: "9000002", nome: ARTICOLI[1].nome, pezzi_per_cartone: 10 }];
    const ab = abbinaArticoli(ARTICOLI, ORDINI, conNuovo);
    const x = risolviArticoli(ab, { "9000002": { tipo: "nuovo", pezzi: 10 } }, conNuovo);
    expect(x.get("9000002")).toEqual({ prodottoId: "creato", pezzi: 10 });
  });
});

describe("clienti da creare", () => {
  it("sedi già scelte escluse; stessa partita IVA = cliente esistente", () => {
    const clienti = [{ id: "beta", nome: "Beta", citta: "Siena", partita_iva: "IT01234567890" }];
    const out = clientiDaCreare(CLIENTI_DA_CREARE, clienti, { "ALFA SRL|PISA": "c1", "ALFA SRL|LUCCA": "c1" });
    expect(out.map((x) => x.dati.nome)).toEqual(["BETA SPA", "GAMMA"]);
    expect(out[0].esistente?.id).toBe("beta");
    expect(out[1].esistente).toBeNull();
  });
});
