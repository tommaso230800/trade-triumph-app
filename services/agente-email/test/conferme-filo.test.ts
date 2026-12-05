// Conferme e proforma che arrivano DOPO un ordine mandato per email: il bot
// deve collocare il documento sull'ordine giusto, che esista già (creato dal
// bot, salvato dalla sua bozza o inserito a mano) oppure no (solo bozza).
// Dati di prova, nessun dato reale.
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { ordineDaVerificare, pianifica, type Filo } from "../src/analisi/piano.ts";
import { stessoFilo } from "../src/analisi/testo.ts";
import type { Cella, Contesto, Messaggio, OrdineCrm } from "../src/tipi.ts";
import { CASELLE, PREF, contesto as base, crmFinto } from "./fixture.ts";

const MANDANTE = "a0000000-0000-4000-8000-0000000000f1";
const CLIENTE = "d0000000-0000-4000-8000-0000000000f1";
const BOZZA = "e0000000-0000-4000-8000-0000000000b1";
const prodotto = (n: number, nome: string, ppc: number) => ({ id: `b0000000-0000-4000-8000-0000000000${n.toString(16).padStart(2, "0")}`, azienda_id: MANDANTE, nome, codice: null, formato: null, pezzi_per_cartone: ppc, prezzo_listino: 19.9, prezzo_vendita: null });
const P = { med: prodotto(1, "MEDITERRANEA 200 ml", 24), bot: prodotto(3, "BOTANICAL TONICA 200", 24), timo: prodotto(2, "TIMO 200 ml", 24), ars: prodotto(7, "ARANCIA ROSSA ARS", 12), bio: prodotto(8, "ARANCIA ROSSA BIO", 12), te: prodotto(10, "TE LIMONE ARS", 12) };

const ctx: Contesto = {
  ...base,
  aziende: [...base.aziende.filter((a) => a.nome !== "Polara"), { id: MANDANTE, nome: "BIBITE ESEMPIO S.R.L.", email: null, partita_iva: null, alias: [], contatti: [] }],
  clienti: [...base.clienti, { id: CLIENTE, nome: "I TRE ARTIGIANI S.N.C. DI ROSSI MARIO E BIANCHI LUCA", ragione_sociale: null, partita_iva: null, email: null, pec: null, email_aggiuntive: [], citta: "Prato", alias: [] }],
  prodotti: Object.values(P),
};

/** Tabella come la ricostruisce il lettore PDF: celle con x/fine/y. */
function tabella(righe: string[][]): Cella[][] {
  return righe.map((r, i) => r.map((t, j) => ({ x: j * 100, fine: j * 100 + 90, testo: t, y: 800 - i * 12 })));
}

const RIGHE_CONFERMA = [
  ["Descrizione", "Q.tà CT", "Prezzo unit.", "Importo"],
  ["MEDITERRANEA 200 ml", "5", "0,59", "70,80"],
  ["BOTANICAL TONICA 200", "5", "0,59", "70,80"],
  ["TIMO 200 ml", "2", "0,59", "28,32"],
  ["ARANCIA ROSSA ARS", "5", "0,65", "39,00"],
  ["TE LIMONE ARS", "5", "0,69", "41,40"],
];

function conferma(opz: { oggetto?: string; nomeFile?: string; titolo?: string; righe?: string[][]; ricevuta?: string } = {}): Messaggio {
  const righe = opz.righe ?? RIGHE_CONFERMA;
  const titolo = opz.titolo ?? "CONFERMA D'ORDINE N. 456";
  const testo = [titolo, "Data: 07/12/2026", "Cliente: I TRE ARTIGIANI", ...righe.map((r) => r.join("  ")), "Totale imponibile 250,32"].join("\n");
  const contenuto = Buffer.from(testo);
  return {
    messageId: `<conf-${opz.ricevuta ?? "1"}@esempio.it>`, ricevuta: new Date(opz.ricevuta ?? "2026-12-07T09:00:00Z"),
    da: { nome: "Ordini", email: "ordini@esempio.it" }, a: ["tommasosalti@gmail.com"], cc: [],
    oggetto: opz.oggetto ?? "R: ORDINE I TRE ARTIGIANI 05/12/2026", testo: "Buongiorno, in allegato la conferma.\n\nCordiali saluti",
    inReplyTo: null, references: [], intestazioni: {},
    allegati: [{
      nome: opz.nomeFile ?? "Conferma_456.pdf", mime: "application/pdf", dimensione: 48_000, sha256: createHash("sha256").update(contenuto).digest("hex"), contenuto,
      testo, righe: tabella([[titolo], ["Data: 07/12/2026"], ...righe, ["Totale imponibile", "", "", "250,32"]]), leggibile: true, motivoIlleggibile: null,
    }],
  };
}

const filoBozza: Filo = { chiave: "bozza:ordine:esempio:1", tipo: "bozza_ordine", oggetto: "Fw: ORDINE I TRE ARTIGIANI 05/12/2026", ordine_id: null, bozza_id: BOZZA, azienda_id: MANDANTE, cliente_id: CLIENTE, data: "2026-12-05" };

function lettura(ordini: OrdineCrm[], fili: Filo[]) {
  return { ...crmFinto(ordini), fili: async () => fili };
}
const piano = (m: Messaggio, ordini: OrdineCrm[] = [], fili: Filo[] = []) => pianifica(m, ctx, lettura(ordini, fili), { caselle: CASELLE, preferenze: PREF, lotto: null });

function ordine(id: string, fonti: string[], righe: [typeof P.med, number, number][]): OrdineCrm {
  return {
    id, codice: "ORD-2026-0901", azienda_id: MANDANTE, cliente_id: CLIENTE, data_ordine: "2026-12-05", status: "in_attesa", totale: 0, note: null, data_consegna_prevista: null, fonti,
    righe: righe.map(([p, ct, prezzo], i) => ({ id: `r${i}`, prodotto_id: p.id, prodotto_nome: p.nome, prodotto_codice: null, quantita_cartoni: ct, quantita_pezzi: 0, pezzi_per_cartone: p.pezzi_per_cartone, prezzo_unitario: prezzo, sc1: 0, sc2: 0, sc3: 0, is_omaggio: false })),
  };
}

describe("conversazione", () => {
  it("risposta e inoltro dello stesso ordine sono la stessa conversazione; oggetti generici no", () => {
    expect(stessoFilo("R: ORDINE I TRE ARTIGIANI 05/12/2026", "Fw: ORDINE I TRE ARTIGIANI 05/12/2026")).toBe(true);
    expect(stessoFilo("RE: R: I: Ordine I tre Artigiani 05/12/2026", "ORDINE I TRE ARTIGIANI 05/12/2026")).toBe(true);
    expect(stessoFilo("R: Ordine", "Ordine")).toBe(false);
    expect(stessoFilo("Conferma ordine", "Conferma ordine")).toBe(false);
    expect(stessoFilo("R: ORDINE BAR CENTRALE 05/12/2026", "ORDINE I TRE ARTIGIANI 05/12/2026")).toBe(false);
  });
});

describe("conferma dopo un ordine mandato per email", () => {
  it("solo bozza aperta + conferma completa → ordine dalla conferma, che chiude la bozza", async () => {
    const a = await piano(conferma(), [], [filoBozza]);
    expect(a.mandante?.id).toBe(MANDANTE);
    expect(a.grossista?.id).toBe(CLIENTE);
    const o = a.azioni.find((x) => x.tipo === "ordine");
    expect(o, JSON.stringify(a.azioni.map((x) => [x.tipo, x.titolo, x.daVerificare]))).toBeTruthy();
    expect(o!.titolo).toContain("sostituisce la bozza del 05/12/2026");
    expect(o!.crm!.chiudi_bozza).toBe(BOZZA);
    expect((o!.crm!.ordine as { righe: unknown[] }).righe).toHaveLength(5);
    expect(o!.crm!.conferma).toBeTruthy();
    expect((o!.crm!.documento as { entita: string }).entita).toBe("ordine");
    expect(a.azioni.some((x) => x.tipo === "bozza_ordine")).toBe(false);
  });

  it("proforma con bozza aperta → stesso trattamento della conferma", async () => {
    const a = await piano(conferma({ titolo: "FATTURA PROFORMA N. 77", nomeFile: "Proforma_77.pdf" }), [], [filoBozza]);
    const o = a.azioni.find((x) => x.tipo === "ordine");
    expect(o?.titolo).toMatch(/^Nuovo ordine dalla proforma/);
    expect(o?.crm?.chiudi_bozza).toBe(BOZZA);
  });

  it("bozza già salvata come ordine → la conferma va su QUELL'ordine, anche con righe diverse", async () => {
    const o = ordine("f0000000-0000-4000-8000-000000000001", [filoBozza.chiave], [[P.med, 5, 0.59], [P.bot, 5, 0.59], [P.timo, 3, 0.59]]);
    const a = await piano(conferma(), [o], [filoBozza]);
    const c = a.azioni.find((x) => x.tipo === "conferma");
    expect(c?.crm?.conferma, JSON.stringify(a.azioni.map((x) => [x.tipo, x.titolo, x.daVerificare]))).toBeTruthy();
    expect((c!.crm!.conferma as { ordine_id: string }).ordine_id).toBe(o.id);
    expect(c!.daVerificare).toBeTruthy(); // le differenze sono elencate
    // Abbinata all'ordine: l'ordine si segna verificato anche con differenze (te le elenca la coda).
    expect(c!.crm!.verifica_ordine).toBe(o.id);
    expect(ordineDaVerificare(c!.crm!)).toBe(o.id);
    expect(a.azioni.some((x) => x.tipo === "ordine" || x.tipo === "bozza_ordine")).toBe(false);
  });

  it("ordine creato direttamente dal bot → conferma collegata", async () => {
    const o = ordine("f0000000-0000-4000-8000-000000000002", ["ordine:esempio:2"], [[P.med, 5, 0.59], [P.bot, 5, 0.59], [P.timo, 2, 0.59], [P.ars, 5, 0.65], [P.te, 5, 0.69]]);
    const filo: Filo = { ...filoBozza, chiave: "ordine:esempio:2", tipo: "ordine", ordine_id: o.id, bozza_id: null };
    const a = await piano(conferma(), [o], [filo]);
    const c = a.azioni.find((x) => x.tipo === "conferma");
    expect((c?.crm?.conferma as { ordine_id: string } | undefined)?.ordine_id).toBe(o.id);
    expect(c?.titolo).toContain("righe coincidenti");
  });

  it("bozza aperta + conferma con una riga non riconosciuta → documento sulla mandante e sul cliente, da completare; nessuna seconda bozza", async () => {
    const righe = [...RIGHE_CONFERMA, ["GAZZOSA SPECIALE 33cl", "3", "0,70", "50,40"]];
    const a = await piano(conferma({ righe }), [], [filoBozza]);
    expect(a.azioni.some((x) => x.tipo === "bozza_ordine" || x.tipo === "ordine")).toBe(false);
    const d = a.azioni.find((x) => x.tipo === "documento");
    expect(d?.daVerificare).toMatch(/bozza d'ordine del 05\/12\/2026/);
    const doc = d!.crm!.documento as { entita: string; entita_id: string; customer_id: string };
    expect([doc.entita, doc.entita_id, doc.customer_id]).toEqual(["azienda", MANDANTE, CLIENTE]);
  });

  it("ordine inserito a mano nell'app (nessuna conversazione) → abbinato per mandante, cliente, prodotti e data", async () => {
    const o = ordine("f0000000-0000-4000-8000-000000000003", [], [[P.med, 5, 0.59], [P.bot, 5, 0.59], [P.timo, 2, 0.59], [P.ars, 5, 0.65], [P.te, 5, 0.69]]);
    const a = await piano(conferma({ oggetto: "Conferma d'ordine 456" }), [o], []);
    const c = a.azioni.find((x) => x.tipo === "conferma");
    expect((c?.crm?.conferma as { ordine_id: string } | undefined)?.ordine_id).toBe(o.id);
  });

  it("nessun ordine e nessuna bozza → ordine creato dalla conferma (senza chiudere nulla)", async () => {
    const a = await piano(conferma({ oggetto: "Conferma d'ordine 456" }), [], []);
    const o = a.azioni.find((x) => x.tipo === "ordine");
    expect(o?.titolo).toMatch(/^Nuovo ordine dalla conferma/);
    expect(o?.crm?.chiudi_bozza).toBeUndefined();
    expect(ordineDaVerificare(o!.crm!)).toBe((o!.crm!.ordine as { id: string }).id);
  });

  it("verifica: azioni salvate prima del campo verifica_ordine riconosciute dal documento; mai nelle prove né senza documento sull'ordine", () => {
    const vecchia = { tipo: "conferma", conferma: { ordine_id: "o1" }, documento: { entita: "ordine", entita_id: "o1" } };
    expect(ordineDaVerificare(vecchia)).toBe("o1");
    expect(ordineDaVerificare({ ...vecchia, lotto: "prova-1" })).toBeNull();
    expect(ordineDaVerificare({ tipo: "conferma", conferma: { id: "c" }, documento: { entita: "azienda", entita_id: "a1" } })).toBeNull();
    expect(ordineDaVerificare({ tipo: "conferma", notifica: {} })).toBeNull();
  });

  it("stessa conferma rielaborata dopo la creazione dell'ordine → nessun doppione", async () => {
    const a = await piano(conferma(), [], [filoBozza]);
    const o = a.azioni.find((x) => x.tipo === "ordine")!;
    const creato = { ...ordine((o.crm!.ordine as { id: string }).id, [o.chiave, filoBozza.chiave], []), righe: (o.crm!.ordine as { righe: OrdineCrm["righe"] }).righe };
    const b = await piano(conferma(), [creato], [filoBozza]);
    expect(b.azioni.filter((x) => x.tipo === "ordine").map((x) => x.chiave)).toEqual([o.chiave]);
  });
});

describe("conferma scritta nel testo, senza allegato", () => {
  const aParole = (): Messaggio => ({
    messageId: "<conf-testo@esempio.it>", ricevuta: new Date("2026-12-06T09:00:00Z"),
    da: { nome: "Ordini", email: "ordini@esempio.it" }, a: ["tommasosalti@gmail.com"], cc: [],
    oggetto: "R: ORDINE I TRE ARTIGIANI 05/12/2026", testo: "Buongiorno, confermiamo l'ordine. Consegna prevista giovedì 10/12.\n\nCordiali saluti",
    inReplyTo: null, references: [], intestazioni: {}, allegati: [],
  });

  it("ordine già salvato dalla bozza → avviso collegato a quell'ordine, nessuna conferma con righe", async () => {
    const o = ordine("f0000000-0000-4000-8000-000000000004", [filoBozza.chiave], [[P.med, 5, 0.59]]);
    const a = await piano(aParole(), [o], [filoBozza]);
    const c = a.azioni.find((x) => x.tipo === "conferma");
    expect(c?.crm?.conferma).toBeUndefined();
    expect((c?.crm?.notifica as { link: string }).link).toBe(`/ordini?ordine=${o.id}`);
    expect((c?.crm?.notifica as { testo: string }).testo).toContain("confermiamo l'ordine");
    expect(c?.daVerificare).toBeNull();
    expect(ordineDaVerificare(c!.crm!)).toBeNull(); // nessun documento dell'azienda: non si verifica da solo
  });

  it("solo bozza → avviso: salva la bozza come ordine", async () => {
    const a = await piano(aParole(), [], [filoBozza]);
    const c = a.azioni.find((x) => x.tipo === "conferma");
    expect((c?.crm?.notifica as { link: string }).link).toBe(`/ordini?bozza=${BOZZA}`);
    expect(c?.daVerificare).toMatch(/salva la bozza/);
    expect(a.azioni.some((x) => x.tipo === "ordine" || x.tipo === "bozza_ordine")).toBe(false);
  });

  it("nessuna conversazione nota → nessun avviso di conferma", async () => {
    const a = await piano(aParole(), [], []);
    expect(a.azioni.some((x) => x.tipo === "conferma")).toBe(false);
  });
});
