import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { etichettaScadenza, istanteRoma, leggiScadenza, momentoRichiamo } from "../src/analisi/date.ts";
import { dividiTesto } from "../src/analisi/testo.ts";
import { trovaProdotto } from "../src/analisi/catalogo.ts";
import { contesto } from "./fixture.ts";

// Giovedì 3 dicembre 2026, 15:22 a Roma.
const GIO = new Date("2026-12-03T14:22:00Z");

describe("scadenze relative alla ricezione (Europe/Rome)", () => {
  it("domani / venerdì / settimana prossima", () => {
    expect(leggiScadenza("rispondimi domani", GIO)).toMatchObject({ tipo: "giorno", dal: "2026-12-04" });
    expect(leggiScadenza("fammi sapere entro venerdì", GIO)).toMatchObject({ tipo: "giorno", dal: "2026-12-04" });
    expect(leggiScadenza("la settimana prossima senti il cliente", GIO)).toMatchObject({ tipo: "settimana", dal: "2026-12-07", al: "2026-12-13" });
  });
  it("giovedì nominato di giovedì = il prossimo, non oggi", () => {
    expect(leggiScadenza("ci sentiamo giovedì", GIO)).toMatchObject({ tipo: "giorno", dal: "2026-12-10" });
  });
  it("date di consegna e di decorrenza non sono scadenze", () => {
    expect(leggiScadenza("Consegna prevista il 10/12/2026", GIO)).toEqual({ tipo: "nessuna" });
    expect(leggiScadenza("Listino in vigore dal 1 gennaio 2027", GIO)).toEqual({ tipo: "nessuna" });
  });
  it("nessuna indicazione → attività senza scadenza", () => {
    const s = leggiScadenza("senti Michelozzi per la campionatura", GIO);
    expect(s).toEqual({ tipo: "nessuna" });
    expect(momentoRichiamo(s, GIO, { ora: "09:00", anticipoGiorni: 0 }).senzaScadenza).toBe(true);
    expect(etichettaScadenza(s)).toBe("Senza scadenza");
  });
  it("orario di richiamo personale distinto dalla scadenza, con ora legale", () => {
    const s = leggiScadenza("la settimana prossima", GIO);
    expect(momentoRichiamo(s, GIO, { ora: "08:30", anticipoGiorni: 0 }).istante.toISOString()).toBe("2026-12-07T07:30:00.000Z");
    expect(etichettaScadenza(s)).toBe("Da fare nella settimana del 7 dicembre");
    expect(istanteRoma("2027-07-05", "09:00").toISOString()).toBe("2027-07-05T07:00:00.000Z");
  });
});

describe("testo nuovo e testo citato", () => {
  it("la frase citata non è testo nuovo", () => {
    const d = dividiTesto("Perfetto, grazie.\n\nIl giorno gio 3 dic 2026 alle ore 10:05 Giulia <g@x.it> ha scritto:\n> fammi sapere entro venerdì");
    expect(d.nuovo).toBe("Perfetto, grazie.");
    expect(d.citato).toMatch(/entro venerdì/);
  });
  it("inoltro: mittente e testo originali", () => {
    const d = dividiTesto("Ti giro.\n\n---------- Forwarded message ---------\nDa: Conferme Polara <conferme@polara.example>\nDate: gio 3 dic 2026\nSubject: Conferma\nTo: a@b.it\n\nIn allegato la conferma.", "I: Conferma");
    expect(d.inoltro?.email).toBe("conferme@polara.example");
    expect(d.inoltro?.testo).toMatch(/In allegato la conferma/);
  });
});

describe("richieste", () => {
  it("disponibilità citata in una conferma non è una richiesta; chiederla sì", async () => {
    const { classifica } = await import("../src/analisi/classifica.ts");
    const base = { oggetto: "Conferma", allegati: [], intestazioni: {}, mittenteNoto: true, entitaNote: true };
    expect(classifica({ ...base, testo: "Confermati 10 cartoni per disponibilità di magazzino." }).segnali).not.toContain("prezzo_disponibilita");
    expect(classifica({ ...base, testo: "Avete disponibilità di chinotto per lunedì?" }).segnali).toContain("prezzo_disponibilita");
  });
});

describe("catalogo", () => {
  const cat = contesto.prodotti;
  const riga = (descrizione: string) => ({ codice: null, descrizione, quantita: 1, unita: "cartoni" as const, prezzo: null, unitaPrezzo: null, sconti: [], importo: null, omaggio: false, pezziPerCartone: null });
  it("stessa linea senza formato → ambiguo; con formato → unico", () => {
    expect(trovaProdotto(riga("Aranciata Rossa Polara"), cat).prodotto).toBeNull();
    expect(trovaProdotto(riga("Aranciata Rossa 27,5 cl"), cat).prodotto?.codice).toBe("POL-ARA275");
    expect(trovaProdotto(riga("Aranciata rossa PET 1 l"), cat).prodotto?.codice).toBe("POL-ARA1L");
  });
});

describe("motore di confronto", () => {
  it("è la stessa copia usata dall'app (src/lib/orderMatchEngine.ts)", () => {
    const app = readFileSync(new URL("../../../src/lib/orderMatchEngine.ts", import.meta.url), "utf8");
    const qui = readFileSync(new URL("../src/vendor/orderMatchEngine.ts", import.meta.url), "utf8");
    expect(qui.split("\n").slice(3).join("\n")).toBe(app);
  });
});
