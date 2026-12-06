// Conferma su modulo prestampato: i titoli delle colonne sono in un font che
// non si estrae (escono simboli), le righe invece si leggono. Struttura presa
// dal caso reale, nomi e cifre di prova.
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { leggiRighe } from "../src/analisi/documento.ts";
import { pianifica, type Correzioni } from "../src/analisi/piano.ts";
import type { Cella, Contesto, Messaggio, OrdineCrm } from "../src/tipi.ts";
import { CASELLE, PREF, contesto as base, crmFinto } from "./fixture.ts";

const CANTINA = "a0000000-0000-4000-8000-0000000000e1";
const CLIENTE = "d0000000-0000-4000-8000-0000000000e1";
const prodotto = (n: number, nome: string) => ({ id: `b0000000-0000-4000-8000-0000000000${(0xe0 + n).toString(16)}`, azienda_id: CANTINA, nome, codice: null, formato: null, pezzi_per_cartone: 6, prezzo_listino: 2.25, prezzo_vendita: null });
const P = { scacco: prodotto(1, "Scacchiera Spumante Brut"), brut: prodotto(2, "Spumante Brut Collefiorito"), dolce: prodotto(3, "Spumante Dolce Collefiorito"), altro: prodotto(4, "Poggiomiranda Spumante Brut [750 ml]") };

const ctx: Contesto = {
  ...base,
  aziende: [...base.aziende, { id: CANTINA, nome: "CANTINE ESEMPIO S.R.L.", email: null, partita_iva: null, alias: [], contatti: ["ufficio.ordini@cantine-esempio.it"] }],
  clienti: [...base.clienti, { id: CLIENTE, nome: "VERDI GIOVANNI", ragione_sociale: "VERDI GIOVANNI", partita_iva: null, email: null, pec: null, email_aggiuntive: [], citta: "SOVICILLE SI", alias: [] }],
  prodotti: [...base.prodotti, ...Object.values(P)],
};

/** Linee del PDF con le x reali delle colonne. */
function linee(): Cella[][] {
  const l = (y: number, ...celle: [number, number, string][]) => celle.map(([x, fine, testo]) => ({ x, fine, testo, y }));
  return [
    l(800, [20, 80, "!\"#$%&'"], [300, 360, ")*!%)+\"$"]),
    l(780, [20, 500, "! \" &( % \" )\"*(&+,& -./ 0\") 12-11 ) \"0&+3\" )0 4 #\"%56"]),
    l(700, [20, 60, "123412"], [70, 90, "4215"], [100, 120, "G58"], [130, 150, "184"], [160, 220, "0577 /349508"], [230, 250, "SA"], [260, 500, "PAGAMENTO CONTRO ASSEGNO - SCARICO 08.00-12"]),
    l(680, [20, 200, "VERDI GIOVANNI"], [300, 340, "IDEM"]),
    l(670, [20, 200, "VIA PO n. 9"]),
    l(660, [20, 120, "53018 SOVICILLE"], [130, 140, "SI"], [150, 160, "IT"]),
    l(600, [20, 50, "160 X 6"], [55, 70, "CT."], [80, 230, "0,75 SCACCHIERA SPUMANTE BRUT"], [240, 300, "906SCA 1,7500"], [310, 330, "960"], [340, 390, "1.680,00"], [400, 410, "2-"], [420, 470, "1.638,00"], [480, 490, "22"]),
    l(588, [20, 50, "80 X 6"], [55, 70, "CT."], [80, 210, "0,75 COLLEFIORITO SPUMANTE"], [240, 260, "906CF"], [262, 300, "1,8000"], [310, 330, "480"], [340, 390, "864,00"], [400, 410, "5-"], [420, 470, "820,80"], [480, 490, "22"]),
    l(578, [80, 110, "BRUT"]),
    l(560, [80, 200, "CONSEGNA PREVIO ACCORDI"]),
    l(550, [80, 200, "PALLET A RENDERE 3"]),
    l(500, [340, 390, "1.080,00"], [420, 470, "2.458,80"]),
    l(490, [20, 40, "240"], [50, 60, "!\""], [420, 470, "540,94"]),
    l(480, [340, 390, "2.088,00"], [420, 470, "2.999,74"]),
    l(470, [20, 70, "03/12/26"], [80, 300, "R.D. CONTRO ASSEGNO"]),
  ];
}

function messaggio(righe: Cella[][], nome = "verdi.pdf"): Messaggio {
  const testo = righe.map((r) => r.map((c) => c.testo).join("  ")).join("\n");
  const contenuto = Buffer.from(JSON.stringify(righe));
  return {
    messageId: "<modulo@cantine-esempio.it>", ricevuta: new Date("2026-12-05T14:53:25Z"),
    da: { nome: "Ufficio ordini", email: "ufficio.ordini@cantine-esempio.it" }, a: ["tommasosalti@gmail.com"], cc: [],
    oggetto: "Fw: ORDINE VERDI", testo: "", inReplyTo: null, references: [], intestazioni: {},
    allegati: [{ nome, mime: "application/pdf", dimensione: 93_688, sha256: createHash("sha256").update(contenuto).digest("hex"), contenuto, testo, righe, leggibile: true, motivoIlleggibile: null }],
  };
}
const piano = (m: Messaggio, ordini: OrdineCrm[] = [], correzioni: Correzioni = {}) => pianifica(m, ctx, crmFinto(ordini), { caselle: CASELLE, preferenze: PREF, lotto: null, correzioni });

describe("modulo prestampato senza intestazione leggibile", () => {
  it("legge le due righe, la descrizione a capo e gli sconti; ignora indirizzi, note e totali", () => {
    const r = leggiRighe(linee());
    expect(r.map((x) => [x.quantita, x.unita, x.pezziPerCartone, x.descrizione, x.prezzo, x.unitaPrezzo, x.sconti, x.importo, x.codice])).toEqual([
      [160, "cartoni", 6, "0,75 SCACCHIERA SPUMANTE BRUT", 1.75, "pezzi", [2.5], 1638, "906SCA"],
      [80, "cartoni", 6, "0,75 COLLEFIORITO SPUMANTE BRUT", 1.8, "pezzi", [5], 820.8, "906CF"],
    ]);
  });

  it("righe che non tornano (quantità × prezzo ≠ importo) non diventano righe d'ordine", () => {
    const l = linee();
    l[6] = l[6].map((c) => (c.testo === "1.680,00" ? { ...c, testo: "1.999,00" } : c));
    expect(leggiRighe(l).map((x) => x.descrizione)).toEqual(["0,75 COLLEFIORITO SPUMANTE BRUT"]);
  });

  it("mandata dalla mandante, nessun ordine in AMG → Da abbinare; su richiesta ordine dalla conferma con le righe giuste", async () => {
    const a0 = await piano(messaggio(linee()));
    expect(a0.mandante?.id).toBe(CANTINA);
    expect(a0.grossista?.id).toBe(CLIENTE);
    expect(a0.azioni.find((x) => x.tipo === "conferma")?.chiave).toMatch(/^conferma-archivio:/);
    const a = await piano(messaggio(linee()), [], { ordine_id: null });
    const o = a.azioni.find((x) => x.tipo === "ordine");
    expect(o, JSON.stringify(a.azioni.map((x) => [x.tipo, x.titolo, x.daVerificare]))).toBeTruthy();
    const righe = (o!.crm!.ordine as { righe: { prodotto_id: string; quantita_cartoni: number; prezzo_unitario: number; sc1: number }[] }).righe;
    expect(righe.map((r) => [r.prodotto_id, r.quantita_cartoni, Number(r.prezzo_unitario), Number(r.sc1)])).toEqual([
      [P.scacco.id, 160, 1.75, 2.5],
      [P.brut.id, 80, 1.8, 5],
    ]);
  });

  it("ordine già in AMG con gli stessi prodotti → conferma collegata a quell'ordine", async () => {
    const o: OrdineCrm = {
      id: "f0000000-0000-4000-8000-0000000000e1", codice: "ORD-2026-0950", azienda_id: CANTINA, cliente_id: CLIENTE, data_ordine: "2026-12-02", status: "in_attesa", totale: 2458.8, note: null, data_consegna_prevista: null, fonti: [],
      righe: [[P.scacco, 160, 1.75, 2.5], [P.brut, 80, 1.8, 5]].map(([p, ct, pr, sc], i) => ({ id: `r${i}`, prodotto_id: (p as typeof P.scacco).id, prodotto_nome: (p as typeof P.scacco).nome, prodotto_codice: null, quantita_cartoni: ct as number, quantita_pezzi: 0, pezzi_per_cartone: 6, prezzo_unitario: pr as number, sc1: sc as number, sc2: 0, sc3: 0, is_omaggio: false })),
    };
    const a = await piano(messaggio(linee()), [o]);
    const c = a.azioni.find((x) => x.tipo === "conferma");
    expect((c?.crm?.conferma as { ordine_id: string } | undefined)?.ordine_id, JSON.stringify(a.azioni.map((x) => [x.tipo, x.titolo, x.daVerificare]))).toBe(o.id);
    expect(a.azioni.some((x) => x.tipo === "ordine")).toBe(false);
  });

  it("PDF della mandante del tutto illeggibile → archiviato sulla mandante e sul cliente, da guardare (non si perde)", async () => {
    const solo = linee().filter((r) => !/X 6/.test(r[0].testo));
    const a = await piano(messaggio(solo));
    const d = a.azioni.find((x) => x.tipo === "documento");
    expect(d?.daVerificare).toMatch(/non riconosciuto/);
    const doc = d!.crm!.documento as { entita: string; entita_id: string; customer_id: string; categoria: string };
    expect([doc.entita, doc.entita_id, doc.customer_id, doc.categoria]).toEqual(["azienda", CANTINA, CLIENTE, "Altri documenti"]);
  });
});
