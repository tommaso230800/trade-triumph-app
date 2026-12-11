import { describe, expect, it } from "vitest";
import {
  conversazioni,
  dataValida,
  descriviAzione,
  normalizzaAzione,
  normalizzaAzioni,
  oraValida,
  prezzoValido,
  prossimoLavorativo,
  rigaConcorrenza,
  rigaDaSalvare,
  stessaConcorrenza,
  testoSemplice,
  schedaCliente,
  valoreCampo,
  type DatiScheda,
} from "./chatCliente";

const OGGI = "2026-12-10"; // giovedì

describe("date e orari", () => {
  it("accetta solo date reali", () => {
    expect(dataValida("2026-12-17")).toBe("2026-12-17");
    expect(dataValida("2026-02-30")).toBeNull();
    expect(dataValida("17/12/2026")).toBeNull();
    expect(dataValida(null)).toBeNull();
  });
  it("normalizza le ore", () => {
    expect(oraValida("9:30")).toBe("09:30");
    expect(oraValida("10.00")).toBe("10:00");
    expect(oraValida("10:00:00")).toBe("10:00");
    expect(oraValida("25:00")).toBeNull();
    expect(oraValida("mattina")).toBeNull();
  });
  it("salta il fine settimana", () => {
    expect(prossimoLavorativo("2026-12-10")).toBe("2026-12-11"); // gio → ven
    expect(prossimoLavorativo("2026-12-11")).toBe("2026-12-14"); // ven → lun
  });
});

describe("promemoria", () => {
  it("salva con data e ora", () => {
    const r = normalizzaAzione({ tipo: "promemoria", titolo: "Richiamare per listino", data: "2026-12-17", ora: "10:00" }, OGGI);
    expect(r).toEqual({ ok: true, azione: { tipo: "promemoria", titolo: "Richiamare per listino", descrizione: null, data: "2026-12-17", ora: "10:00", priorita: "media" } });
  });
  it("senza data va al primo giorno lavorativo", () => {
    const r = normalizzaAzione({ tipo: "promemoria", titolo: "Mandare listino" }, "2026-12-11");
    expect(r.ok && r.azione.tipo === "promemoria" && r.azione.data).toBe("2026-12-14");
  });
  it("scarta le date passate e quelle senza contenuto", () => {
    expect(normalizzaAzione({ tipo: "promemoria", titolo: "x", data: "2026-12-01" }, OGGI)).toMatchObject({ ok: false, motivo: "La data è già passata" });
    expect(normalizzaAzione({ tipo: "promemoria", data: "2026-12-11" }, OGGI)).toMatchObject({ ok: false });
  });
  it("diventa una riga di ai_promemoria legata al cliente, alle 9 se manca l'ora", () => {
    const r = normalizzaAzione({ tipo: "promemoria", titolo: "Richiamare", data: "2026-12-17" }, OGGI);
    if (!r.ok) throw new Error("atteso valido");
    const riga = rigaDaSalvare(r.azione, "c1");
    expect(riga?.tabella).toBe("ai_promemoria");
    const iso = (riga?.riga as { data_promemoria: string }).data_promemoria;
    const d = new Date(iso);
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 11, 17, 9, 0]);
    expect(riga?.riga).toMatchObject({ cliente_id: "c1", priorita: "media" });
  });
});

describe("appuntamento", () => {
  it("richiede il giorno", () => {
    expect(normalizzaAzione({ tipo: "appuntamento", titolo: "In negozio" }, OGGI)).toMatchObject({ ok: false, motivo: "Manca il giorno dell'appuntamento" });
  });
  it("scarta un orario di fine prima dell'inizio", () => {
    const r = normalizzaAzione({ tipo: "appuntamento", titolo: "Degustazione", data: "2026-12-15", ora: "10:00", ora_fine: "09:00", luogo: "in negozio" }, OGGI);
    expect(r).toMatchObject({ ok: true, azione: { ora: "10:00", ora_fine: null, luogo: "in negozio" } });
    if (!r.ok) return;
    expect(rigaDaSalvare(r.azione, "c1")).toMatchObject({ tabella: "eventi", riga: { data: "2026-12-15", orario_inizio: "10:00", cliente_id: "c1", tipo: "meeting" } });
  });
});

describe("nota e visita", () => {
  it("nota con categoria, generale se sconosciuta", () => {
    expect(normalizzaAzione({ tipo: "nota", testo: "Il titolare si chiama Marco", categoria: "boh" }, OGGI)).toEqual({
      ok: true,
      azione: { tipo: "nota", testo: "Il titolare si chiama Marco", categoria: "general" },
    });
  });
  it("una visita futura non è un resoconto", () => {
    expect(normalizzaAzione({ tipo: "visita", data: "2026-12-12", testo: "x" }, OGGI)).toMatchObject({ ok: false });
    const r = normalizzaAzione({ tipo: "visita", testo: "Ordine rimandato a gennaio", esito: "da_ricontattare" }, OGGI);
    expect(r).toMatchObject({ ok: true, azione: { data: OGGI, esito: "da_ricontattare", note: "Ordine rimandato a gennaio" } });
    if (!r.ok) return;
    expect(rigaDaSalvare(r.azione, "c1")).toMatchObject({ tabella: "client_visits", riga: { client_id: "c1", data_visita: OGGI } });
  });
});

describe("anagrafica", () => {
  it("valida i recapiti", () => {
    expect(valoreCampo("telefono", "tel. 333 123 4567")).toBe("333 123 4567");
    expect(valoreCampo("telefono", "12")).toBeNull();
    expect(valoreCampo("email", " Info@Bar.IT ")).toBe("info@bar.it");
    expect(valoreCampo("email", "info@bar")).toBeNull();
    expect(valoreCampo("provincia", "(pi)")).toBe("PI");
    expect(valoreCampo("partita_iva", "IT 01310600513")).toBe("01310600513");
    expect(valoreCampo("cap", "5612")).toBeNull();
  });
  it("resta da confermare e ricorda il valore precedente", () => {
    const [a] = normalizzaAzioni([{ tipo: "aggiorna_cliente", campo: "telefono", valore: "0587 123456" }], OGGI, { telefono: "050 111" });
    expect(a).toMatchObject({ stato: "da_confermare", dati: { campo: "telefono", valore: "0587 123456", precedente: "050 111" } });
    expect(rigaDaSalvare(a.dati!, "c1")).toBeNull();
  });
  it("non propone un valore già presente", () => {
    const [a] = normalizzaAzioni([{ tipo: "aggiorna_cliente", campo: "email", valore: "INFO@bar.it" }], OGGI, { email: "info@bar.it" });
    expect(a.stato).toBe("scartato");
  });
});

describe("normalizzaAzioni", () => {
  it("toglie i doppioni e segna le scartate", () => {
    const out = normalizzaAzioni(
      [
        { tipo: "nota", testo: "Vuole provare Ricola senza zucchero", categoria: "preferences" },
        { tipo: "nota", testo: "Vuole provare Ricola senza zucchero", categoria: "preferences" },
        { tipo: "appuntamento", titolo: "Senza data" },
        { tipo: "ordine" },
      ],
      OGGI,
    );
    expect(out.map((a) => [a.tipo, a.stato])).toEqual([
      ["nota", "salvato"],
      ["appuntamento", "scartato"],
      // Ordine senza catalogo: scheda "non salvato" con il motivo, mai un ordine creato.
      ["ordine", "scartato"],
    ]);
  });
  it("ignora risposte non valide", () => {
    expect(normalizzaAzioni(null, OGGI)).toEqual([]);
    expect(normalizzaAzioni("x", OGGI)).toEqual([]);
  });
});

describe("descriviAzione", () => {
  it("promemoria con giorno breve", () => {
    const [a] = normalizzaAzioni([{ tipo: "promemoria", titolo: "Richiamare", data: "2026-12-17", ora: "9:00" }], OGGI);
    expect(descriviAzione(a, OGGI)).toEqual({ titolo: "Richiamare", dettaglio: "gio 17 dic · 09:00" });
  });
  it("anno mostrato solo se diverso", () => {
    const [a] = normalizzaAzioni([{ tipo: "appuntamento", titolo: "Fiera", data: "2027-01-12" }], OGGI);
    expect(descriviAzione(a, OGGI).dettaglio).toBe("mar 12 gen 2027");
  });
});

describe("schedaCliente", () => {
  const base: DatiScheda = {
    nome: "Bar Centrale",
    citta: "Pisa",
    provincia: "PI",
    anno: 2026,
    fatturatoAnno: 12450.8,
    fatturatoAnnoPrecPeriodo: 10000,
    fatturatoAnnoPrecIntero: null,
    ultimoOrdine: { data: "2026-11-20", totale: 840, azienda: "Ricola" },
    ordiniAnno: 7,
    riordino: [{ azienda: "Zuegg", giorni_ritardo: 12 }],
    promemoriaAperti: [],
    appuntamenti: [],
    note: [],
    visite: [],
  };
  it("usa i numeri del CRM e N/D per ciò che manca", () => {
    const s = schedaCliente(base);
    expect(s).toContain("Fatturato 2026 (1 gen → oggi): 12.450,80 €");
    expect(s).toContain("Variazione sullo stesso periodo: +24,5%");
    expect(s).toContain("Fatturato 2025 intero: N/D");
    expect(s).toContain("Telefono: N/D");
    expect(s).toContain("Riordino in ritardo: Zuegg +12 gg");
    expect(s).toContain("Ultimo ordine: 2026-11-20 · 840,00 € · Ricola");
  });
  it("senza confronto non calcola variazioni", () => {
    const s = schedaCliente({ ...base, fatturatoAnnoPrecPeriodo: null, riordino: null, ultimoOrdine: null });
    expect(s).not.toContain("Variazione");
    expect(s).toContain("Riordino: N/D");
    expect(s).toContain("Ultimo ordine: nessuno");
  });
});

describe("conversazioni", () => {
  it("un elemento per cliente, il più recente prima", () => {
    const out = conversazioni([
      { cliente_id: "a", created_at: "2026-12-01T10:00:00Z", testo: "1" },
      { cliente_id: "b", created_at: "2026-12-05T10:00:00Z", testo: "2" },
      { cliente_id: "a", created_at: "2026-12-09T10:00:00Z", testo: "3" },
    ]);
    expect(out.map((c) => [c.cliente_id, c.testo, c.totale])).toEqual([
      ["a", "3", 2],
      ["b", "2", 1],
    ]);
  });
});

describe("prodotto della concorrenza detto in chat", () => {
  const oggi = "2026-12-11";
  it("diventa una scheda concorrenza con prezzo a pezzo e nostra alternativa", () => {
    const e = normalizzaAzione(
      { tipo: "concorrenza", nome: "Spumante extra dry", marca: "Borgo Molino", formato: "75 cl", prezzo: "1,70 €", fornitore: "Grossista X", prodotto_id: "C0000000-0000-4000-8000-000000000108" },
      oggi,
    );
    expect(e).toEqual({
      ok: true,
      azione: {
        tipo: "concorrenza",
        nome: "Spumante extra dry",
        marca: "Borgo Molino",
        formato: "75 cl",
        prezzo: 1.7,
        fornitore: "Grossista X",
        note: null,
        nostro_prodotto_id: "c0000000-0000-4000-8000-000000000108",
      },
    });
  });

  it("senza nome usa la marca; id non valido e prezzo assurdo vengono tolti", () => {
    const e = normalizzaAzione({ tipo: "concorrenza", marca: "Borgo Molino", prezzo: -3, prodotto_id: "abc" }, oggi);
    expect(e.ok && e.azione.tipo === "concorrenza" && e.azione).toMatchObject({ nome: "Borgo Molino", marca: null, prezzo: null, nostro_prodotto_id: null });
    expect(normalizzaAzione({ tipo: "concorrenza" }, oggi)).toEqual({ ok: false, tipo: "concorrenza", motivo: "Manca il prodotto della concorrenza" });
  });

  it("si salva subito (con Annulla) e la scheda mostra prezzo e fornitore", () => {
    const [a] = normalizzaAzioni([{ tipo: "concorrenza", nome: "Spumante", marca: "Borgo Molino", prezzo: 1.7 }], oggi);
    expect(a.stato).toBe("salvato");
    expect(descriviAzione(a)).toEqual({ titolo: "Borgo Molino Spumante", dettaglio: "1,70 €/pz" });
    const dest = rigaDaSalvare(a.dati!, "cli");
    expect(dest).toEqual({
      tabella: "competitor_products",
      riga: { cliente_id: "cli", nome: "Spumante", marca: "Borgo Molino", formato: null, prezzo_acquisto: 1.7, stato: "da_attaccare", priorita: "media" },
    });
  });

  it("un prezzo non detto non sovrascrive quello salvato", () => {
    const r = rigaConcorrenza({ tipo: "concorrenza", nome: "Acqua", marca: null, formato: null, prezzo: null, fornitore: null, note: null, nostro_prodotto_id: null }, "cli");
    expect("prezzo_acquisto" in r).toBe(false);
  });

  it("riconosce la stessa scheda senza badare a maiuscole, spazi e accenti", () => {
    expect(stessaConcorrenza({ nome: "Spumante  Extra-Dry", marca: "Borgo Molìno" }, { nome: "spumante extra dry", marca: "borgo molino" })).toBe(true);
    expect(stessaConcorrenza({ nome: "Spumante", marca: "Borgo Molino" }, { nome: "Spumante", marca: null })).toBe(false);
  });

  it("prezzo: virgola, euro e limiti", () => {
    expect(prezzoValido("1,70")).toBe(1.7);
    expect(prezzoValido(" 2.5 € ")).toBe(2.5);
    expect(prezzoValido(0)).toBeNull();
    expect(prezzoValido("gratis")).toBeNull();
  });
});

describe("anteprima del testo dell'assistente", () => {
  it("toglie grassetti e segni di elenco, tiene i numeri", () => {
    expect(testoSemplice("**Proposta**: Birra 5,40 €/pz\n- promo 10%\n1. prova 2 ct")).toBe("Proposta: Birra 5,40 €/pz promo 10% prova 2 ct");
    expect(testoSemplice("Sconto 10+5% · 3*2 ct")).toBe("Sconto 10+5% · 3*2 ct");
  });
});
