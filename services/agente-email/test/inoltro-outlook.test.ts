// Caso reale (dati di prova): ordine scritto dall'agente alla mandante nel testo
// della mail, inoltrato a sé stesso da Outlook (riga "____" sopra l'intestazione),
// mandante senza email in anagrafica, cliente con ragione sociale lunga.
import { describe, expect, it } from "vitest";
import { pianifica } from "../src/analisi/piano.ts";
import { dividiTesto } from "../src/analisi/testo.ts";
import { righeDaElenco } from "../src/analisi/documento.ts";
import type { Contesto, Messaggio } from "../src/tipi.ts";
import { CASELLE, PREF, contesto as base, crmFinto } from "./fixture.ts";

const MANDANTE = "a0000000-0000-4000-8000-0000000000f1";
const CLIENTE = "d0000000-0000-4000-8000-0000000000f1";
const prodotto = (n: number, nome: string) => ({ id: `b0000000-0000-4000-8000-0000000000f${n}`, azienda_id: MANDANTE, nome, codice: null, formato: null, pezzi_per_cartone: 24, prezzo_listino: 0.59, prezzo_vendita: null });

const ctx: Contesto = {
  ...base,
  aziende: [...base.aziende.filter((a) => a.nome !== "Polara"), { id: MANDANTE, nome: "BIBITE ESEMPIO S.R.L.", email: null, partita_iva: null, alias: [], contatti: [] }],
  clienti: [...base.clienti, { id: CLIENTE, nome: "I TRE ARTIGIANI S.N.C. DI ROSSI MARIO E BIANCHI LUCA", ragione_sociale: "I TRE ARTIGIANI S.N.C. DI ROSSI MARIO E BIANCHI LUCA", partita_iva: null, email: null, pec: null, email_aggiuntive: [], citta: "Prato", alias: [] }],
  prodotti: [prodotto(1, "Tonica Mediterranea"), prodotto(2, "Tonica al Timo"), prodotto(3, "Arancia Rossa")],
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
  *   2 confezioni di Tonica al Timo
  *   5 confezioni di Arancia Rossa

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
      ["Tonica al Timo", 2, "cartoni"],
      ["Arancia Rossa", 5, "cartoni"],
    ]);
    expect(r.every((x) => x.prezzo === null)).toBe(true);
  });

  it("mandante dal dominio dei destinatari, cliente dal nome breve, bozza con prezzi di listino da confermare", async () => {
    const a = await pianifica(mail(`\n\n${firma}\n${originale}`), ctx, crmFinto(), { caselle: CASELLE, preferenze: PREF, lotto: null });
    expect(a.categoria).toBe("lavoro");
    expect(a.segnali).toContain("ordine");
    expect(a.segnali).not.toContain("conferma");
    expect(a.mandante?.id).toBe(MANDANTE);
    expect(a.grossista?.id).toBe(CLIENTE);
    const bozza = a.azioni.find((x) => x.tipo === "bozza_ordine");
    expect(bozza, JSON.stringify(a.azioni.map((x) => [x.tipo, x.titolo, x.daVerificare]))).toBeTruthy();
    expect(bozza!.daVerificare).toContain("proposto il listino AMG");
    const payload = (bozza!.crm!.bozza as { payload: { righe: { prodotto_id: string; quantita_cartoni: number; prezzo_unitario: string; prezzo_source: string }[] } }).payload;
    expect(payload.righe.map((r) => r.quantita_cartoni)).toEqual([5, 2, 5]);
    expect(payload.righe.every((r) => r.prezzo_source === "list")).toBe(true);
    // Nessun ordine "vero" senza prezzi scritti.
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
