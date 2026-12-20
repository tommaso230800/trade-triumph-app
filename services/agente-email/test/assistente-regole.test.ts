import { describe, expect, it } from "vitest";
import { datiRicerca, estratto, etichetteMail, oraRoma, paroleDa, richiedeRisposta, testoRiepilogo } from "../src/assistente-regole.ts";

const base = { categoria: "lavoro", segnali: [] as never[], oggetto: "", testo: "", allegati: [] as string[], scadenza: false };

describe("etichette dell'assistente", () => {
  it("usa i segnali del bot e aggiunge fattura, variazione prezzo, consegna, appuntamento", () => {
    expect(etichetteMail({ ...base, segnali: ["conferma", "sollecito"] as never })).toEqual(["conferma", "sollecito"]);
    expect(etichetteMail({ ...base, oggetto: "Fattura n. 123 del 10/12", allegati: ["FT_123.pdf"] })).toContain("fattura");
    expect(etichetteMail({ ...base, testo: "Vi comunichiamo l'aumento dei prezzi in vigore dal 1 gennaio" })).toContain("variazione_prezzo");
    expect(etichetteMail({ ...base, testo: "La merce è stata spedita, in allegato il DDT" })).toContain("consegna");
    expect(etichetteMail({ ...base, testo: "Possiamo fissare un incontro giovedì?" })).toContain("appuntamento");
    expect(etichetteMail({ ...base, testo: "Buongiorno, vi aggiorniamo sugli orari." })).toEqual(["informativa"]);
    // Un proforma non è anche "fattura".
    expect(etichetteMail({ ...base, segnali: ["proforma"] as never, oggetto: "Fattura proforma 77" })).toEqual(["proforma"]);
  });
});

describe("da rispondere", () => {
  const caselle = ["tommasosalti@gmail.com"];
  it("richieste e solleciti sì; avvisi automatici, noreply e posta propria no", () => {
    expect(richiedeRisposta({ segnali: ["richiesta"] as never, testo: "", mittente: "elena@ditta.it", caselle, automatica: false })).toBe(true);
    expect(richiedeRisposta({ segnali: [], testo: "Mi fai sapere se passi lunedì?\n", mittente: "elena@ditta.it", caselle, automatica: false })).toBe(true);
    expect(richiedeRisposta({ segnali: ["richiesta"] as never, testo: "", mittente: "noreply@corriere.it", caselle, automatica: false })).toBe(false);
    expect(richiedeRisposta({ segnali: ["richiesta"] as never, testo: "", mittente: "elena@ditta.it", caselle, automatica: true })).toBe(false);
    expect(richiedeRisposta({ segnali: ["richiesta"] as never, testo: "", mittente: "TommasoSalti@gmail.com", caselle, automatica: false })).toBe(false);
    expect(richiedeRisposta({ segnali: [], testo: "In allegato il listino.", mittente: "elena@ditta.it", caselle, automatica: false })).toBe(false);
  });
});

describe("ricerca", () => {
  it("parole senza accenti, estratto attorno alla parola", () => {
    expect(paroleDa("Assegno Labrodolci  lunedì")).toEqual(["assegno", "labrodolci", "lunedi"]);
    expect(paroleDa("a")).toEqual([]);
    const t = "Buongiorno Tommaso, ti confermo che l'assegno di Labrodolci è pronto per il ritiro. Saluti, Elena";
    expect(estratto(t, ["labrodolci"], 60)).toMatch(/Labrodolci/);
    expect(estratto(t, ["inesistente"])).toBeNull();
  });
  it("posta personale e pubblicità: niente testo salvato", () => {
    const msg = { oggetto: "Ciao", da: { nome: null, email: "a@b.it" }, a: [], cc: [], testo: "privato", intestazioni: {}, allegati: [] };
    expect(datiRicerca(msg, { categoria: "personale", segnali: [], scadenza: null, mittente: "a@b.it", mittenteEffettivo: null }, []).testo).toBeNull();
    const lav = datiRicerca({ ...msg, oggetto: "Ordine Bar Roma", testo: "Città: Siena" }, { categoria: "lavoro", segnali: ["ordine"] as never, scadenza: null, mittente: "a@b.it", mittenteEffettivo: null }, []);
    expect(lav.testo).toContain("citta: siena");
    expect(lav.etichette).toEqual(["ordine"]);
  });
});

describe("riepilogo e ora italiana", () => {
  it("nessuna notifica senza nulla da fare; numeri reali al plurale corretto", () => {
    expect(testoRiepilogo({ importanti: 0, daRispondere: 0, confermeAbbinate: 0, confermeDaAbbinare: 0, ordiniConDifferenze: 0, daVerificare: 0 })).toBeNull();
    const t = testoRiepilogo({ importanti: 1, daRispondere: 3, confermeAbbinate: 0, confermeDaAbbinare: 2, ordiniConDifferenze: 1, daVerificare: 0 })!;
    expect(t.testo).toMatch(/^3 email a cui rispondere, 1 email importante, 2 conferme da abbinare, 1 ordine con differenze\./);
  });
  it("Europe/Rome con ora legale e solare", () => {
    expect(oraRoma(new Date("2026-07-01T22:30:00Z"))).toEqual({ data: "2026-07-02", ora: "00:30" });
    expect(oraRoma(new Date("2026-12-20T07:05:00Z"))).toEqual({ data: "2026-12-20", ora: "08:05" });
  });
});
