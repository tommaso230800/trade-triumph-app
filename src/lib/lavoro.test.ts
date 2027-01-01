import { describe, it, expect } from "vitest";
import {
  add,
  articoli,
  attribuisci,
  confronto,
  consegneDaChiudere,
  cronologia,
  fascia,
  logistica,
  propostaMail,
  type Row,
} from "./lavoro";
import { azioniOggi } from "./oggi";
import type { Ordine } from "@/hooks/useOrdini";
const o = {
  id: "o",
  status: "in_attesa",
  codice: "AMG",
  data_ordine: "2026-12-26",
  cliente_id: "c",
  azienda_id: "a",
  totale: 90,
} as Ordine;
const day = "2027-01-01";
const rows: Row[] = [
  {
    ordine_id: "o",
    prodotto_id: "p",
    quantita_cartoni: 5,
    quantita_pezzi: 0,
    pezzi_per_cartone: 6,
    prezzo_unitario: 4,
    sc1: 25,
  },
  {
    ordine_id: "o",
    prodotto_id: "p",
    quantita_cartoni: 1,
    quantita_pezzi: 0,
    pezzi_per_cartone: 6,
    is_omaggio: true,
  },
];
const sales = cronologia([o], day);
describe("Strumenti di lavoro", () => {
  it("continua il controllo a gennaio senza inventare attività da ripartizioni storiche", () => {
    const items = azioniOggi(
      day,
      [
        { ...o, stato_consegna: "parziale", verificato_conferma: true },
        { ...o, id: "fake", note: "Storico 2025 ricostruito", stato_consegna: "problema" },
      ],
      {},
      [],
      [],
      [],
    );
    expect(items.map((x) => x.link)).toEqual(["/lavoro/consegne?ordine=o"]);
  });
  it("raccoglie molte consegne passate in una voce e non chiede conferme per gli ordini del portale", () => {
    const passata = { ...o, status: "completato", data_consegna_prevista: "2026-12-20", aziende: { nome: "Prova" } } as Ordine;
    const quattro = ["1", "2", "3", "4"].map((id) => ({ ...passata, id, note: "[Import storico] Ordine n. " + id }));
    expect(azioniOggi(day, quattro, {}, [], [], [])).toMatchObject([
      { titolo: "4 consegne da verificare", dettaglio: "Prova 4", link: "/lavoro/consegne?stato=urgenti" },
    ]);
    expect(azioniOggi(day, quattro.slice(1), {}, [], [], [])).toHaveLength(3);
    const conProblema = [...quattro, { ...passata, id: "5", stato_consegna: "problema", note: "[Import storico]" }] as Ordine[];
    expect(azioniOggi(day, conProblema, {}, [], [], []).map((x) => x.link)).toContain("/lavoro/consegne?ordine=5");
  });
  it("chiude insieme solo le consegne passate senza dubbi", () => {
    const c = (id: string, x: Partial<Ordine> = {}) => ({ ...o, id, data_consegna_prevista: "2026-11-10", ...x }) as Ordine;
    const r = consegneDaChiudere(
      [
        c("ok"),
        c("transito", { stato_consegna: "in_consegna" }),
        c("recente", { data_consegna_prevista: "2026-12-30" }),
        c("fatta", { stato_consegna: "consegnata" }),
        c("datata", { data_consegna_effettiva: "2026-11-11" }),
        c("problema", { stato_consegna: "problema" }),
        c("parziale", { stato_consegna: "parziale" }),
        c("meta", { note: "[Import storico] Ordine n. 1 · Parzialmente spedito: alcune righe potrebbero mancare" }),
        c("senza", { data_consegna_prevista: null }),
        c("annullato", { status: "annullato" }),
      ],
      "2026-12-02",
    );
    expect(r.pronte.map((x) => x.id)).toEqual(["ok", "transito"]);
    expect(r.daGuardare.map((x) => x.id)).toEqual(["meta"]);
  });
  it("mantiene solo la cronologia commerciale documentata", () => {
    expect(
      cronologia(
        [
          o,
          { ...o, status: "annullato" },
          { ...o, status: "stand_by" },
          { ...o, note: "Storico 2025 ricostruito" },
          { ...o, data_ordine: null },
          { ...o, data_ordine: "2027-01-03" },
        ],
        day,
      ),
    ).toEqual(sales);
  });
  it("ripartisce il netto tra pagati e omaggi della stessa referenza", () => {
    expect(articoli(sales, rows)[0]).toMatchObject({ qty: 36, price: 2.5, ct: 5, gratis: 1, eur: 90 });
  });
  it("esclude il prezzo se manca la confezione storica", () => {
    expect(articoli(sales, [{ ...rows[0], pezzi_per_cartone: null }])[0].price).toBeNull();
  });
  it("non conta due volte lo stesso ordine se vi sono due visite vicine", () => {
    const v = { c: "c", id: "v", d: "2026-12-26" };
    const links = attribuisci(
      [{ ...v, id: "first", d: "2026-12-25" }, v, { ...v, a: "altra", id: "z" }],
      [sales[0], { ...sales[0], id: "later", d: add(v.d, 30) }, { ...sales[0], id: "late", d: add(v.d, 31) }],
    );
    expect([...links.keys()]).toEqual(["v"]);
    expect(links.get("v").map((x) => x.id)).toEqual(["o", "later"]);
  });
  it("allinea le finestre senza leggere oltre la data corrente", () => {
    const x = articoli(sales, rows)[0],
      r = confronto(
        [x, { ...x, d: "2026-12-27" }, { ...x, c: "z", d: "2026-12-29" }],
        "2026-12-25",
        "2026-12-26",
        day,
      );
    expect(r.prima.da).toBe("2026-12-23");
    expect(r.dopo.a).toBe("2026-12-28");
    expect(r.repeat).toBe(1);
    expect(r.nuovi).toBe(1);
    expect(confronto([x], "2026-12-25", "2027-01-09", day).dopo).toBeNull();
  });
  it("confronta puntualità solo a date verificabili", () => {
    const x = {
      ...o,
      data_consegna_prevista: "2026-12-28",
      stato_consegna: "consegnata",
      data_consegna_effettiva: "2026-12-29",
    };
    expect(logistica([x, { ...o, stato_consegna: "parziale" }, o])).toMatchObject({
      n: 1,
      lead: 3,
      partial: 1,
      onTime: 0,
      confirm: null,
    });
  });
  it("estrae una proposta da mail e ignora date impossibili", () => {
    expect(propostaMail("DHL tracking: 764ABB2 consegna prevista il 2/1/2027")).toEqual({
      info: "DHL · Tracking 764ABB2",
      date: "2027-01-02",
    });
    expect(propostaMail("consegna 31/02/2027").date).toBe("");
  });
  it("seleziona una sola finestra PFA", () => {
    expect([91, 90, 60, 30, 15, 0, -1].map((n) => fascia(add(day, n), day))).toEqual([
      undefined,
      90,
      60,
      30,
      15,
      15,
      undefined,
    ]);
  });
});
