import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  allegatoLeggibile, codiciOrdine, estraiContenuto, htmlToText, leggiMessaggio, parseIndirizzo, queryPosta, senzaCitazioni,
  type GmailMessage,
} from "../../supabase/functions/posta-lavoro/gmail";
import { dataValida, normalizzaClassificazione, testoAvviso } from "../../supabase/functions/posta-lavoro/classifica";

const b64url = (s: string) => Buffer.from(s, "utf-8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

describe("Posta di lavoro: lettura dei messaggi Gmail", () => {
  it("legge mittente, oggetto, testo e allegati di un messaggio multipart", () => {
    const msg: GmailMessage = {
      id: "m1",
      threadId: "t1",
      internalDate: String(Date.UTC(2026, 11, 3, 9, 30)),
      snippet: "Buongiorno, in allegato la conferma",
      payload: {
        mimeType: "multipart/mixed",
        headers: [
          { name: "From", value: '"Ufficio Ordini Demo" <Ordini@Demo-Azienda.invalid>' },
          { name: "To", value: "agente@demo.invalid" },
          { name: "Subject", value: "Conferma ordine ORD-2026-0540" },
          { name: "Message-ID", value: "<abc@demo>" },
        ],
        parts: [
          { mimeType: "multipart/alternative", parts: [
            { mimeType: "text/plain", body: { data: b64url("Buongiorno,\nin allegato la conferma.\n\nIl giorno 2 dic 2026 Agente ha scritto:\n> testo vecchio") } },
            { mimeType: "text/html", body: { data: b64url("<p>Buongiorno</p>") } },
          ] },
          { mimeType: "application/pdf", filename: "conferma.pdf", body: { size: 1234, attachmentId: "att1" } },
        ],
      },
    };
    const m = leggiMessaggio(msg);
    expect(m.mittenteEmail).toBe("ordini@demo-azienda.invalid");
    expect(m.mittenteNome).toBe("Ufficio Ordini Demo");
    expect(m.oggetto).toBe("Conferma ordine ORD-2026-0540");
    expect(m.testo).toBe("Buongiorno,\nin allegato la conferma.");
    expect(m.ricevutaAt).toBe("2026-12-03T09:30:00.000Z");
    expect(m.allegati).toEqual([{ nome: "conferma.pdf", mime: "application/pdf", dimensione: 1234, attachmentId: "att1", dataInline: null }]);
  });

  it("usa l'HTML quando manca il testo semplice", () => {
    const { testo } = estraiContenuto({ mimeType: "text/html", body: { data: b64url("<style>x{}</style><p>Prezzo 12,50&nbsp;&euro;</p><br>Grazie") } });
    expect(testo).toBe("Prezzo 12,50 €\n\nGrazie");
  });

  it("riconosce indirizzi con e senza nome", () => {
    expect(parseIndirizzo("Mario Rossi <mario@x.it>")).toEqual({ nome: "Mario Rossi", email: "mario@x.it" });
    expect(parseIndirizzo("mario@x.it")).toEqual({ nome: null, email: "mario@x.it" });
    expect(parseIndirizzo(null)).toEqual({ nome: null, email: null });
  });

  it("toglie le citazioni delle risposte", () => {
    expect(senzaCitazioni("Ok confermato\n> vecchio\n-----Messaggio originale-----\nresto")).toBe("Ok confermato");
  });

  it("decodifica le entità numeriche dell'HTML", () => {
    expect(htmlToText("Caff&#232; &amp; t&#xE8;")).toBe("Caffè & tè");
  });

  it("legge solo documenti, fogli e immagini", () => {
    expect(allegatoLeggibile({ nome: "listino.PDF", mime: "application/octet-stream" })).toBe(true);
    expect(allegatoLeggibile({ nome: "stat.xlsx", mime: "" })).toBe(true);
    expect(allegatoLeggibile({ nome: "firma.gif", mime: "image/gif" })).toBe(false);
    expect(allegatoLeggibile({ nome: "invito.ics", mime: "text/calendar" })).toBe(false);
  });

  it("trova i codici ordine dell'app senza doppioni", () => {
    expect(codiciOrdine("Rif. ord-2026-0540", "ORD-2026-0540 e ORD-2025-12345", null)).toEqual(["ORD-2026-0540", "ORD-2025-12345"]);
    expect(codiciOrdine("ordine 540")).toEqual([]);
  });

  it("cerca la posta in arrivo escludendo promozioni e social", () => {
    expect(queryPosta(new Date(Date.UTC(2026, 11, 1)))).toBe("in:inbox after:1796083200 -category:promotions -category:social");
  });
});

describe("Posta di lavoro: risposta dell'AI", () => {
  it("tiene solo dati validi e mai allegati inesistenti", () => {
    const c = normalizzaClassificazione({
      categoria: "canvass",
      riepilogo: "  Promo   gennaio  ",
      azienda: "Demo Succhi",
      urgente: false,
      promemoria: { titolo: "Presentare la promo", data: "2026-02-30", ora: "25:00", priorita: "altissima" },
      periodo: { dal: "2027-01-01", al: "2027-01-31" },
      allegato_principale: "inventato.pdf",
    }, ["promo.pdf"]);
    expect(c.categoria).toBe("canvass");
    expect(c.riepilogo).toBe("Promo gennaio");
    expect(c.promemoria).toEqual({ titolo: "Presentare la promo", descrizione: null, data: null, ora: null, priorita: "media" });
    expect(c.periodo).toEqual({ dal: "2027-01-01", al: "2027-01-31" });
    expect(c.allegato_principale).toBeNull();
  });

  it("categoria sconosciuta → altro di lavoro; la posta non di lavoro non è mai urgente", () => {
    expect(normalizzaClassificazione({ categoria: "spam" }, []).categoria).toBe("altro_lavoro");
    const n = normalizzaClassificazione({ categoria: "non_lavoro", urgente: true, motivo_urgenza: "x" }, []);
    expect(n.urgente).toBe(false);
    expect(n.motivo_urgenza).toBeNull();
    expect(normalizzaClassificazione(null, []).categoria).toBe("altro_lavoro");
  });

  it("valida le date di calendario", () => {
    expect(dataValida("2026-12-31")).toBe("2026-12-31");
    expect(dataValida("2026-13-01")).toBeNull();
    expect(dataValida("31/12/2026")).toBeNull();
  });

  it("compone l'avviso per le email urgenti", () => {
    expect(testoAvviso({ oggetto: "Ordine", mittente: "Demo Srl", motivo: "Prodotto esaurito", riepilogo: null }))
      .toEqual({ titolo: "Email urgente da Demo Srl", testo: "Prodotto esaurito" });
  });
});

describe("Posta di lavoro: motore di confronto conferme", () => {
  it("la copia per il server è identica a src/lib/orderMatchEngine.ts", () => {
    const app = readFileSync(resolve(__dirname, "orderMatchEngine.ts"), "utf-8");
    const server = readFileSync(resolve(__dirname, "../../supabase/functions/_shared/orderMatchEngineApp.ts"), "utf-8");
    expect(server.split("\n").slice(4).join("\n")).toBe(app);
  });
});
