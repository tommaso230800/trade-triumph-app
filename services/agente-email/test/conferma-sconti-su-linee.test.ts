// Conferma d'ordine su più pagine in cui ogni articolo è seguito da una linea per
// sconto ("Sconto Contratto | 20,00- % | 74,59-") e da una per l'IVA, e il "Prezzo"
// è il valore lordo della riga. Posizioni delle celle prese dal caso reale
// (conferma di una mandante inoltrata da Tommaso), descrizioni abbreviate.
import { describe, expect, it } from "vitest";
import { leggiDocumento, leggiRighe, treSconti } from "../src/analisi/documento.ts";
import type { Cella } from "../src/tipi.ts";

/** Una linea: celle "x-fine|testo" come nel log di diagnosi. */
const linea = (y: number, ...celle: string[]): Cella[] =>
  celle.map((c) => {
    const [pos, ...t] = c.split("|");
    const [x, fine] = pos.split("-").map(Number);
    return { x, fine, testo: t.join("|"), y };
  });

function intestazionePagina(pagina: number, y0: number): Cella[][] {
  let y = y0;
  const l = (...c: string[]) => linea((y -= 12), ...c);
  return [
    l(`493-552|Pagina ${pagina} di 3`),
    l("156-341|Conferma Ordine"),
    l("203-294|Order confirmation"),
    l("39-218|Destinatario della merce / Destination", "314-430|Committente / Customer"),
    l("39-62|76167", "314-337|76167"),
    l("39-115|CLIENTE DI PROVA S.R.L.", "314-390|CLIENTE DI PROVA S.R.L."),
    l("16-133|Informazioni/Information"),
    l("16-126|Numero/Data Ns. Ordine", "155-242|625345/03.12.2026", "285-393|Numero/Data Vs. ordine", "424-516|7342 del 03 12 2026"),
    l("15-68|Order No/Date", "285-374|Customer Order No/Date"),
    l("16-64|Peso lordo", "155-205|11.092,340", "285-363|Data di consegna", "427-477|14.12.2026"),
    l("15-76|Gross Weight Kg", "285-343|Date of Delivery"),
    l("16-60|Incoterms", "155-237|FH Franco destino", "282-393|Condizioni di pagamento", "427-491|PAGAMENTO"),
    l("15-78|Terms of Delivery", "285-351|Payment condition", "427-505|ANTICIPATO 3%"),
    l("23-124|Materiale/descrizione", "306-346|Quantità", "413-445|Prezzo", "513-550|Importo"),
    l("23-107|Item / Description", "306-346|Quantity"),
  ];
}

function sconti(y: number, ...valori: [string, string, string][]): Cella[][] {
  return valori.map(([nome, perc, importo], i) => linea(y - i * 12, `23-91|${nome}`, `300-333|${perc}`, `420-448|${importo}`));
}
const iva = (y: number, perc: string, importo: string) => linea(y, "23-84|IVA 22% Vendite", "156-165|V5", `300-332|${perc}`, `523-548|${importo}`);

function documento(): Cella[][] {
  const p1 = intestazionePagina(1, 820); // ultima y: 640
  const p2 = intestazionePagina(2, 820 - 10_000);
  const p3 = intestazionePagina(3, 820 - 20_000);
  return [
    ...p1,
    linea(628, "23-168|P0861608/ SK 1000ml brik ACE", "305-347|12,00 SC", "414-445|372,96", "516-547|144,90"),
    ...sconti(616, ["Sconto Contratto", "20,00- %", "74,59-"], ["Sconto Promo 2", "47,85- %", "142,77-"], ["Sconto Carico", "4,00- %", "6,22-"], ["Sconto Pagamento", "3,00- %", "4,48-"]),
    iva(568, "22,00 %", "31,88"),
    linea(556, "23-203|P0865026/ SK S.Z. 1000ml brik Arancia", "305-347|24,00 SC", "414-445|820,80", "516-547|367,18"),
    ...sconti(544, ["Sconto Contratto", "20,00- %", "164,16-"], ["Sconto Promo 2", "39,95- %", "262,33-"], ["Sconto Carico", "4,00- %", "15,77-"], ["Sconto Pagamento", "3,00- %", "11,36-"]),
    iva(496, "22,00 %", "80,78"),
    linea(484, "23-197|P0865073/ SK S.Z. 1000ml brik Pesca", "305-347|12,00 SC", "414-445|410,40", "516-547|156,38"),
    ...sconti(472, ["Sconto Contratto", "20,00- %", "82,08-"]),
    // Pagina 2: gli sconti dell'ultimo articolo proseguono dopo l'intestazione ripetuta.
    ...p2,
    ...sconti(628 - 10_000, ["Sconto Promo 2", "48,85- %", "160,38-"], ["Sconto Carico", "4,00- %", "6,72-"], ["Sconto Pagamento", "3,00- %", "4,84-"]),
    iva(592 - 10_000, "22,00 %", "34,40"),
    linea(580 - 10_000, "23-184|09020034/ ZU Bicchiere Club Bibita", "305-347|17,00 SC", "420-445|60,18", "527-547|0,00"),
    linea(568 - 10_000, "23-84|IVA 22% Vendite", "156-165|V5", "298-335|100,00- %", "527-550|60,18-"),
    iva(556 - 10_000, "22,00 %", "0,00"),
    linea(544 - 10_000, "23-154|09021571/ CHEP PL 80x120", "308-344|1,00 SC", "425-445|0,00", "527-547|0,00"),
    linea(532 - 10_000, "23-225|_____________________________________________"),
    linea(520 - 10_000, "23-148|bonifico euro 15.461.66 data 04/12"),
    linea(508 - 10_000, "23-37|salti"),
    ...p3,
    linea(628 - 20_000, "23-266|Scar.: 7/11,30 cons. Ddt. Preavv. tel. sig. Livio"),
    linea(616 - 20_000, "287-426|Importo al netto di Noli e IVA", "502-547|668,46"),
    linea(604 - 20_000, "380-428|Totale IVA", "508-547|147,06"),
    linea(592 - 20_000, "380-446|Importo totale", "478-550|815,52 EUR"),
  ];
}

describe("conferma con sconti e IVA su linee proprie", () => {
  it("legge ogni articolo con codice, sconti delle linee sotto, prezzo unitario dal valore di riga; ignora IVA e intestazioni ripetute", () => {
    const r = leggiRighe(documento());
    expect(r.map((x) => [x.codice, x.descrizione, x.quantita, x.unita, x.prezzo, x.unitaPrezzo, x.sconti, x.importo, x.omaggio])).toEqual([
      ["P0861608", "SK 1000ml brik ACE", 12, "cartoni", 31.08, "cartoni", [20, 47.85, 4, 3], 144.9, false],
      ["P0865026", "SK S.Z. 1000ml brik Arancia", 24, "cartoni", 34.2, "cartoni", [20, 39.95, 4, 3], 367.18, false],
      // Sconti a cavallo fra due pagine.
      ["P0865073", "SK S.Z. 1000ml brik Pesca", 12, "cartoni", 34.2, "cartoni", [20, 48.85, 4, 3], 156.38, false],
      // Sconto 100% (anche se la linea è intitolata "IVA"): omaggio.
      ["09020034", "ZU Bicchiere Club Bibita", 17, "cartoni", 60.18, null, [], 0, true],
      ["09021571", "CHEP PL 80x120", 1, "cartoni", 0, null, [], 0, false],
    ]);
  });

  it("se il valore di riga non torna con l'importo, il prezzo resta quello scritto", () => {
    const l = documento().map((r) => r.map((c) => (c.testo === "144,90" ? { ...c, testo: "150,00" } : c)));
    const prima = leggiRighe(l)[0];
    expect([prima.prezzo, prima.unitaPrezzo]).toEqual([372.96, null]);
  });

  it("numero, data, riferimento del cliente, consegna e imponibile dall'intestazione", () => {
    const righe = documento();
    const testo = righe.map((r) => r.map((c) => c.testo).join("  ")).join("\n");
    const d = leggiDocumento(testo, righe, "2026-12-05");
    expect(d.tipo).toBe("conferma");
    expect(d.numero).toBe("625345");
    expect(d.data).toBe("2026-12-03");
    expect(d.riferimentoOrdine).toBe("7342");
    expect(d.consegna).toBe("2026-12-14");
    expect(d.imponibile).toBe(668.46);
  });

  it("\"Order No/Date\" non è un numero d'ordine", () => {
    expect(leggiDocumento("Order confirmation\nOrder No/Date", [], "2026-12-05").numero).toBeNull();
    expect(leggiDocumento("Conferma ordine n. 12/A del 3/12", [], "2026-12-05").numero).toBe("12/A");
  });

  it("più di tre sconti: dal terzo in poi combinati a cascata, stesso netto", () => {
    expect(treSconti([20, 47.85, 4, 3])).toEqual([20, 47.85, 6.88]);
    expect(treSconti([10, 5])).toEqual([10, 5, 0]);
    expect(treSconti([])).toEqual([0, 0, 0]);
    const netto = (s: number[]) => s.reduce((f, x) => f * (1 - x / 100), 1);
    expect(netto(treSconti([20, 39.95, 4, 3]))).toBeCloseTo(netto([20, 39.95, 4, 3]), 6);
  });
});

// ── Dalla lettura al confronto con l'ordine ──────────────────────────────────
import { createHash } from "node:crypto";
import { pianifica } from "../src/analisi/piano.ts";
import type { Contesto, Messaggio, OrdineCrm } from "../src/tipi.ts";
import { CASELLE, PREF, contesto as base, crmFinto } from "./fixture.ts";

const MANDANTE = "a0000000-0000-4000-8000-0000000000f1";
const CLIENTE = "d0000000-0000-4000-8000-0000000000f1";
const prodotto = (n: number, codice: string, nome: string) => ({ id: `b0000000-0000-4000-8000-0000000000${(0xf0 + n).toString(16)}`, azienda_id: MANDANTE, nome, codice, formato: "1 l", pezzi_per_cartone: 12, prezzo_listino: 2.59, prezzo_vendita: null });
const CAT = [prodotto(1, "P0861608", "Succo ACE brik 1l"), prodotto(2, "P0865026", "Succo Arancia brik 1l"), prodotto(3, "P0865073", "Succo Pesca brik 1l"), prodotto(4, "09020034", "Bicchiere Club")];
const ctx: Contesto = {
  ...base,
  aziende: [...base.aziende, { id: MANDANTE, nome: "MANDANTE SUCCHI S.P.A.", email: null, partita_iva: null, alias: [], contatti: [] }],
  clienti: [...base.clienti, { id: CLIENTE, nome: "CLIENTE DI PROVA", ragione_sociale: "CLIENTE DI PROVA S.R.L.", partita_iva: null, email: null, pec: null, email_aggiuntive: [], citta: null, alias: [] }],
  prodotti: [...base.prodotti, ...CAT],
};

describe("conferma con sconti su linee proprie → confronto con l'ordine", () => {
  it("ordine con le stesse quantità e gli stessi prezzi netti: nessuna differenza di righe o prezzi", async () => {
    const righe = documento();
    const testo = righe.map((r) => r.map((c) => c.testo).join("  ")).join("\n");
    const contenuto = Buffer.from(JSON.stringify(righe));
    const msg: Messaggio = {
      messageId: "<conf@esempio.it>", ricevuta: new Date("2026-12-05T16:14:59Z"),
      da: { nome: "Tommaso", email: "tommasosalti@gmail.com" }, a: ["tommasosalti@gmail.com"], cc: [],
      oggetto: "Ordine cliente", testo: "", inReplyTo: null, references: [], intestazioni: {},
      allegati: [{ nome: "0000625345.pdf", mime: "application/pdf", dimensione: 90_000, sha256: createHash("sha256").update(contenuto).digest("hex"), contenuto, testo, righe, leggibile: true, motivoIlleggibile: null }],
    };
    // Ordine come inserito nel CRM: prezzo al pezzo lordo, tre sconti (gli ultimi due della conferma combinati).
    const riga = (i: number, ct: number, prezzoCartone: number, sc2: number, omaggio = false) => ({
      id: `r${i}`, prodotto_id: CAT[i].id, prodotto_nome: CAT[i].nome, prodotto_codice: CAT[i].codice, quantita_cartoni: ct, quantita_pezzi: 0, pezzi_per_cartone: 12,
      prezzo_unitario: omaggio ? 0 : prezzoCartone / 12, sc1: omaggio ? 0 : 20, sc2: omaggio ? 0 : sc2, sc3: omaggio ? 0 : 6.88, is_omaggio: omaggio,
    });
    const o: OrdineCrm = {
      id: "f0000000-0000-4000-8000-0000000000f1", codice: "ORD-2026-2032", azienda_id: MANDANTE, cliente_id: CLIENTE, data_ordine: "2026-12-03", status: "in_attesa", totale: 668.46, note: null, data_consegna_prevista: null, fonti: [],
      righe: [riga(0, 12, 31.08, 47.85), riga(1, 24, 34.2, 39.95), riga(2, 12, 34.2, 48.85), riga(3, 17, 0, 0, true)],
    };
    const a = await pianifica(msg, ctx, crmFinto([o]), { caselle: CASELLE, preferenze: PREF, lotto: null, correzioni: { mandante_id: MANDANTE, cliente_id: CLIENTE, ordine_id: o.id } });
    const c = a.azioni.find((x) => x.tipo === "conferma");
    expect((c?.crm?.conferma as { ordine_id: string }).ordine_id).toBe(o.id);
    // Resta solo il bancale (CHEP), che è davvero nella conferma ma non nell'ordine.
    expect(c?.daVerificare).toBe("CHEP PL 80x120: in conferma 1 cartoni non ordinati");
  });
});
