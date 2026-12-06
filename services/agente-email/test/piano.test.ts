import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { leggiMessaggio } from "../src/analisi/mime.ts";
import { pianifica, type Analisi } from "../src/analisi/piano.ts";
import type { OrdineCrm } from "../src/tipi.ts";
import { CASELLE, MICHELOZZI, POLARA, PREF, contesto, crmFinto } from "./fixture.ts";

const campione = (f: string) => readFileSync(new URL(`../campioni/${f}.eml`, import.meta.url));
async function analizza(f: string, ordini: OrdineCrm[] = []): Promise<Analisi> {
  const msg = await leggiMessaggio(campione(f));
  return pianifica(msg, contesto, crmFinto(ordini), { caselle: CASELLE, preferenze: PREF, lotto: null });
}

/** L'ordine come lo scriverebbe il CRM dopo il caso 1. */
async function ordineCaso1(): Promise<OrdineCrm> {
  const a = await analizza("01-ordine-polara");
  const o = a.azioni[0].crm!.ordine as { id: string; data_ordine: string; righe: OrdineCrm["righe"] };
  return { id: o.id, codice: "ORD-2026-0900", azienda_id: POLARA, cliente_id: MICHELOZZI, data_ordine: o.data_ordine, status: "in_attesa", totale: 412.08, note: null, data_consegna_prevista: "2026-12-10", fonti: [a.azioni[0].chiave], righe: o.righe };
}

describe("casi di accettazione (pianificazione)", () => {
  it("1. ordine Polara completo → un ordine vero con le righe corrette", async () => {
    const a = await analizza("01-ordine-polara");
    expect(a.categoria).toBe("lavoro");
    expect(a.mandante?.id).toBe(POLARA);
    expect(a.grossista?.id).toBe(MICHELOZZI);
    expect(a.azioni).toHaveLength(1);
    const az = a.azioni[0];
    expect(az.tipo).toBe("ordine");
    expect(az.daVerificare).toBeNull();
    const o = az.crm!.ordine as { data_ordine: string; data_consegna_prevista: string; righe: { quantita_cartoni: number; prezzo_unitario: number; sc1: number; is_omaggio: boolean }[] };
    expect(o.data_ordine).toBe("2026-12-02");
    expect(o.data_consegna_prevista).toBe("2026-12-10");
    expect(o.righe.map((r) => [r.quantita_cartoni, r.prezzo_unitario, r.sc1, r.is_omaggio])).toEqual([
      [12, 0.85, 10, false],
      [6, 0.85, 10, false],
      [4, 0.85, 0, false],
      [1, 0, 0, true],
    ]);
  });

  it("1-ter. rielaborazione della stessa email (riavvio) → stessa azione, non 'già presente'", async () => {
    const o = await ordineCaso1();
    const a = await analizza("01-ordine-polara", [o]);
    expect(a.azioni).toHaveLength(1);
    expect(a.azioni[0].tipo).toBe("ordine");
    expect(a.azioni[0].chiave).toBe(o.fonti[0]);
  });

  it("1-bis. stesso ordine già in AMG → nessun doppione", async () => {
    const o = await ordineCaso1();
    const a = await analizza("01-ordine-polara", [{ ...o, id: "f0000000-0000-4000-8000-000000000002", fonti: [] }]); // inserito a mano
    expect(a.azioni.every((x) => x.crm == null)).toBe(true);
    expect(a.azioni[0].titolo).toMatch(/già presente/);
  });

  it("2 + 4. conferma sullo stesso ordine (anche dall'altra casella o inoltrata) → collegata, scostamento di 2 cartoni", async () => {
    const o = await ordineCaso1();
    const chiavi = new Set<string>();
    for (const f of ["02a-conferma-casella-tommaso", "02b-conferma-casella-agenzia", "02c-conferma-inoltrata-collega"]) {
      const a = await analizza(f, [o]);
      const conf = a.azioni.filter((x) => x.tipo === "conferma");
      expect(conf).toHaveLength(1);
      expect((conf[0].crm!.conferma as { ordine_id: string }).ordine_id).toBe(o.id);
      expect(a.azioni).toHaveLength(1); // "per disponibilità di magazzino" non è una richiesta
      expect(conf[0].daVerificare).toMatch(/ordinati 12 cartoni, confermati 10, residuo da chiarire: 2/);
      chiavi.add(conf[0].chiave);
    }
    // Stesso PDF (anche rinominato e inoltrato) = stessa chiave = una sola conferma nel CRM.
    expect(chiavi.size).toBe(1);
  });

  it("2-bis. inoltro del collega: mittente effettivo Polara, non il collega", async () => {
    const o = await ordineCaso1();
    const a = await analizza("02c-conferma-inoltrata-collega", [o]);
    expect(a.mittenteEffettivo).toBe("conferme@polara.example");
    expect(a.inoltratoDa).toBe("agenziamazzigroup@gmail.com");
    expect(a.mandante?.id).toBe(POLARA);
  });

  it("3. conferma completa senza ordine precedente → nessun ordine creato: archiviata e Da abbinare; su richiesta l'ordine nasce dalla conferma", async () => {
    const a = await analizza("03-conferma-senza-ordine");
    expect(a.azioni).toHaveLength(1);
    const az = a.azioni[0];
    expect(az.tipo).toBe("conferma");
    expect(az.chiave).toMatch(/^conferma-archivio:/);
    expect(az.daVerificare).toMatch(/Resta da abbinare/);
    expect(az.crm!.ordine).toBeUndefined();
    const doc = az.crm!.documento as { entita: string; entita_id: string | null; customer_id: string | null; tipo: string };
    expect([doc.tipo, doc.entita, doc.entita_id, doc.customer_id]).toEqual(["conferma_ordine", "azienda", null, MICHELOZZI]);
    // Solo se Tommaso lo chiede ("nessun ordine in AMG: crealo dalla conferma") nasce l'ordine.
    const msg = await leggiMessaggio(campione("03-conferma-senza-ordine"));
    const b = await pianifica(msg, contesto, crmFinto([]), { caselle: CASELLE, preferenze: PREF, lotto: null, correzioni: { ordine_id: null } });
    expect(b.azioni[0].tipo).toBe("ordine");
    expect((b.azioni[0].crm!.ordine as { righe: unknown[] }).righe).toHaveLength(2);
    // Stessa email rielaborata dopo la creazione: stessa azione, nessun secondo ordine.
    const o = b.azioni[0].crm!.ordine as { id: string; data_ordine: string; righe: OrdineCrm["righe"] };
    const ordine: OrdineCrm = { id: o.id, codice: "ORD-2026-0901", azienda_id: POLARA, cliente_id: MICHELOZZI, data_ordine: o.data_ordine, status: "in_attesa", totale: 202.5, note: null, data_consegna_prevista: null, fonti: [b.azioni[0].chiave], righe: o.righe };
    const c = await analizza("03-conferma-senza-ordine", [ordine]);
    expect(c.azioni).toHaveLength(1);
    expect(c.azioni[0].chiave).toBe(b.azioni[0].chiave);
    // Ordine inserito dopo (stesse righe, altro id): la conferma si collega, nessun nuovo ordine.
    const d = await analizza("03-conferma-senza-ordine", [{ ...ordine, id: "f0000000-0000-4000-8000-000000000001", fonti: [] }]);
    expect(d.azioni.some((x) => x.tipo === "ordine")).toBe(false);
    expect((d.azioni[0].crm!.conferma as { ordine_id: string }).ordine_id).toBe("f0000000-0000-4000-8000-000000000001");
  });

  it("3-bis. conferma senza riferimento e righe quasi tutte diverse da un ordine vicino → Da verificare, mai collegata da sola", async () => {
    // Ordine 4515 da Excel (stessi prodotti, quantità diverse): la conferma C-8902 è di un ordine telefonico.
    const x = await analizza("23-ordine-excel");
    const ox = x.azioni[0].crm!.ordine as { id: string; data_ordine: string; righe: OrdineCrm["righe"] };
    const excel: OrdineCrm = { id: ox.id, codice: "ORD-2026-0902", azienda_id: POLARA, cliente_id: MICHELOZZI, data_ordine: ox.data_ordine, status: "in_attesa", totale: 87.6, note: null, data_consegna_prevista: null, fonti: [x.azioni[0].chiave], righe: ox.righe };
    const a = await analizza("03-conferma-senza-ordine", [excel]);
    expect(a.azioni).toHaveLength(1);
    expect(a.azioni[0].chiave).toMatch(/^conferma-archivio:/);
    expect(a.azioni[0].crm!.conferma).toBeUndefined();
    expect(a.azioni[0].candidati?.[0].id).toBe(excel.id);
    expect(a.azioni[0].candidati?.[0].motivi?.join(" ")).toMatch(/stesso cliente/);
    expect(a.azioni[0].candidati?.[0].differenze?.length).toBeGreaterThan(0);
    expect(a.azioni[0].daVerificare).toMatch(/Nessun riferimento/);
    // Tommaso sceglie "nessun ordine": si crea l'ordine dalla conferma.
    const msg = await leggiMessaggio(campione("03-conferma-senza-ordine"));
    const b = await pianifica(msg, contesto, crmFinto([excel]), { caselle: CASELLE, preferenze: PREF, lotto: null, correzioni: { ordine_id: null } });
    expect(b.azioni[0].tipo).toBe("ordine");
    // Oppure sceglie l'ordine proposto: collegata, con le differenze.
    const c = await pianifica(msg, contesto, crmFinto([excel]), { caselle: CASELLE, preferenze: PREF, lotto: null, correzioni: { ordine_id: excel.id } });
    expect(c.azioni[0].tipo).toBe("conferma");
    expect((c.azioni[0].crm!.conferma as { ordine_id: string }).ordine_id).toBe(excel.id);
  });

  it("5. campionatura la settimana prossima → promemoria lun–dom collegato a Polara e Michelozzi", async () => {
    const a = await analizza("05-campionatura");
    expect(a.azioni).toHaveLength(1);
    const az = a.azioni[0];
    expect(az.tipo).toBe("attivita");
    const p = az.crm!.promemoria as { scadenza_dal: string; scadenza_al: string; senza_scadenza: boolean; data_promemoria: string; tocca_a: string };
    expect([p.scadenza_dal, p.scadenza_al]).toEqual(["2026-12-07", "2026-12-13"]);
    expect(p.senza_scadenza).toBe(false);
    expect(p.data_promemoria).toBe("2026-12-07T08:00:00.000Z"); // lunedì 9:00 a Roma
    expect(p.tocca_a).toBe("agente");
    expect(az.crm!.azienda_id).toBe(POLARA);
    expect(az.crm!.cliente_id).toBe(MICHELOZZI);
    expect(az.titolo).toMatch(/settimana del 7 dicembre/);
  });

  it("5-bis. risposta che cita la richiesta → nessun secondo promemoria", async () => {
    const a = await analizza("05b-risposta-con-citazione");
    expect(a.azioni.filter((x) => x.crm?.promemoria)).toHaveLength(0);
  });

  it("6. catalogo 2027 senza richieste → solo il catalogo nella scheda Polara", async () => {
    const a = await analizza("06-catalogo-2027");
    expect(a.azioni).toHaveLength(1);
    expect(a.azioni[0].tipo).toBe("documento");
    expect((a.azioni[0].crm!.documento as { categoria: string }).categoria).toBe("Cataloghi e schede prodotto");
    expect(a.azioni[0].dove).toMatch(/Polara → File e documenti → Cataloghi/);
  });

  it("7. listino + richiesta di risposta → documento e promemoria distinti", async () => {
    const a = await analizza("07-listino-e-richiesta");
    const tipi = a.azioni.map((x) => x.tipo).sort();
    expect(tipi).toEqual(["documento", "promemoria"]);
    const doc = a.azioni.find((x) => x.tipo === "documento")!.crm!.documento as { tipo: string; valid_from: string };
    expect(doc.tipo).toBe("listino");
    expect(doc.valid_from).toBe("2027-01-01");
    const p = a.azioni.find((x) => x.tipo === "promemoria")!.crm!.promemoria as { scadenza_dal: string };
    expect(p.scadenza_dal).toBe("2026-12-04"); // venerdì dopo giovedì 3 dicembre, non la decorrenza del listino
  });

  it("8. mail personale → zero elementi", async () => {
    const a = await analizza("08-personale");
    expect(a.categoria).toBe("personale");
    expect(a.azioni).toHaveLength(0);
  });

  it("newsletter → pubblicità, zero elementi", async () => {
    const a = await analizza("20-newsletter");
    expect(a.categoria).toBe("pubblicita");
    expect(a.azioni).toHaveLength(0);
  });

  it("ordine con prodotto ambiguo e prezzo incerto → bozza Da verificare con il dato preciso", async () => {
    const a = await analizza("21-ordine-da-verificare");
    expect(a.azioni).toHaveLength(1);
    expect(a.azioni[0].tipo).toBe("bozza_ordine");
    expect(a.azioni[0].daVerificare).toMatch(/corrisponde a più referenze/);
  });

  it("PDF scansionato → verifica richiesta, nessun ordine", async () => {
    const a = await analizza("22-ordine-scansionato");
    expect(a.azioni).toHaveLength(1);
    expect(a.azioni[0].soloCoda).toBe(true);
    expect(a.azioni[0].daVerificare).toMatch(/scansionato/);
  });

  it("ordine in Excel → ordine vero", async () => {
    const a = await analizza("23-ordine-excel");
    expect(a.azioni[0].tipo).toBe("ordine");
    expect((a.azioni[0].crm!.ordine as { righe: unknown[] }).righe).toHaveLength(2);
  });

  it("correzione manuale: classificazione forzata e mandante scelto sopravvivono alla rielaborazione", async () => {
    const msg = await leggiMessaggio(campione("08-personale"));
    const a = await pianifica(msg, contesto, crmFinto(), { caselle: CASELLE, preferenze: PREF, lotto: null, correzioni: { categoria: "lavoro", mandante_id: POLARA } });
    expect(a.categoria).toBe("lavoro");
    expect(a.mandante?.id).toBe(POLARA);
    expect(a.motivi).toContain("classificazione corretta a mano");
  });
});
