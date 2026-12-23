import { describe, expect, it } from "vitest";
import { datiRicerca, estratto, etichetteMail, oraRoma, paroleDa, richiedeRisposta, testoLavoro, testoRiepilogo } from "../src/assistente-regole.ts";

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

describe("automazioni dell'assistente", () => {
  const zero = { daRispondere: 0, importanti: 0, confermeDaAbbinare: 0, ordiniConDifferenze: 0, confermeAbbinate: 0, daVerificare: 0 };
  it("senza nulla da segnalare non crea notifiche", () => {
    for (const t of ["riepilogo", "mail_senza_risposta", "conferme", "clienti_fermi"] as const) expect(testoLavoro(t, zero, {}).titolo).toBeNull();
  });
  it("usa solo conteggi reali e rispetta le voci escluse", () => {
    const q = { appuntamenti_oggi: 1, fatture_scadute: 2, fatture_scadute_importo: 1234.5, clienti_fermi: null };
    const r = testoLavoro("riepilogo", { ...zero, daRispondere: 3 }, q);
    expect(r.testo).toBe("1 appuntamento oggi, 3 email a cui rispondere, 2 fatture scadute (1.234,50 €)");
    expect(testoLavoro("riepilogo", { ...zero, daRispondere: 3 }, q, ["mail", "scadenze"]).testo).toBe("1 appuntamento oggi");
  });
  it("arrotonda i centesimi senza sbagliare l'euro", () => {
    expect(testoLavoro("riepilogo", zero, { fatture_scadute: 1, fatture_scadute_importo: 9.999 }).testo).toContain("(10,00 €)");
  });
});
