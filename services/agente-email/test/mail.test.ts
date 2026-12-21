// Pagina Mail: categoria, stato dell'abbinamento e azione richiesta per ogni mail.
import { describe, expect, it } from "vitest";
import { riepilogo, type RigaAzione, type RigaMail } from "../src/mail.ts";
import { MICHELOZZI, POLARA } from "./fixture.ts";

const nomi = { aziende: new Map([[POLARA, "Polara"]]), clienti: new Map([[MICHELOZZI, "Michelozzi"]]) };
const ORD = "e0000000-0000-4000-8000-000000000001";

const mail = (x: Partial<RigaMail> = {}): RigaMail => ({
  id: "1", casella: "tommasosalti@gmail.com", ricevuta: new Date("2026-11-20T09:00:00Z"), mittente: "conferme@polara.example",
  oggetto: "Conferma d'ordine 4512", stato: "fatto", categoria: "lavoro", errore: null, contenuto: true, lotto: null,
  analisi: { mandante: { id: POLARA, nome: "Polara" }, grossista: { id: MICHELOZZI, nome: "Michelozzi" }, documenti: [{ indice: 0, nome: "conferma.pdf", tipo: "conferma", leggibile: true, righe: 3 }] } as never,
  correzioni: {}, ...x,
});
const az = (chiave: string, x: Partial<RigaAzione> = {}): RigaAzione => ({
  chiave, messaggio_id: "1", tipo: "conferma", titolo: "", dove: null, stato: "applicata", da_verificare: null, correggibile: [], candidati: null,
  abbinare: null, risultato: null, allegato_sha: "s1", visto_at: null, errore: null, azienda_id: POLARA, cliente_id: MICHELOZZI, crm_tipo: "conferma",
  doc_tipo: "conferma_ordine", ordine_codice: null, sc_tipo: null, sc_frase: null, sc_dal: null, sc_al: null, ...x,
});

describe("riepilogo mail", () => {
  it("conferma archiviata senza ordine → Conferme d'ordine + Da abbinare, pulsante Abbina a un ordine", () => {
    const r = riepilogo(mail(), [az("conferma-archivio:x:s1", { tipo: "conferma", crm_tipo: "documento", da_verificare: "2 ordini compatibili e nessun riferimento univoco", risultato: { documento_id: "d1" } })], nomi);
    expect(r.categoria).toBe("conferma");
    expect(r.stato).toBe("da_abbinare");
    expect(r.azione).toMatchObject({ codice: "abbina_ordine", etichetta: "Abbina a un ordine" });
    expect(r.mandante?.nome).toBe("Polara");
    expect(r.cliente?.nome).toBe("Michelozzi");
  });

  it("dopo l'abbinamento (anche a mano) la stessa mail risulta Collegata, con link all'ordine", () => {
    const r = riepilogo(mail(), [
      az("conferma-archivio:x:s1", { da_verificare: "Da abbinare", risultato: { documento_id: "d1", abbinata_con: "conferma-manuale:o:s1" } }),
      az(`conferma-manuale:${ORD}:s1`, { risultato: { ordine_id: ORD, codice: "ORD-2026-0002", documento_id: "d1" } }),
    ], nomi);
    expect(r.stato).toBe("collegata");
    expect(r.azione).toBeNull();
    expect(r.collegamenti.map((c) => c.link)).toContain(`/ordini?ordine=${ORD}`);
  });

  it("collegata ma con differenze da controllare → Da verificare; vista → Collegata", () => {
    const a = az(`conferma:${ORD}:s1`, { da_verificare: "Quantità diversa su Chinotto", risultato: { ordine_id: ORD } });
    expect(riepilogo(mail(), [a], nomi).stato).toBe("da_verificare");
    expect(riepilogo(mail(), [a], nomi).azione?.codice).toBe("controlla");
    expect(riepilogo(mail(), [{ ...a, visto_at: new Date() }], nomi).stato).toBe("collegata");
  });

  it("conferma + richiesta con scadenza → due categorie, promemoria fra i collegamenti con la settimana indicativa", () => {
    const r = riepilogo(mail(), [
      az(`conferma:${ORD}:s1`, { risultato: { ordine_id: ORD } }),
      az("promemoria:1", { tipo: "promemoria", crm_tipo: "promemoria", doc_tipo: null, allegato_sha: null, sc_tipo: "settimana", sc_frase: "la prossima settimana", sc_dal: "2026-11-23", sc_al: "2026-11-27", risultato: { promemoria_id: "p1" } }),
    ], nomi);
    expect(r.categorie).toEqual(["conferma", "promemoria"]);
    const p = r.collegamenti.find((c) => c.tipo === "promemoria");
    expect(p?.nota).toContain("23/11/2026");
  });

  it("bozza della prima lettura superata dal collegamento della conferma: niente Completa bozza né link alla bozza", () => {
    const bozza = az("bozza:ordine:-:-:2026-12-05:x", { tipo: "bozza_ordine", crm_tipo: "bozza_ordine", doc_tipo: null, da_verificare: "Mandante non identificata", risultato: { bozza_id: "b1" } });
    const perBozza = az("conferma-bozza:b1:s1", { tipo: "documento", crm_tipo: "documento", da_verificare: "Conferma della bozza: completa la bozza", risultato: { documento_id: "d1" } });
    // Prima del collegamento la bozza è ancora da completare.
    expect(riepilogo(mail(), [bozza], nomi).azione).toMatchObject({ codice: "completa_bozza", link: "/ordini?bozza=b1" });
    const r = riepilogo(mail(), [bozza, perBozza, az(`conferma:${ORD}:s1`, { da_verificare: "Quantità diversa su Chinotto", risultato: { ordine_id: ORD } })], nomi);
    expect(r.azione).toMatchObject({ codice: "controlla", motivo: "Quantità diversa su Chinotto" });
    expect(r.dubbi).not.toContain("Mandante non identificata");
    expect(r.collegamenti.some((c) => c.tipo === "bozza")).toBe(false);
    // Bozza chiusa (ordine nato dalla conferma): non si propone più.
    expect(riepilogo(mail(), [{ ...bozza, risultato: { bozza_id: "b1", bozza_chiusa: "chiusa" } }], nomi).azione?.codice).not.toBe("completa_bozza");
  });

  it("errore di elaborazione → Riprova con il motivo", () => {
    const r = riepilogo(mail({ stato: "errore", errore: "PDF protetto da password" }), [], nomi);
    expect(r.stato).toBe("errore");
    expect(r.azione).toMatchObject({ codice: "riprova", motivo: "PDF protetto da password" });
  });

  it("cliente non riconosciuto su un ordine → Seleziona cliente; conflitto testo/allegato → Scegli il cliente", () => {
    const senza = mail({ analisi: { mandante: { id: POLARA, nome: "Polara" }, grossista: null, documenti: [{ indice: 0, nome: "ordine.pdf", tipo: "ordine", leggibile: true, righe: 2 }] } as never });
    const r = riepilogo(senza, [az("bozza:1", { tipo: "bozza_ordine", crm_tipo: "bozza_ordine", cliente_id: null, stato: "in_coda", da_verificare: "Cliente non riconosciuto" })], nomi);
    expect(r.stato).toBe("da_verificare");
    expect(r.azione?.codice).toBe("seleziona_cliente");

    const conflitto = mail({ analisi: { mandante: { id: POLARA, nome: "Polara" }, grossista: null, documenti: [], conflittoCliente: { testo: { id: "a", nome: "Bar Centrale" }, documento: { id: "b", nome: "Michelozzi" } } } as never });
    const c = riepilogo(conflitto, [], nomi);
    expect(c.azione?.codice).toBe("seleziona_cliente");
    expect(c.azione?.motivo).toContain("Bar Centrale");
    // Scelto il cliente a mano, il conflitto non blocca più.
    expect(riepilogo({ ...conflitto, correzioni: { cliente_id: MICHELOZZI } }, [], nomi).azione).toBeNull();
  });

  it("azioni scartate non contano; mail senza azioni né documenti → Altro, nessuna azione", () => {
    const r = riepilogo(mail({ analisi: { mandante: null, grossista: null, documenti: [] } as never }), [az("x:1", { stato: "scartata" })], nomi);
    expect(r.categoria).toBe("altro");
    expect(r.stato).toBe("nessuna_azione");
  });

  it("collegamento tolto (azione scartata) → torna Da abbinare anche se l'archivio ricorda il vecchio abbinamento", () => {
    const r = riepilogo(mail(), [
      az("conferma-archivio:x:s1", { da_verificare: null, risultato: { documento_id: "d1", abbinata_con: `conferma:${ORD}:s1` } }),
      az(`conferma:${ORD}:s1:scollegata:1`, { stato: "scartata", risultato: { ordine_id: ORD, scollegata_at: "2026-12-06" } }),
    ], nomi);
    expect(r.stato).toBe("da_abbinare");
    expect(r.azione?.codice).toBe("abbina_ordine");
    expect(r.collegamenti.some((c) => c.tipo === "ordine")).toBe(false);
  });
});

describe("mail ignorata", () => {
  it("esce dalle code: niente azione richiesta, stato ignorata", () => {
    const archivio = az("conferma-archivio:x:s1", { crm_tipo: "documento", da_verificare: "Da abbinare", risultato: { documento_id: "d1" } });
    expect(riepilogo(mail(), [archivio], nomi).stato).toBe("da_abbinare");
    const r = riepilogo(mail({ correzioni: { ignorata: true } }), [archivio], nomi);
    expect(r.stato).toBe("ignorata");
    expect(r.azione).toBeNull();
  });
});
