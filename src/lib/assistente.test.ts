import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/agenteEmail", () => ({ chiamaAgente: vi.fn(), AGENTE_EMAIL_URL: "" }));

import { bozzaApprovabile, eApprovazioneInvio, idInvio, indirizziDaTesto, type MessaggioAssistente, type PropostaApp } from "./assistente";
import { istanteRoma, normalizzaProposte, testoProposta } from "../../supabase/functions/_shared/assistenteProposte";
import { catenaRiferimenti, componiMime, corpoInoltro, oggettoInoltro, oggettoRisposta } from "../../supabase/functions/_shared/assistenteMime";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";

const email = (id: string, stato: PropostaApp["stato"] = "proposta", extra: Partial<PropostaApp> = {}): PropostaApp =>
  ({ id, tipo: "email", stato, dati: { modo: "risposta", mail_id: "42", casella: "personale", a: [], cc: [], oggetto: "", corpo: "Gentile Elena, confermo.", allegati: [], sostituisce: null }, ...extra }) as PropostaApp;
const msg = (id: string, proposte: PropostaApp[]): MessaggioAssistente => ({ id, conversazione_id: "c", ruolo: "assistente", testo: "", fonti: [], proposte, created_at: "2026-12-20T10:00:00Z" });

describe("approvazione esplicita dell'invio", () => {
  it.each(["Va bene, inviala", "ok invia", "inviala pure", "Mandala", "procedi con l'invio", "sì, spediscila"])("«%s» è un'approvazione", (t) => {
    expect(eApprovazioneInvio(t)).toBe(true);
  });
  it.each(["Non inviarla", "la invio?", "prima correggi il tono e poi inviala", "inviala domani", "aspetta", "va bene", "ok", "modifica il testo"])("«%s» NON è un'approvazione", (t) => {
    expect(eApprovazioneInvio(t)).toBe(false);
  });
});

describe("bozza che la chat può inviare", () => {
  it("solo l'ultima bozza mostrata", () => {
    const lista = [msg("m1", [email(U1)]), msg("m2", [email(U2)])];
    expect(bozzaApprovabile(lista, U2).ok).toBe(true);
    const vecchia = bozzaApprovabile(lista, U1);
    expect(vecchia.ok).toBe(false);
  });
  it("mai una bozza già inviata, in corso o con esito incerto", () => {
    for (const stato of ["eseguita", "in_corso", "incerta", "annullata"] as const) {
      expect(bozzaApprovabile([msg("m1", [email(U1, stato)])], U1).ok).toBe(false);
    }
  });
  it("una bozza sostituita non conta come ultima", () => {
    const lista = [msg("m1", [email(U1)]), msg("m2", [email(U2, "sostituita")])];
    expect(bozzaApprovabile(lista, U1).ok).toBe(true);
  });
  it("senza bozze spiega il motivo", () => {
    const r = bozzaApprovabile([], U1);
    expect(r.ok).toBe(false);
    expect("motivo" in r && r.motivo).toMatch(/bozza/);
  });
});

describe("id dell'invio (niente doppioni)", () => {
  it("riusa lo stesso id dopo doppio tocco, rete persa o esito incerto", () => {
    for (const stato of ["in_corso", "incerta", "proposta"] as const) expect(idInvio(email(U1, stato, { azione_id: U2 }), () => "nuovo")).toBe(U2);
  });
  it("nuovo id solo dopo un errore certo", () => {
    expect(idInvio(email(U1, "errore", { azione_id: U2 }), () => "nuovo")).toBe("nuovo");
    expect(idInvio(email(U1), () => "nuovo")).toBe("nuovo");
  });
  it("indirizzi scritti a mano", () => {
    expect(indirizziDaTesto("A@x.it, b@y.it; a@x.it  c@z.it")).toEqual(["a@x.it", "b@y.it", "c@z.it"]);
  });
});

describe("proposte del modello (validazione)", () => {
  const opz = { oggi: "2026-12-20", ora: "10:00", conMail: true };
  let n = 0;
  const id = () => `00000000-0000-4000-8000-00000000000${n++}`;
  it("promemoria: data passata scartata, ora predefinita 09:00", () => {
    const r = normalizzaProposte([
      { tipo: "promemoria", titolo: "Chiamare Rossi", data: "2026-12-19" },
      { tipo: "promemoria", titolo: "Chiamare Bianchi", data: "2026-12-21" },
      { tipo: "promemoria", titolo: "Oggi", data: "2026-12-20", ora: "09:30" },
    ], opz, id);
    expect(r.proposte).toHaveLength(1);
    expect(r.proposte[0].dati).toMatchObject({ titolo: "Chiamare Bianchi", ora: "09:00", priorita: "media" });
    expect(r.scartate).toHaveLength(2);
  });
  it("email: indirizzi non validi o risposta senza mail scartate; cc senza doppioni", () => {
    const r = normalizzaProposte([
      { tipo: "email", modo: "nuova", a: ["non-valido"], oggetto: "x", corpo: "ciao" },
      { tipo: "email", modo: "risposta", corpo: "ciao" },
      { tipo: "email", modo: "nuova", a: ["A@b.it"], cc: ["a@b.it", "c@d.it"], oggetto: "Offerta", corpo: "Testo" },
    ], opz, id);
    expect(r.proposte).toHaveLength(1);
    expect(r.proposte[0].dati).toMatchObject({ a: ["a@b.it"], cc: ["c@d.it"], casella: "personale" });
  });
  it("senza servizio mail niente risposte/inoltri né abbinamenti", () => {
    const r = normalizzaProposte([{ tipo: "email", modo: "risposta", mail_id: "4", corpo: "ok" }, { tipo: "abbina_conferma", mail_id: "4", ordine_id: U1 }], { ...opz, conMail: false }, id);
    expect(r.proposte).toHaveLength(0);
  });
  it("lo stato delle proposte resta leggibile dal modello", () => {
    const r = normalizzaProposte([{ tipo: "memoria", testo: "Firma le mail con Tommaso" }], opz, id);
    expect(testoProposta([{ ...r.proposte[0], stato: "eseguita" }])).toMatch(/ESEGUITA/);
  });
});

describe("ora italiana", () => {
  it("inverno UTC+1 ed estate UTC+2", () => {
    expect(istanteRoma("2026-12-21", "16:00")).toBe("2026-12-21T15:00:00.000Z");
    expect(istanteRoma("2026-07-06", "16:00")).toBe("2026-07-06T14:00:00.000Z");
  });
});

describe("messaggio email", () => {
  it("risposta nella stessa conversazione", () => {
    expect(oggettoRisposta("Re: Ordine 12")).toBe("Re: Ordine 12");
    expect(oggettoRisposta("Ordine 12")).toBe("Re: Ordine 12");
    expect(oggettoInoltro("Fwd: Listino")).toBe("Fwd: Listino");
    expect(catenaRiferimenti(["<a@x>"], "b@x")).toEqual(["<a@x>", "<b@x>"]);
    const mime = componiMime({ da: "io@x.it", a: ["elena@y.it"], cc: [], oggetto: "Re: Consegna", corpo: "Ciao", messageId: "id1@x.it", inReplyTo: "<b@x>", references: ["<a@x>", "<b@x>"] });
    expect(mime).toContain("In-Reply-To: <b@x>");
    expect(mime).toContain("References: <a@x> <b@x>");
  });
  it("nessuna iniezione di intestazioni dall'oggetto", () => {
    const mime = componiMime({ da: "io@x.it", a: ["e@y.it"], cc: [], oggetto: "Ciao\r\nBcc: spia@z.it", corpo: "x", messageId: "id2@x.it" });
    expect(mime).not.toMatch(/^Bcc:/m);
  });
  it("oggetto non ASCII codificato e allegati multipart", () => {
    const mime = componiMime({ da: "io@x.it", a: ["e@y.it"], cc: ["c@y.it"], oggetto: "Prezzi più alti", corpo: "x", messageId: "id3@x.it", allegati: [{ nome: "conferma.pdf", mime: "application/pdf", base64: "AAAA" }] });
    expect(mime).toMatch(/Subject: =\?UTF-8\?B\?/);
    expect(mime).toContain("Cc: c@y.it");
    expect(mime).toContain('filename="conferma.pdf"');
  });
  it("inoltro con il messaggio originale citato", () => {
    expect(corpoInoltro("Vedi sotto", { da: "a@b.it", data: "1/12", oggetto: "X", a: ["me@x.it"], testo: "originale" })).toMatch(/Messaggio inoltrato[\s\S]*originale/);
  });
});
