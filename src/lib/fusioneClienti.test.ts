import { describe, expect, it } from "vitest";
import { confrontoPerAnnoMandante, messaggioErroreFusione, riferimentiLeggibili, type AggregatoOrdini } from "./fusioneClienti";

const r = (anno: string, azienda_id: string, importo: number, ordini = 1, contabile = importo): AggregatoOrdini => ({
  anno, azienda_id, azienda: azienda_id.toUpperCase(), ordini, importo, ordini_contabili: ordini, importo_contabile: contabile,
});

describe("confrontoPerAnnoMandante", () => {
  it("somma i due clienti per anno e mandante e verifica il dopo", () => {
    const righe = confrontoPerAnnoMandante(
      [r("2025", "a", 450), r("2026", "b", 300)],
      [r("2025", "a", 450), r("2026", "a", 120, 1, 0)],
      [r("2025", "a", 900, 2), r("2026", "b", 300), r("2026", "a", 120, 1, 0)],
    );
    const a2025 = righe.find((x) => x.anno === "2025")!;
    expect(a2025.prima).toBe(900);
    expect(a2025.dopo).toBe(900);
    expect(righe.every((x) => x.ok)).toBe(true);
    // ordinato dall'anno più recente
    expect(righe[0].anno).toBe("2026");
  });

  it("due ordini con stessa data e importo restano due acquisti distinti", () => {
    const [riga] = confrontoPerAnnoMandante([r("2025", "a", 450)], [r("2025", "a", 450)], [r("2025", "a", 900, 2)]);
    expect(riga.ordiniPrima).toBe(2);
    expect(riga.ordiniDopo).toBe(2);
    expect(riga.ok).toBe(true);
  });

  it("segnala una differenza dopo la fusione", () => {
    const [riga] = confrontoPerAnnoMandante([r("2025", "a", 450)], [r("2025", "a", 450)], [r("2025", "a", 450)]);
    expect(riga.ok).toBe(false);
  });

  it("in anteprima il dopo è vuoto e non è un errore", () => {
    const [riga] = confrontoPerAnnoMandante([r("2025", "a", 10.1)], [r("2025", "a", 20.2)]);
    expect(riga.prima).toBe(30.3);
    expect(riga.dopo).toBeNull();
    expect(riga.ok).toBe(true);
  });
});

describe("riferimentiLeggibili", () => {
  it("raggruppa tabelle con lo stesso nome leggibile", () => {
    expect(riferimentiLeggibili({ "ordini.cliente_id": 3, "visite.cliente_id": 1, "client_visits.client_id": 2 })).toEqual([
      { nome: "Ordini", n: 3 },
      { nome: "Visite", n: 3 },
    ]);
  });
});

describe("messaggioErroreFusione", () => {
  it("non mostra testo tecnico grezzo", () => {
    expect(messaggioErroreFusione({ message: "Could not find the function public.unisci_clienti" })).toMatch(/migrazione 0054/);
    expect(messaggioErroreFusione({ message: "connection reset" })).toMatch(/Nessun dato è stato modificato/);
    expect(messaggioErroreFusione({ message: "Doppione non risolvibile in statistiche_esterne: la riga x esiste già" })).toMatch(/statistiche_esterne/);
  });
});

import { nomeConfrontabile, possibiliDoppioni, pivaConfrontabile } from "./fusioneClienti";

describe("possibiliDoppioni", () => {
  const clienti = [
    { id: "1", nome: "DUE CI S.R.L.", partita_iva: "IT01234567890", citta: "Siena" },
    { id: "2", nome: "Bar Centrale", partita_iva: null },
    { id: "3", nome: "Due Ci srl", partita_iva: null, deleted_at: "2026-01-01" },
  ];
  it("riconosce la stessa P.IVA con o senza IT", () => {
    expect(pivaConfrontabile("IT 01234567890")).toBe("01234567890");
    expect(possibiliDoppioni({ nome: "2C", partita_iva: "01234567890" }, clienti)).toEqual([
      { id: "1", nome: "DUE CI S.R.L.", citta: "Siena", motivo: "piva" },
    ]);
  });
  it("riconosce lo stesso nome senza forma giuridica e punteggiatura", () => {
    expect(nomeConfrontabile("Due Ci S.r.l.")).toBe("dueci");
    expect(possibiliDoppioni({ nome: "due ci srl" }, clienti).map((x) => x.id)).toEqual(["1"]);
  });
  it("ignora i clienti nel cestino, quello in modifica e i nomi solo simili", () => {
    expect(possibiliDoppioni({ nome: "DUE CI" }, clienti, "1")).toEqual([]);
    expect(possibiliDoppioni({ nome: "Bar Centrale Due" }, clienti)).toEqual([]);
  });
});
