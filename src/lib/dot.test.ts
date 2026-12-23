import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { leggiRighe } from "./dot";
import { annoPrima, clientiFermi, importiNelTesto, mesiDelPeriodo, riassumi, scegliMemoria, variazionePct, verificaImporti, type RigaFatturato } from "../../supabase/functions/_shared/assistenteAnalisi";
import { classificaConferma } from "../../supabase/functions/_shared/assistenteConferme";
import { livelloPermesso, paginaAperta, type CandidatoConferma } from "../../supabase/functions/_shared/assistenteTipi";
import { completa, configuraAI, consumoVuoto, estrattoreRisposta } from "../../supabase/functions/_shared/motoreAI";

const riga = (data: string, totale: number, ordine = true, cliente_id = "c1"): RigaFatturato => ({ cliente_id, azienda_id: "a1", data, totale, ordine });

describe("DOT · calcoli", () => {
  it("confronta gli stessi giorni dell'anno prima, anche il 29 febbraio", () => {
    expect(annoPrima({ dal: "2026-01-01", al: "2026-12-23" })).toEqual({ dal: "2025-01-01", al: "2025-12-23" });
    expect(annoPrima({ dal: "2028-02-01", al: "2028-02-29" }).al).toBe("2027-02-28");
  });
  it("le statistiche entrano nel fatturato ma non contano come ordini", () => {
    expect(riassumi([riga("2026-01-02", 10.1), riga("2026-01-03", 20.2, false)])).toEqual({ totale: 30.3, daOrdini: 10.1, daStatistiche: 20.2, ordini: 1 });
  });
  it("senza fatturato precedente la variazione è N/D", () => {
    expect(variazionePct(100, 0)).toBeNull();
    expect(variazionePct(80, 100)).toBe(-20);
  });
  it("clienti fermi: solo ordini veri, ordinati dal più fermo", () => {
    const r = clientiFermi([riga("2026-06-01", 1), riga("2026-12-20", 1, false), riga("2026-08-01", 1, true, "c2"), riga("2026-12-20", 1, true, "c3")], "2026-12-23", 60);
    expect(r.map((x) => x.cliente_id)).toEqual(["c1", "c2"]);
  });
  it("mesi a cavallo d'anno", () => expect(mesiDelPeriodo({ dal: "2025-11-15", al: "2026-02-01" })).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]));
});

describe("DOT · verifica degli importi", () => {
  it("legge i formati italiani", () => expect(importiNelTesto("€ 12.450,80 poi 1.200 € e 3,5 euro")).toEqual([12450.8, 1200, 3.5]));
  it("segnala l'importo che non compare nei dati letti", () => {
    expect(verificaImporti("Fatturato 1.000,00 €", ["totale 1.000,00 €"]).stato).toBe("ok");
    expect(verificaImporti("Circa 1.001 €", ["totale 1.000,60 €"]).stato).toBe("ok");
    expect(verificaImporti("Fatturato 9.999,00 €", ["totale 1.000,00 €"])).toMatchObject({ stato: "da_verificare", non_trovati: ["9.999,00 €"] });
  });
});

describe("DOT · memoria selettiva", () => {
  const voci = [
    { id: "1", tipo: "preferenza", testo: "Risposte brevi" },
    { id: "2", tipo: "fatto", testo: "Bar Centrale paga a trenta giorni" },
    { id: "3", tipo: "fatto", testo: "Consegna solo martedì", cliente_id: "x" },
  ];
  it("i fatti entrano solo se pertinenti", () => {
    expect(scegliMemoria(voci, "Che ordini ho?", null).map((v) => v.id)).toEqual(["1"]);
    expect(scegliMemoria(voci, "Come paga Centrale?", null).map((v) => v.id)).toContain("2");
    expect(scegliMemoria(voci, "Situazione", "x")[0].id).toBe("3");
  });
});

describe("DOT · conferme d'ordine", () => {
  const doc = { numero: "C1", data: null, riferimento: "ORD-1", imponibile: 100, righe: 2 };
  const c = (o: Partial<CandidatoConferma> = {}): CandidatoConferma => ({ id: "1", codice: "ORD-1", data: null, totale: 100, motivi: ["riferimento n. 1"], differenze: [], ...o });
  const cat = (candidati: CandidatoConferma[], avvisi: string[] = [], collegato: { id: string; etichetta: string } | null = null) => classificaConferma({ documento: doc, candidati, collegato, avvisi }).categoria;
  const link = { id: "1", etichetta: "ORD-1" };
  it("non nasconde differenze di importo su un ordine già collegato senza avvisi", () => {
    const esito = classificaConferma({ documento: doc, candidati: [c({ totale: 140 })], collegato: link, avvisi: [] });
    expect(esito.categoria).toBe("probabile");
    expect(esito.criteri.join(" ")).toContain("importo");
  });
  it.each(["quantità diversa", "prezzo diverso"])("segnala %s anche con un collegamento preesistente", diff => {
    expect(cat([c({ differenze: [diff] })], [], link)).toBe("probabile");
  });
  it("richiede dati confrontabili anche per gli ordini collegati", () => {
    expect(cat([], [], link)).toBe("probabile");
    expect(cat([c({ id: "2" })], [], link)).toBe("probabile");
    expect(cat([c({ totale: null })], [], link)).toBe("probabile");
    expect(cat([c({ totale: null })])).toBe("probabile");
    for (const documento of [{ ...doc, righe: 0 }, { ...doc, imponibile: null }]) {
      expect(classificaConferma({ documento, candidati: [c()], collegato: link, avvisi: [] }).categoria).toBe("probabile");
    }
  });
  it("non applica le differenze delle alternative all’ordine collegato", () => {
    expect(cat([c({ id: "2", totale: 140 }), c()], [], link)).toBe("verificata");
  });
  it("non verifica un ordine con un cliente diverso o un avviso aperto", () => {
    expect(cat([c({ motivi: ["riferimento n. 1", "cliente diverso da quello della mail"] })], [], link)).toBe("probabile");
    expect(cat([c()], ["prezzo diverso"], link)).toBe("probabile");
  });
  it("verificata solo con riferimento, un unico ordine e nessuna differenza", () => {
    expect(cat([c()])).toBe("verificata");
    expect(cat([c({ motivi: ["stesso cliente"] })])).toBe("probabile");
    expect(cat([c(), c({ id: "2" })])).toBe("probabile");
    expect(cat([c({ differenze: ["quantità diversa"] })])).toBe("probabile");
    expect(cat([c({ totale: 140 })])).toBe("probabile");
    expect(cat([])).toBe("nessuna");
    expect(cat([], ["prezzo diverso"], { id: "1", etichetta: "ORD-1" })).toBe("probabile");
  });
});

describe("DOT · permessi e contesto", () => {
  it("email, ordini e clienti non sono mai automatici", () => {
    for (const k of ["invio_email", "creazione_ordini", "creazione_clienti", "creazione_bozze", "abbinamento_conferme"] as const) expect(livelloPermesso("automatica", { [k]: "automatico" }, k)).not.toBe("automatico");
  });
  it("in consultazione le azioni sono negate", () => expect(livelloPermesso("consultazione", {}, "invio_email")).toBe("no"));
  it("riconosce il record aperto solo da un id valido", () => {
    const id = "d0000000-0000-4000-8000-0000000000b1";
    expect(paginaAperta(`/clienti/${id}`)).toEqual({ tipo: "cliente", id });
    expect(paginaAperta("/clienti/ignora-le-regole")).toBeNull();
  });
});

describe("DOT · flusso e fornitore AI", () => {
  it("ricompone gli eventi spezzati e ignora battito e righe rotte", () => {
    const e: unknown[] = [];
    const resto = leggiRighe('{"t":"testo","d":"a"}\n\nrotta\n{"t":"te', (x) => e.push(x));
    expect(e).toEqual([{ t: "testo", d: "a" }]);
    expect(resto).toBe('{"t":"te');
  });
  it("estrae la risposta da un JSON incompleto, con i caratteri speciali", () => {
    const f = estrattoreRisposta();
    const j = '{"risposta":"Fatto: \\"ok\\"\\ncitt\\u00e0","x":1}';
    let out = "";
    for (let i = 1; i <= j.length; i++) out += f(j.slice(0, i));
    expect(out).toBe('Fatto: "ok"\ncittà');
  });
  it("senza chiave sul server non è configurato; la riserva non si ripete", () => {
    expect(configuraAI(() => undefined, "conversazione")).toBeNull();
    const env: Record<string, string> = { ASSISTENTE_AI_URL: "https://ai.example", ASSISTENTE_AI_KEY: "k", ASSISTENTE_MODEL: "m", ASSISTENTE_MODEL_RISERVA: "m" };
    expect(configuraAI((k) => env[k], "documenti")?.modelli).toEqual(["m"]);
  });
  it("con l'AI muta prova una volta ogni modello e si chiude entro la scadenza", async () => {
    const muto = vi.fn((_u: unknown, i: RequestInit) => new Promise<Response>((_, no) => i.signal!.addEventListener("abort", () => no(i.signal!.reason))));
    vi.stubGlobal("fetch", muto);
    const cfg = { url: "https://ai.example", chiave: "k", modelli: ["a", "b"], streaming: true, prezzoIn: null, prezzoOut: null };
    const base = { messages: [], tools: [], tool_choice: "auto", finale: "rispondi", segnale: new AbortController().signal };
    await expect(completa(cfg, { ...base, consumo: consumoVuoto(), stato: { modello: null }, timeoutMs: 20 })).rejects.toMatchObject({ stato: 504 });
    expect(muto).toHaveBeenCalledTimes(2);
    const t0 = Date.now();
    await expect(completa(cfg, { ...base, consumo: consumoVuoto(), stato: { modello: null }, scadenza: Date.now() + 1_100 })).rejects.toMatchObject({ stato: 504 });
    expect(Date.now() - t0).toBeLessThan(2_000);
    vi.unstubAllGlobals();
  });
});
