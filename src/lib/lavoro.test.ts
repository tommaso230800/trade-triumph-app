import { describe, it, expect } from "vitest";
import {
  add,
  articoli,
  attribuisci,
  confronto,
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
