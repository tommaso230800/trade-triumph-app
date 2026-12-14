import { describe, expect, it } from "vitest";
import { controlliAnalytics, frasi, nonAssegnati, generaPdfAnalytics, nomeFileAnalytics, righeClienti, statoAnalytics, type DatiAnalyticsPdf } from "./genera";

const MESI = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];

function dati(conConfronto = true): DatiAnalyticsPdf {
  const mesi = MESI.map((mese, i) => ({ mese, fatturato: i === 0 ? 600 : i === 1 ? 400 : 0, ordini: i === 0 ? 2 : i === 1 ? 1 : 0 }));
  return {
    perimetro: "Tutte le aziende", azienda: null,
    periodo: { from: "2026-01-01", to: "2026-12-31" }, periodoLabel: "2026",
    confronto: conConfronto ? { from: "2025-01-01", to: "2025-12-14" } : null,
    filtriTesto: [],
    totali: { fatturato: 1000, ordini: 3, cartoni: 10, pezzi: 120, ordineMedio: 333.33, scontoMedio: 0, scontoCascataMedio: 2, scontoMerceMedio: 0, costoAcquisto: 0, utileLordo: 1000, marginePct: 100, costiMancanti: true },
    totaliPrev: conConfronto ? { fatturato: 900, ordini: 4 } : null,
    senzaCliente: { fatturato: 0, ordini: 0, cartoni: 0 },
    senzaAzienda: { fatturato: 0, ordini: 0, cartoni: 0 },
    clienti: [
      { id: "a", nome: "Bar Alfa", citta: "Siena", fatturato: 700, ordini: 2, cartoni: 7, pezzi: 84 },
      { id: "b", nome: "Bar Beta", citta: null, fatturato: 300, ordini: 1, cartoni: 3, pezzi: 36 },
    ],
    aziende: [{ id: "z", nome: "Azienda Zeta", fatturato: 1000, ordini: 3, cartoni: 10, prodotti: 1 }],
    marchi: [{ id: "m", nome: "Marchio", azienda: "Azienda Zeta", fatturato: 950, ordini: 3, pezzi: 120 }],
    prodotti: [{ id: "p", nome: "Succo", azienda: "Azienda Zeta", marchio: "Marchio", fatturato: 950, pezzi: 120, cartoni: 10, ordini: 3 }],
    mesiPeriodo: mesi,
    annoSuAnno: { annoCurr: 2026, annoPrev: 2025, mesi: MESI.map((mese, i) => ({ mese, curr: mesi[i].fatturato, prev: i === 0 ? 900 : 0, ordiniCurr: mesi[i].ordini, ordiniPrev: i === 0 ? 4 : 0 })) },
    prev: conConfronto ? { clienti: new Map([["a", 500], ["c", 400]]), aziende: new Map([["z", 900]]), marchi: new Map(), prodotti: new Map() } : null,
    nomiClienti: new Map([["c", { nome: "Bar Gamma", citta: "Prato" }]]),
  };
}

describe("PDF Analytics", () => {
  it("stati dei clienti con la soglia della pagina (±5%)", () => {
    expect(statoAnalytics(100, null)).toBeNull();
    expect(statoAnalytics(100, 0)).toBe("NUOVO");
    expect(statoAnalytics(0, 100)).toBe("NON RIORDINATO");
    expect(statoAnalytics(106, 100)).toBe("IN CRESCITA");
    expect(statoAnalytics(94, 100)).toBe("IN CALO");
    expect(statoAnalytics(104, 100)).toBe("STABILE");
  });

  it("classifica: aggiunge chi aveva ordini solo l'anno prima, senza toccare i totali", () => {
    const r = righeClienti(dati());
    expect(r.map((c) => c.nome)).toEqual(["Bar Alfa", "Bar Beta", "Bar Gamma"]);
    expect(r[2]).toMatchObject({ fatturato: 0, prev: 400, stato: "NON RIORDINATO" });
    expect(r[1].stato).toBe("NUOVO");
    expect(r.reduce((s, c) => s + c.fatturato, 0)).toBe(1000);
    // Senza confronto nessuno stato e nessun cliente aggiunto.
    const s = righeClienti(dati(false));
    expect(s).toHaveLength(2);
    expect(s.every((c) => c.stato === null)).toBe(true);
  });

  it("controlli: le parti tornano col totale; i prodotti sono solo informativi", () => {
    const k = controlliAnalytics(dati());
    expect(k.filter((x) => !x.informativo).every((x) => x.ok)).toBe(true);
    expect(k.find((x) => x.informativo)?.ottenuto).toBe("950,00 €");
    const rotto = dati();
    rotto.clienti[0].fatturato = 690;
    expect(controlliAnalytics(rotto).find((x) => x.nome.startsWith("Somma clienti"))?.ok).toBe(false);
  });

  it("ordini senza cliente né azienda: riga a parte, totali che tornano, frase di avviso", async () => {
    // Come in produzione: un ordine nel totale della pagina senza cliente né azienda.
    const d = dati();
    d.totali = { ...d.totali, fatturato: 1050, ordini: 4, cartoni: 11 };
    d.mesiPeriodo[0] = { ...d.mesiPeriodo[0], fatturato: 650, ordini: 3 };
    d.senzaCliente = { fatturato: 50, ordini: 1, cartoni: 1 };
    d.senzaAzienda = { fatturato: 50, ordini: 1, cartoni: 1 };
    const na = nonAssegnati(d);
    expect(na.clienti).toMatchObject({ presente: true, fatturato: 50, ordini: 1 });
    const k = controlliAnalytics(d);
    expect(k.filter((x) => !x.informativo).every((x) => x.ok)).toBe(true);
    expect(k.find((x) => x.nome.startsWith("Ordini senza cliente"))?.ottenuto).toBe("50,00 € · 1 ordini");
    expect(frasi(d, righeClienti(d), true, "2025").join(" ")).toContain("50,00 € in 1 ordine senza cliente né azienda");
    const e = await generaPdfAnalytics(d, { font: null, logoAmg: null });
    expect(e.controlli.filter((x) => !x.ok).map((x) => x.nome)).toEqual(["Font professionale incorporato"]);
    expect(nonAssegnati(dati()).clienti.presente).toBe(false);
    // Una differenza che NON viene da ordini senza cliente resta un errore visibile.
    const rotto = dati();
    rotto.totali = { ...rotto.totali, fatturato: 1050 };
    expect(controlliAnalytics(rotto).find((x) => x.nome.startsWith("Somma clienti"))?.ok).toBe(false);
  });

  it("frasi solo da numeri presenti e nome file", () => {
    const f = frasi(dati(), righeClienti(dati()), true, "2025");
    expect(f[0]).toContain("+11,1%");
    expect(f.join(" ")).toContain("Margine non disponibile");
    expect(nomeFileAnalytics("Tutte le aziende", { from: "2026-01-01", to: "2026-12-31" }, { from: "2025-01-01", to: "2025-12-14" })).toBe("AMG_Analisi_Vendite_Tutte_le_aziende_2026_vs_2025.pdf");
    expect(nomeFileAnalytics("Polara", { from: "2026-03-01", to: "2026-03-31" }, null)).toBe("AMG_Analisi_Vendite_POLARA_2026-03.pdf");
    expect(nomeFileAnalytics("2 aziende", { from: "2026-03-01", to: "2026-03-31" }, { from: "2025-03-01", to: "2025-03-31" })).toBe("AMG_Analisi_Vendite_Aziende_selezionate_2026-03_vs_2025-03.pdf");
  });

  it("genera il PDF completo, con e senza confronto", async () => {
    for (const c of [true, false]) {
      const e = await generaPdfAnalytics(dati(c), { font: null, logoAmg: null });
      // Nei test il font non è caricato: l'unico controllo non superato deve essere quello.
      expect(e.controlli.filter((k) => !k.ok).map((k) => k.nome)).toEqual(["Font professionale incorporato"]);
      expect(e.pagine).toBeGreaterThanOrEqual(7);
      expect(e.bytes.byteLength).toBeGreaterThan(5000);
      const testo = new TextDecoder("latin1").decode(e.bytes);
      expect(testo).not.toMatch(/NaN|undefined/);
    }
  });

  it("regge molti dati con nomi lunghi (solo dati di test)", async () => {
    const d = dati();
    const nomeLungo = (i: number) => `INGRO CA.RI.CO SOCIETA' A RESPONSABILITA' LIMITATA OPPURE SOCIETA' COOPERATIVA ${i}`;
    d.clienti = Array.from({ length: 250 }, (_, i) => ({ id: `c${i}`, nome: nomeLungo(i), citta: "Montecatini Terme", fatturato: 4, ordini: 1, cartoni: 1, pezzi: 6 }));
    d.prev = { clienti: new Map(d.clienti.map((c, i) => [c.id, i % 3 === 0 ? 0 : i % 3 === 1 ? 3 : 5])), aziende: new Map(), marchi: new Map(), prodotti: new Map() };
    d.prodotti = Array.from({ length: 1200 }, (_, i) => ({ id: `p${i}`, nome: `PRODOTTO CON DESCRIZIONE MOLTO LUNGA DEL FORNITORE ${i} 75CL X 6 VETRO A RENDERE`, azienda: `CANTINE QUATTRO VALLI S.R.L. ${i % 6}`, marchio: "MARCHIO", fatturato: 0.5, pezzi: 1, cartoni: 0, ordini: 1 }));
    d.totali.fatturato = 1000;
    const inizio = Date.now();
    const e = await generaPdfAnalytics(d, { font: null, logoAmg: null });
    expect(Date.now() - inizio).toBeLessThan(20000);
    expect(e.controlli.find((k) => k.nome.startsWith("Somma clienti"))?.ok).toBe(true);
    expect(e.controlli.find((k) => k.nome.startsWith("Nessun valore"))?.ok).toBe(true);
    expect(e.pagine).toBeGreaterThan(20);
  }, 30000);
});
