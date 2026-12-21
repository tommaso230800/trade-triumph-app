// Caso reale (dati di prova): ordine scritto dall'agente alla mandante nel testo
// della mail, inoltrato a sé stesso da Outlook (riga "____" sopra l'intestazione),
// mandante senza email in anagrafica, cliente con ragione sociale lunga.
import { describe, expect, it } from "vitest";
import { pianifica } from "../src/analisi/piano.ts";
import { NON_PRODOTTO, sembraNonProdotto } from "../src/analisi/catalogo.ts";
import { dividiTesto } from "../src/analisi/testo.ts";
import { righeDaElenco } from "../src/analisi/documento.ts";
import type { Contesto, Messaggio } from "../src/tipi.ts";
import { CASELLE, PREF, contesto as base, crmFinto } from "./fixture.ts";

const MANDANTE = "a0000000-0000-4000-8000-0000000000f1";
const CLIENTE = "d0000000-0000-4000-8000-0000000000f1";
const prodotto = (n: number, nome: string, ppc = 24, formato: string | null = null) => ({ id: `b0000000-0000-4000-8000-0000000000${n.toString(16).padStart(2, "0")}`, azienda_id: MANDANTE, nome, codice: null, formato, pezzi_per_cartone: ppc, prezzo_listino: 19.9, prezzo_vendita: null });

const ctx: Contesto = {
  ...base,
  aziende: [...base.aziende.filter((a) => a.nome !== "Polara"), { id: MANDANTE, nome: "BIBITE ESEMPIO S.R.L.", email: null, partita_iva: null, alias: [], contatti: [] }],
  clienti: [...base.clienti, { id: "d0000000-0000-4000-8000-0000000000f2", nome: "Cliente", ragione_sociale: null, partita_iva: null, email: null, pec: null, email_aggiuntive: [], citta: null, alias: [] }, { id: CLIENTE, nome: "I TRE ARTIGIANI S.N.C. DI ROSSI MARIO E BIANCHI LUCA", ragione_sociale: "I TRE ARTIGIANI S.N.C. DI ROSSI MARIO E BIANCHI LUCA", partita_iva: null, email: null, pec: null, email_aggiuntive: [], citta: "Prato", alias: [] }],
  // Nomi come nel catalogo reale della mandante: la parola "Tonica" spesso manca o è in fondo.
  prodotti: [
    prodotto(1, "MEDITERRANEA 200 ml"), prodotto(2, "TIMO 200 ml"), prodotto(3, "BOTANICAL TONICA 200"), prodotto(4, "TONICA ARS", 12),
    prodotto(5, "TONICA DRY 200ml"), prodotto(6, "TONICA 1Lt", 6, "1L"), prodotto(7, "ARANCIA ROSSA ARS", 12), prodotto(8, "ARANCIA ROSSA BIO", 12),
    prodotto(9, "ARANCIA ROSSA", 6, "1L"), prodotto(10, "TE LIMONE ARS", 12), prodotto(11, "TE LIMONE BIO", 12),
  ],
};

const firma = "Salti Tommaso\nTel. 000 0000000\n[signatureImage]";
const originale = `________________________________
Da: Tommaso Salti <tommasosalti@gmail.com>
Inviato: Saturday, 05 December 2026 12:05:29
A: ordini <ordini@esempio.it>
Cc: Esempio - Giuseppe <giuseppe@esempio.it>
Oggetto: ORDINE I TRE ARTIGIANI 05/12/2026


Buongiorno,

vi trasmetto il seguente ordine per I tre Artigiani.

  *   5 confezioni di Tonica Mediterranea
  *   5 confezioni di Tonica Botanica
  *   2 confezioni di Tonica al Timo
  *   5 confezioni di Arancia Rossa
  *   5 confezioni di Tè al Limone

Il cliente avrebbe bisogno di ricevere le 12 confezioni entro venerdì 11 dicembre.

Mi confermate se la consegna entro venerdì è fattibile?

Attendo conferma ordine!

${firma}`;

function mail(testo: string, ricevuta = "2026-12-05T11:36:55Z"): Messaggio {
  return {
    messageId: `<${ricevuta}@prova>`, ricevuta: new Date(ricevuta), da: { nome: "Tommaso Salti", email: "tommasosalti@gmail.com" },
    a: ["tommasosalti@gmail.com"], cc: [], oggetto: "Fw: ORDINE I TRE ARTIGIANI 05/12/2026", testo,
    inReplyTo: null, references: [], intestazioni: {}, allegati: [],
  };
}

describe("ordine scritto nella mail e inoltrato da Outlook", () => {
  it("la riga di trattini bassi sopra l'intestazione apre l'inoltro, con i destinatari", () => {
    const d = dividiTesto(`\n\n${firma}\n${originale}`, "Fw: ORDINE");
    expect(d.inoltro?.email).toBe("tommasosalti@gmail.com");
    expect(d.inoltro?.destinatari).toEqual(["ordini@esempio.it", "giuseppe@esempio.it"]);
    expect(d.inoltro?.testo).toContain("5 confezioni di Tonica Mediterranea");
  });

  it("inoltro di un inoltro → il messaggio originale", () => {
    const doppio = `\n\n${firma}\n________________________________\nDa: Tommaso Salti <tommasosalti@gmail.com>\nInviato: Saturday, 05 December 2026 12:36:55\nA: Tommaso Salti <tommasosalti@gmail.com>\nOggetto: Fw: ORDINE I TRE ARTIGIANI 05/12/2026\n\n\n\n${firma}\n${originale}`;
    const d = dividiTesto(doppio, "Fw: Fw: ORDINE");
    expect(d.inoltro?.destinatari).toContain("ordini@esempio.it");
    expect(d.inoltro?.testo).toContain("Tonica al Timo");
  });

  it("elenco puntato → righe con quantità in cartoni, senza prezzo", () => {
    const r = righeDaElenco(originale);
    expect(r.map((x) => [x.descrizione, x.quantita, x.unita])).toEqual([
      ["Tonica Mediterranea", 5, "cartoni"],
      ["Tonica Botanica", 5, "cartoni"],
      ["Tonica al Timo", 2, "cartoni"],
      ["Arancia Rossa", 5, "cartoni"],
      ["Tè al Limone", 5, "cartoni"],
    ]);
    expect(r.every((x) => x.prezzo === null)).toBe(true);
  });

  it("mandante dal dominio dei destinatari, cliente dal nome breve (non il segnaposto \"Cliente\"), bozza senza prezzi inventati", async () => {
    const a = await pianifica(mail(`\n\n${firma}\n${originale}`), ctx, crmFinto(), { caselle: CASELLE, preferenze: PREF, lotto: null });
    expect(a.categoria).toBe("lavoro");
    expect(a.segnali).toContain("ordine");
    expect(a.segnali).not.toContain("conferma");
    expect(a.mandante?.id).toBe(MANDANTE);
    expect(a.grossista?.id).toBe(CLIENTE);
    const bozza = a.azioni.find((x) => x.tipo === "bozza_ordine");
    expect(bozza, JSON.stringify(a.azioni.map((x) => [x.tipo, x.titolo, x.daVerificare]))).toBeTruthy();
    const payload = (bozza!.crm!.bozza as { payload: { righe: { prodotto_nome: string; quantita_cartoni: number; prezzo_unitario: string }[] } }).payload;
    // Le tre toniche si riconoscono dalla parola che le distingue; prezzo non scritto = 0, da inserire.
    expect(payload.righe.map((r) => [r.prodotto_nome, r.quantita_cartoni])).toEqual([["MEDITERRANEA 200 ml", 5], ["BOTANICAL TONICA 200", 5], ["TIMO 200 ml", 2]]);
    expect(payload.righe.every((r) => r.prezzo_unitario === "0,00" || r.prezzo_unitario === "0")).toBe(true);
    // Arancia Rossa e Tè al Limone esistono in più linee (ARS, BIO, 1L): restano da scegliere, con le alternative.
    expect(bozza!.daVerificare).toMatch(/"Arancia Rossa" corrisponde a più referenze.*ARANCIA ROSSA ARS/);
    expect(bozza!.daVerificare).toMatch(/"Tè al Limone" corrisponde a più referenze.*TE LIMONE ARS/);
    expect(bozza!.daVerificare).toContain("prezzo non scritto, da inserire");
    expect(a.azioni.some((x) => x.tipo === "ordine")).toBe(false);
    // La domanda alla mandante diventa un promemoria "risposta attesa", non "rispondere a".
    const prom = a.azioni.find((x) => x.tipo === "promemoria");
    expect(prom?.titolo).toMatch(/^Risposta attesa da BIBITE ESEMPIO/);
  });

  it("stessa mail inoltrata due volte → stessa bozza (nessun doppione)", async () => {
    const a = await pianifica(mail(`\n\n${firma}\n${originale}`), ctx, crmFinto(), { caselle: CASELLE, preferenze: PREF, lotto: null });
    const b = await pianifica(mail(`\n\n${firma}\n${originale}`, "2026-12-05T12:13:41Z"), ctx, crmFinto(), { caselle: CASELLE, preferenze: PREF, lotto: null });
    expect(b.azioni.find((x) => x.tipo === "bozza_ordine")?.chiave).toBe(a.azioni.find((x) => x.tipo === "bozza_ordine")?.chiave);
  });
});

describe("prodotti abbinati a mano", () => {
  const P = (n: number) => ctx.prodotti[n - 1];
  const piano = (c: Contesto, prodotti?: Record<string, string>) =>
    pianifica(mail(`\n\n${firma}\n${originale}`), c, crmFinto(), { caselle: CASELLE, preferenze: PREF, lotto: null, correzioni: prodotti ? { prodotti } : {} });

  it("le righe non abbinate arrivano in coda con testo, quantità e prodotti suggeriti", async () => {
    const a = await piano(ctx);
    const bozza = a.azioni.find((x) => x.tipo === "bozza_ordine")!;
    expect(bozza.abbinare?.map((r) => [r.originale, r.quantita, r.candidati.map((c) => c.nome)])).toEqual([
      ["Arancia Rossa", "5 ct", ["ARANCIA ROSSA ARS", "ARANCIA ROSSA BIO", "ARANCIA ROSSA"]],
      ["Tè al Limone", "5 ct", ["TE LIMONE ARS", "TE LIMONE BIO"]],
    ]);
  });

  it("scelta a mano su questa mail → le righe entrano nella bozza con il prodotto scelto", async () => {
    const prima = await piano(ctx);
    const ab = prima.azioni.find((x) => x.tipo === "bozza_ordine")!.abbinare!;
    const a = await piano(ctx, { [ab[0].testo]: P(8).id, [ab[1].testo]: P(10).id });
    const bozza = a.azioni.find((x) => x.tipo === "bozza_ordine")!;
    expect(bozza.abbinare).toBeUndefined();
    const righe = (bozza.crm!.bozza as { payload: { righe: { prodotto_id: string; quantita_cartoni: number }[] } }).payload.righe;
    expect(righe.map((r) => [r.prodotto_id, r.quantita_cartoni])).toEqual([[P(1).id, 5], [P(3).id, 5], [P(2).id, 2], [P(8).id, 5], [P(10).id, 5]]);
  });

  it("abbinamento ricordato per la mandante → vale da solo sulle mail successive", async () => {
    const prima = await piano(ctx);
    const ab = prima.azioni.find((x) => x.tipo === "bozza_ordine")!.abbinare!;
    const conMemoria: Contesto = { ...ctx, abbinamenti: { [MANDANTE]: { [ab[0].testo]: P(7).id } } };
    const a = await piano(conMemoria);
    const bozza = a.azioni.find((x) => x.tipo === "bozza_ordine")!;
    expect(bozza.abbinare?.map((r) => r.originale)).toEqual(["Tè al Limone"]);
    expect((bozza.crm!.bozza as { payload: { righe: { prodotto_id: string }[] } }).payload.righe.some((r) => r.prodotto_id === P(7).id)).toBe(true);
  });

  it("memoria di un'altra mandante o prodotto fuori catalogo → ignorati", async () => {
    const prima = await piano(ctx);
    const ab = prima.azioni.find((x) => x.tipo === "bozza_ordine")!.abbinare!;
    const altra: Contesto = { ...ctx, abbinamenti: { "a0000000-0000-4000-8000-000000000001": { [ab[0].testo]: P(7).id } } };
    expect((await piano(altra)).azioni.find((x) => x.tipo === "bozza_ordine")!.abbinare).toHaveLength(2);
    const fuori = await piano(ctx, { [ab[0].testo]: "b0000000-0000-4000-8000-0000000000c1" });
    expect(fuori.azioni.find((x) => x.tipo === "bozza_ordine")!.abbinare).toHaveLength(2);
  });
});

describe("voci che non sono prodotti (bancale, contrassegno)", () => {
  const piano = (prodotti?: Record<string, string>, c: Contesto = ctx) =>
    pianifica(mail(`\n\n${firma}\n${originale}`), c, crmFinto(), { caselle: CASELLE, preferenze: PREF, lotto: null, correzioni: prodotti ? { prodotti } : {} });

  it("riga segnata «Non è un prodotto» → esce dalle righe da abbinare e dalla bozza", async () => {
    const prima = await piano();
    const ab = prima.azioni.find((x) => x.tipo === "bozza_ordine")!.abbinare!;
    const a = await piano({ [ab[0].testo]: NON_PRODOTTO });
    const bozza = a.azioni.find((x) => x.tipo === "bozza_ordine")!;
    expect(bozza.abbinare?.map((r) => r.originale)).toEqual(["Tè al Limone"]);
    const righe = (bozza.crm!.bozza as { payload: { righe: { prodotto_id: string }[] } }).payload.righe;
    expect(righe.every((r) => r.prodotto_id !== NON_PRODOTTO)).toBe(true);
  });

  it("ricordata per la mandante → vale anche per le mail successive", async () => {
    const prima = await piano();
    const ab = prima.azioni.find((x) => x.tipo === "bozza_ordine")!.abbinare!;
    const a = await piano(undefined, { ...ctx, abbinamenti: { [MANDANTE]: { [ab[1].testo]: NON_PRODOTTO } } });
    expect(a.azioni.find((x) => x.tipo === "bozza_ordine")!.abbinare?.map((r) => r.originale)).toEqual(["Arancia Rossa"]);
  });

  it("descrizioni tipiche riconosciute come probabili voci non prodotto", () => {
    expect(sembraNonProdotto("BANCALE EPAL")).toBe(true);
    expect(sembraNonProdotto("Spese pagamento contrassegno")).toBe(true);
    expect(sembraNonProdotto("Spese di trasporto")).toBe(true);
    expect(sembraNonProdotto("ARANCIA ROSSA 200 ml")).toBe(false);
  });
});
