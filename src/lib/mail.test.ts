import { describe, expect, it } from "vitest";
import { chiNelCrm, fraseRiepilogo, nomeMittente, riepilogoOggi, type MailRiepilogo } from "./mail";

const ORA = new Date("2026-12-21T10:00:00Z");
const m = (x: Partial<MailRiepilogo>): MailRiepilogo => ({
  id: "1", casella: "c", ricevuta: "2026-12-21T08:00:00Z", mittente: "a@b.it", inoltrata_da: null, oggetto: "o",
  mandante: null, cliente: null, categoria: "conferma", categorie: ["conferma"], stato: "collegata", azione: null,
  dubbi: [], collegamenti: [], allegati: 0, prova: false, ...x,
});

describe("vista Oggi della pagina Mail", () => {
  it("nome del mittente leggibile", () => {
    expect(nomeMittente('"Ordini Zuegg" <ordini@zuegg.example>')).toBe("Ordini Zuegg");
    expect(nomeMittente("<x@y.it>")).toBe("x@y.it");
    expect(nomeMittente("x@y.it")).toBe("x@y.it");
    expect(nomeMittente(null)).toBe("Mittente N/D");
  });

  it("chi ha scritto: mandante, cliente o non nel CRM", () => {
    expect(chiNelCrm({ mandante: { id: "a", nome: "Zuegg" }, cliente: null }).map((x) => x.etichetta)).toEqual(["Mandante · Zuegg"]);
    expect(chiNelCrm({ mandante: null, cliente: null })).toEqual([{ etichetta: "Non nel CRM", nelCrm: false }]);
  });

  it("conteggi solo dalle mail reali delle ultime 24 ore, ignorate escluse", () => {
    const r = riepilogoOggi([
      m({ id: "1", mandante: { id: "a", nome: "Zuegg" } }),
      m({ id: "2", categoria: "ordine", stato: "da_abbinare" }),
      m({ id: "3", ricevuta: "2026-12-19T08:00:00Z", stato: "da_verificare" }),
      m({ id: "4", stato: "ignorata" }),
    ], ORA);
    expect(r.recenti.map((x) => x.id)).toEqual(["1", "2"]);
    expect(r.daSistemare.map((x) => x.id)).toEqual(["2", "3"]);
    expect(r.fuoriCrm).toBe(1);
    expect(fraseRiepilogo(r)).toBe("Nelle ultime 24 ore: 2 mail di lavoro (1 conferma d'ordine e 1 ordine). 1 mittente non è nel CRM.");
  });

  it("nessuna mail nuova", () => {
    expect(fraseRiepilogo(riepilogoOggi([], ORA))).toBe("Nessuna mail di lavoro nuova nelle ultime 24 ore e niente da sistemare.");
  });
});
