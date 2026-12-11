import { describe, expect, it } from "vitest";
import {
  abbinaAzienda,
  abbinaProdotto,
  dossierCliente,
  erroreTabellaChat,
  fatturatoPerAnnoAzienda,
  paroleChiave,
  prodottiPerAnno,
  risolviOrdine,
  type OrdineDossier,
  type ProdottoCatalogo,
} from "./chatDossier";
import { descriviAzione, normalizzaAzioni } from "./chatCliente";

const aziende = [
  { id: "az-z", nome: "Zuegg S.p.A." },
  { id: "az-r", nome: "Ricola" },
];

const riga = (nome: string, cartoni: number, ppc: number, prezzo: number, extra: Partial<OrdineDossier["ordini_righe"] extends (infer R)[] | null ? R : never> = {}) => ({
  prodotto_id: `p-${nome}`,
  quantita_cartoni: cartoni,
  quantita_pezzi: 0,
  pezzi_per_cartone: ppc,
  prezzo_unitario: prezzo,
  sc1: 0,
  sc2: 0,
  sc3: 0,
  is_omaggio: false,
  prodotti: { nome, formato: "1L", pezzi_per_cartone: ppc },
  ...extra,
});

const ordine = (id: string, data: string, azienda: "az-z" | "az-r", totale: number, status = "completato", righe = [riga("Nettare mela", 3, 6, totale / 18)]): OrdineDossier => ({
  id,
  codice: `ORD-${id}`,
  azienda_id: azienda,
  cliente_id: "cli",
  data_ordine: data,
  created_at: `${data}T10:00:00Z`,
  totale,
  status,
  provvigione_prevista: totale * 0.1,
  aziende: { nome: aziende.find((a) => a.id === azienda)!.nome },
  ordini_righe: righe,
});

const ordini: OrdineDossier[] = [
  ordine("1", "2025-03-10", "az-z", 180),
  ordine("2", "2025-11-20", "az-z", 360),
  ordine("3", "2026-02-05", "az-z", 270),
  ordine("4", "2026-04-01", "az-r", 100),
  ordine("5", "2026-05-01", "az-z", 999, "annullato"),
  ordine("6", "2026-05-02", "az-z", 500, "stand_by"),
];

describe("fatturato per anno e azienda", () => {
  it("somma solo gli ordini contati, per anno della data d'ordine", () => {
    const righe = fatturatoPerAnnoAzienda({ ordini, statistiche: [], aziende });
    const z26 = righe.find((r) => r.anno === "2026" && r.azienda === "Zuegg S.p.A.")!;
    expect(z26.ordini).toBe(1);
    expect(z26.totale).toBe(270);
    expect(righe.find((r) => r.anno === "2025")!.totale).toBe(540);
    expect(righe.some((r) => r.totale === 999 || r.totale === 500)).toBe(false);
  });

  it("aggiunge le voci da statistiche senza contarle come ordini", () => {
    const statistiche = [{ id: "s1", azienda_id: "az-z", cliente_id: "cli", periodo_dal: "2025-01-01", periodo_al: "2025-12-31", fatturato: 1000 }];
    const z25 = fatturatoPerAnnoAzienda({ ordini, statistiche, aziende }).find((r) => r.anno === "2025")!;
    expect(z25.ordini).toBe(2);
    expect(z25.importoOrdini).toBe(540);
    expect(z25.statistiche).toBe(460);
    expect(z25.totale).toBe(1000);
  });

  it("stesso periodo: si ferma al giorno di oggi in ogni anno", () => {
    const righe = fatturatoPerAnnoAzienda({ ordini, statistiche: [], aziende }, { mese: 3, giorno: 15 });
    expect(righe.find((r) => r.anno === "2025")!.totale).toBe(180);
    expect(righe.find((r) => r.anno === "2026" && r.azienda === "Zuegg S.p.A.")!.totale).toBe(270);
    expect(righe.some((r) => r.azienda === "Ricola")).toBe(false);
  });
});

describe("dossier", () => {
  const testo = dossierCliente({
    oggi: "2026-03-15",
    cliente: { id: "cli", nome: "Bar Centrale", citta: "Firenze", telefono: null },
    aziende,
    ordini,
    statistiche: [],
    promemoria: [{ titolo: "Mandare listino", data: "2026-03-20", fatto: false }],
  });

  it("riporta fatturato per azienda, stesso periodo e ordini non contati marcati", () => {
    expect(testo).toContain("2026: totale 370,00 € · 2 ordini (anno in corso)");
    expect(testo).toContain("- Zuegg S.p.A.: 270,00 €");
    expect(testo).toContain("Totale: 2026 270,00 € · 2025 180,00 € · variazione +50,0%");
    expect(testo).toContain("annullato (non contato)");
    expect(testo).toContain("Telefono: N/D");
    expect(testo).toContain("2026-03-20 Mandare listino");
  });

  it("concorrenza e promo concesse: solo valori reali, prezzo mancante = N/D", () => {
    const t = dossierCliente({
      oggi: "2026-03-15",
      cliente: { id: "cli", nome: "Bar Centrale" },
      aziende,
      ordini: [],
      statistiche: [],
      concorrenza: [
        { nome: "Spumante extra dry", marca: "Borgo Molino", formato: "75cl", prezzo: 1.7, condizioni: null, fornitore: "Grossista X", stato: "da_attaccare", nostro: null, nostro_prezzo: null, note: null, aggiornato: "2026-03-10T09:00:00Z" },
        { nome: "Acqua", marca: null, formato: null, prezzo: 0, condizioni: null, fornitore: null, stato: "sostituito", nostro: "Acqua naturale 50cl", nostro_prezzo: 0.24, note: null, aggiornato: null },
      ],
      promoConcesse: [{ data: "2026-02-01", tipo: "omaggio", descrizione: "10+1", prodotto: "Nettare mela 1L", valore: null, costo: 12, contropartita: "esposizione" }],
    });
    expect(t).toContain("== CONCORRENZA");
    expect(t).toContain("Borgo Molino Spumante extra dry 75cl · paga 1,70 €/pz · fornitore: Grossista X · stato: da attaccare · aggiornato 2026-03-10");
    expect(t).toContain("Acqua · prezzo N/D · stato: sostituito con il nostro · nostra alternativa: Acqua naturale 50cl a 0,24 €");
    expect(t).toContain("2026-02-01 · omaggio · Nettare mela 1L · 10+1 · costo 12,00 € · contropartita: esposizione");
    expect(testo).not.toContain("== CONCORRENZA");
  });

  it("prodotti: cartoni, pezzi e importo dalle righe", () => {
    const p = prodottiPerAnno(ordini).find((x) => x.anno === "2025")!;
    expect(p.cartoni).toBe(6);
    expect(p.pezzi).toBe(36);
    expect(p.importo).toBe(540);
    expect(testo).toMatch(/Nettare mela 1L: 6 ct, 36 pz, 540,00 €/);
  });
});

describe("ordine dettato in chat", () => {
  const catalogo: ProdottoCatalogo[] = [
    { id: "m", nome: "Nettare Mela Verde", formato: "1L", pezzi_per_cartone: 6, azienda_id: "az-z", codice: "ZM1" },
    { id: "m2", nome: "Nettare Mela Verde", formato: "200ml", pezzi_per_cartone: 24, azienda_id: "az-z", codice: "ZM2" },
    { id: "p", nome: "Nettare Pesca", formato: "1L", pezzi_per_cartone: 6, azienda_id: "az-z" },
    { id: "r", nome: "Caramelle Original Herb", formato: "50g", pezzi_per_cartone: 20, azienda_id: "az-r" },
  ];

  it("parole chiave senza accenti, articoli e con formati uniti", () => {
    expect(paroleChiave("Nettare di Mela-Verde 1 L")).toEqual(["nettare", "mela", "verde", "1l"]);
    expect(paroleChiave("Acqua 0,75 l")).toEqual(["acqua", "075l"]);
  });

  it("abbina azienda e prodotti senza indovinare nei pareggi", () => {
    expect(abbinaAzienda("zuegg", aziende)?.id).toBe("az-z");
    expect(abbinaAzienda("Pippo", aziende)).toBeNull();
    expect(abbinaProdotto("nettare mela verde 1l", catalogo)?.id).toBe("m");
    expect(abbinaProdotto("ZM2", catalogo)?.id).toBe("m2");
    expect(abbinaProdotto("nettare mela verde", catalogo)).toBeNull();
    expect(abbinaProdotto("nettare mela verde", catalogo, new Set(["m2"]))?.id).toBe("m2");
  });

  it("cartoni e pezzi: 3 cartoni da 6 restano 3, 20 pezzi = 3 cartoni + 2 sfusi", () => {
    const esito = risolviOrdine(
      { azienda: "Zuegg", righe: [{ prodotto: "nettare mela verde 1L", cartoni: 3 }, { prodotto: "nettare pesca", pezzi: 20 }, { prodotto: "succo kiwi" }] },
      aziende,
      catalogo,
    );
    expect(esito.ok).toBe(true);
    if (!esito.ok) return;
    expect(esito.ordine.azienda_id).toBe("az-z");
    expect(esito.ordine.righe).toEqual([
      { prodotto_id: "m", nome: "Nettare Mela Verde 1L", cartoni: 3, pezzi_sfusi: 0 },
      { prodotto_id: "p", nome: "Nettare Pesca 1L", cartoni: 3, pezzi_sfusi: 2 },
    ]);
    expect(esito.ordine.non_trovati).toEqual(["succo kiwi"]);
  });

  it("senza azienda la ricava dai prodotti, se tutti della stessa", () => {
    const ok = risolviOrdine({ righe: [{ prodotto: "caramelle original herb", cartoni: 2 }] }, aziende, catalogo);
    expect(ok.ok && ok.ordine.azienda_nome).toBe("Ricola");
    const misto = risolviOrdine({ righe: [{ prodotto: "caramelle original herb" }, { prodotto: "nettare pesca" }] }, aziende, catalogo);
    expect(misto.ok).toBe(false);
  });

  it("diventa un'azione da confermare con il riepilogo delle righe", () => {
    const [a] = normalizzaAzioni(
      [{ tipo: "ordine", azienda: "Zuegg", righe: [{ prodotto: "nettare mela verde 1l", cartoni: 3 }] }],
      "2026-03-15",
      {},
      { aziende, prodotti: catalogo },
    );
    expect(a.stato).toBe("da_confermare");
    expect(descriviAzione(a).titolo).toBe("Zuegg S.p.A. · 1 prodotto");
    expect(descriviAzione(a).dettaglio).toBe("3 ct Nettare Mela Verde 1L");
    const [senza] = normalizzaAzioni([{ tipo: "ordine", righe: [{ prodotto: "x" }] }], "2026-03-15");
    expect(senza.stato).toBe("scartato");
  });
});

describe("errore tabella chat", () => {
  it("riconosce la tabella mancante", () => {
    expect(erroreTabellaChat({ code: "PGRST205", message: "Could not find the table 'public.chat_cliente_messaggi' in the schema cache" })).toBe(true);
    expect(erroreTabellaChat({ code: "42P01", message: "relation does not exist" })).toBe(true);
    expect(erroreTabellaChat({ message: "Failed to fetch" })).toBe(false);
  });
});
