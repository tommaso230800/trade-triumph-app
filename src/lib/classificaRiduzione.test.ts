import { describe, it, expect } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { MAX_CARATTERI_ANALISI, MAX_PAGINE_ANALISI, notaParziale, primePagine, testoPerAnalisi } from "../../supabase/functions/classify-document/riduzione";
import { improntaContenuto, serveAnalisi } from "../../supabase/functions/onedrive-sync/protocol";

async function pdfDi(pagine: number) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= pagine; i++) doc.addPage([200, 200]).drawText(`Pagina ${i}`, { x: 20, y: 100, size: 12, font });
  return doc.save();
}

describe("testo inviato all'AI per classificare", () => {
  it("lascia intatto un testo corto", () => {
    expect(testoPerAnalisi("Conferma d'ordine 123")).toEqual({ testo: "Conferma d'ordine 123", ridotto: false });
  });
  it("tiene solo l'inizio di un testo lungo, tagliato a fine riga", () => {
    const riga = "Articolo 0001 Vino rosso 75cl 12,50 €\n";
    const lungo = riga.repeat(5000);
    const r = testoPerAnalisi(lungo);
    expect(r.ridotto).toBe(true);
    expect(r.testo.length).toBeLessThanOrEqual(MAX_CARATTERI_ANALISI);
    expect(r.testo.length).toBeGreaterThan(MAX_CARATTERI_ANALISI * 0.8);
    expect(lungo.startsWith(r.testo)).toBe(true);
    expect(r.testo.endsWith("€")).toBe(true);
  });
  it("taglia comunque un testo senza a capo", () => {
    expect(testoPerAnalisi("x".repeat(30000)).testo.length).toBe(MAX_CARATTERI_ANALISI);
  });
});

describe("PDF inviato all'AI per classificare", () => {
  it("manda l'originale se ha poche pagine", async () => {
    const bytes = await pdfDi(3);
    const r = await primePagine(bytes, PDFDocument);
    expect(r.bytes).toBe(bytes);
    expect(r).toMatchObject({ pagine: 3, totali: 3 });
  });
  it("manda solo le prime pagine di un PDF lungo", async () => {
    const bytes = await pdfDi(40);
    const r = await primePagine(bytes, PDFDocument);
    expect(r).toMatchObject({ pagine: MAX_PAGINE_ANALISI, totali: 40 });
    const ridotto = await PDFDocument.load(r.bytes);
    expect(ridotto.getPageCount()).toBe(MAX_PAGINE_ANALISI);
    expect(r.bytes.length).toBeLessThan(bytes.length);
  });
  it("se il PDF non si legge manda l'originale", async () => {
    const rotto = new TextEncoder().encode("non è un pdf");
    const r = await primePagine(rotto, PDFDocument);
    expect(r).toEqual({ bytes: rotto, pagine: null, totali: null });
  });
  it("avvisa l'AI quando riceve solo una parte", () => {
    expect(notaParziale(false, null)).toBe("");
    expect(notaParziale(false, { pagine: 3, totali: 3 })).toBe("");
    expect(notaParziale(true, { pagine: 6, totali: 40 })).toBe("Del testo ricevi solo l'inizio: il documento continua. Del PDF ricevi solo le prime 6 pagine su 40.");
  });
});

describe("OneDrive: niente nuova analisi AI se il contenuto non cambia", () => {
  it("usa l'hash del contenuto, poi il cTag", () => {
    expect(improntaContenuto({ cTag: "c1", file: { hashes: { quickXorHash: "Q1" } } })).toBe("q:Q1");
    expect(improntaContenuto({ file: { hashes: { sha1Hash: "S" } } })).toBe("s1:S");
    expect(improntaContenuto({ cTag: "c1", file: {} })).toBe("c:c1");
    expect(improntaContenuto({ file: null })).toBeNull();
  });
  it("file rinominato o spostato: stesso contenuto già analizzato, nessuna chiamata", () => {
    expect(serveAnalisi("q:Q1", { status: "done", payload: { documentoId: "d", contenuto: "q:Q1" } })).toBe(false);
    expect(serveAnalisi("q:Q1", { status: "pending", payload: { documentoId: "d", contenuto: "q:Q1" } })).toBe(false);
  });
  it("contenuto cambiato, primo arrivo, errore precedente o impronta assente: si analizza come prima", () => {
    expect(serveAnalisi("q:Q2", { status: "done", payload: { contenuto: "q:Q1" } })).toBe(true);
    expect(serveAnalisi("q:Q1", undefined)).toBe(true);
    expect(serveAnalisi("q:Q1", { status: "error", payload: { contenuto: "q:Q1" } })).toBe(true);
    expect(serveAnalisi(null, { status: "done", payload: { contenuto: "q:Q1" } })).toBe(true);
    expect(serveAnalisi("q:Q1", { status: "done", payload: { documentoId: "d" } })).toBe(true);
  });
  it("versione precedente ripristinata: si rianalizza, l'ultima analisi era su un altro contenuto", () => {
    expect(serveAnalisi("q:A", { status: "done", payload: { contenuto: "q:B" } })).toBe(true);
  });
});
