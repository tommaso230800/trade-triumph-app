import { describe, expect, it } from "vitest";
import type { RigaProdottoZuegg } from "@/lib/datiImport";
import {
  classificaRighe,
  nomiQuasiUguali,
  nuoviProdotti,
  pezziRiga,
  prezzoPezzo,
  type ProdottoEsistente,
} from "@/lib/importProdottiZuegg";

// Codici e prezzi INVENTATI: il listino vero non sta mai nel codice.
const r = (riga: number, codice: string, nome: string, marchio: "Zuegg" | "Skipper", formato: string, categoria: string, prezzoCartone: number): RigaProdottoZuegg =>
  ({ riga, codice, nome, marchio, formato, categoria, prezzoCartone });
const RIGHE: RigaProdottoZuegg[] = [
  r(2, "P001", "ZU 200ml bar ACE", "Zuegg", "200ml", "Bar", 12.36),
  r(3, "P002", "ZU 200ml bar Pesca", "Zuegg", "200ml", "Bar", 12.36),
  r(4, "P003", "SK BAR 200ml Pesca SZA", "Skipper", "200ml", "Bar", 8.85),
  r(5, "P004", "SK 3x200ml ACE", "Skipper", "3x200ml", "Brik", 1.2),
  r(6, "P005", "SK 24x200ml ACE", "Skipper", "24x200ml", "Brik", 9),
  r(7, "001", "ZU 320g Albicocche", "Zuegg", "320g", "Confetture", 18),
  r(8, "002", "ZU 330g Albicocche", "Zuegg", "330g", "Confetture", 19),
];
const COPPIE_NON_DOPPIONI = [["P002", "P003"], ["P004", "P005"], ["001", "002"], ["P001", "P002"]];

const AZ = "az-zuegg";
let n = 0;
const prod = (p: Partial<ProdottoEsistente>): ProdottoEsistente => ({
  id: `p${++n}`, nome: "", codice: null, formato: null, brand_id: null,
  pezzi_per_cartone: 1, prezzo_listino: 0, deleted_at: null, ...p,
});
const riga = (codice: string) => RIGHE.find((x) => x.codice === codice)!;

describe("righe del file", () => {
  it("pezzi per cartone solo per i formati indicati dall'agente", () => {
    expect(pezziRiga(riga("P001"))).toBe(24); // 200ml bar
    expect(pezziRiga(riga("P004"))).toBe(3); // 3x200ml
    expect(pezziRiga(riga("P005"))).toBe(24); // 24x200ml
    expect(pezziRiga(riga("001"))).toBeNull(); // confettura 320g: non noto
    expect(pezziRiga(riga("001"), { "Confetture · 320g": 12 })).toBe(12);
  });

  it("listino a pezzo dal prezzo cartone", () => {
    expect(prezzoPezzo(12.36, 24)).toBe(0.515);
    expect(prezzoPezzo(8.85, 24)).toBe(0.3688);
  });
});

describe("classificazione A/B/C", () => {
  it("catalogo vuoto: nuove importabili dove i pezzi sono noti, le altre in attesa", () => {
    const x = classificaRighe(RIGHE, [], [], { aziendaId: AZ });
    expect([x.A.length, x.B.length, x.C.length, x.senzaPezzi.length, x.daDecidere.length]).toEqual([0, 0, 5, 2, 0]);
    expect(x.C.every((c) => c.pezzi && c.prezzo && c.prezzo > 0)).toBe(true);
    expect(x.senzaPezzi.every((c) => c.pezzi === null && c.prezzo === null)).toBe(true);
  });

  it("A: codice già presente (anche senza zeri iniziali) o in prodotti_alias", () => {
    const esistenti = [prod({ codice: "1", nome: "Albicocche" }), prod({ codice: "p001", nome: "Ace" })];
    const alias = [{ prodotto_id: esistenti[0].id, codice_fornitore: "P002" }];
    const x = classificaRighe(RIGHE, esistenti, alias, { aziendaId: AZ });
    expect(x.A.map((a) => a.riga.codice).sort()).toEqual(["001", "P001", "P002"]);
    expect(x.A.find((a) => a.riga.codice === "P002")!.via).toBe("alias");
  });

  it("nel cestino non conta come presente, ma si segnala", () => {
    const x = classificaRighe([riga("001")], [prod({ codice: "001", deleted_at: "2026-12-02" })], [], { aziendaId: AZ });
    expect(x.A).toHaveLength(0);
    expect(x.nelCestino).toHaveLength(1);
    expect(x.senzaPezzi).toHaveLength(1);
  });

  it("B: prodotto senza codice con lo stesso nome (o quasi) riceve codice e campi vuoti", () => {
    const p = prod({ nome: "zu 200 ml BAR ace", pezzi_per_cartone: 24, prezzo_listino: 0 });
    const brands = [{ id: "b-zu", name: "ZUEGG", azienda_id: AZ }, { id: "b-other", name: "Zuegg", azienda_id: null }];
    const x = classificaRighe([riga("P001")], [p], [], { aziendaId: AZ, brands });
    expect(x.B).toHaveLength(1);
    expect(x.B[0].aggiorna).toEqual({ codice: "P001", formato: "200ml", brand_id: "b-zu", prezzo_listino: 0.515 });
  });

  it("B: non sovrascrive campi già compilati e non tocca il listino se i pezzi non coincidono", () => {
    const p = prod({ nome: "ZU 200ml bar ACE", formato: "200 ml", brand_id: "x", pezzi_per_cartone: 1, prezzo_listino: 0 });
    const x = classificaRighe([riga("P001")], [p], [], { aziendaId: AZ });
    expect(x.B[0].aggiorna).toEqual({ codice: "P001" });
  });

  it("nomi simili ma prodotti diversi non si abbinano mai tra loro", () => {
    for (const [a, b] of COPPIE_NON_DOPPIONI) {
      expect(nomiQuasiUguali(riga(a).nome, riga(b).nome)).toBe(false);
      // un prodotto senza codice col nome di una non viene abbinato all'altra
      const x = classificaRighe([riga(b)], [prod({ nome: riga(a).nome })], [], { aziendaId: AZ });
      expect(x.B).toHaveLength(0);
    }
  });

  it("Zuegg e Skipper con lo stesso gusto restano diversi", () => {
    expect(nomiQuasiUguali("ZU 200ml bar Pesca", "SK BAR 200ml Pesca SZA")).toBe(false);
    expect(nomiQuasiUguali("ZU 200ml bar Pesca", "SK 200ml bar Pesca")).toBe(false);
    expect(nomiQuasiUguali("Zuegg 200ml bar Pesca", "ZU 200ml bar Pesca")).toBe(true);
  });

  it("quasi uguale: una lettera in una parola lunga, mai nei numeri o nei gusti corti", () => {
    expect(nomiQuasiUguali("ZU 320g Albicocche", "ZU 320g Albicoche")).toBe(true);
    expect(nomiQuasiUguali("ZU 320g Albicocche", "ZU 330g Albicocche")).toBe(false);
    expect(nomiQuasiUguali("ZU 200ml bar Pera", "ZU 200ml bar Pesca")).toBe(false);
    expect(nomiQuasiUguali("ZU 200ml Pesca Mango", "ZU 200ml bar Pesca")).toBe(false);
  });

  it("abbinamenti non univoci vanno decisi a mano", () => {
    const x = classificaRighe([riga("P001")], [prod({ nome: "ZU 200ml bar ACE" }), prod({ nome: "zu 200ml bar ace" })], [], { aziendaId: AZ });
    expect(x.B).toHaveLength(0);
    expect(x.daDecidere).toHaveLength(1);
    expect(x.daDecidere[0].candidati).toHaveLength(2);
  });

  it("doppioni già presenti: stesso codice normalizzato o stesso nome", () => {
    const x = classificaRighe([], [
      prod({ codice: "001", nome: "A" }), prod({ codice: "1", nome: "B" }),
      prod({ nome: "Pesca 1L" }), prod({ nome: "pesca  1l" }),
      prod({ codice: "X1", nome: "Unico", deleted_at: "2026-01-01" }), prod({ codice: "X1", nome: "Unico 2" }),
    ], [], { aziendaId: AZ });
    expect(x.doppioniCodice).toHaveLength(1);
    expect(x.doppioniNome).toHaveLength(1);
  });

  it("si può rilanciare: dopo l'import tutte le righe importate sono A e non si inserisce nulla", () => {
    const brands = [{ id: "b-sk", name: "Skipper", azienda_id: null }];
    const primo = classificaRighe(RIGHE, [], [], { aziendaId: AZ, brands });
    const inseriti = nuoviProdotti(primo, brands, AZ).map((p) => prod({ ...p }));
    expect(inseriti).toHaveLength(5);
    expect(inseriti.filter((p) => p.brand_id === "b-sk")).toHaveLength(3);
    expect(inseriti.some((p) => p.pezzi_per_cartone === 1)).toBe(false);
    const secondo = classificaRighe(RIGHE, inseriti, [], { aziendaId: AZ, brands });
    expect(nuoviProdotti(secondo, brands, AZ)).toHaveLength(0);
    expect(secondo.A).toHaveLength(5);
    expect(secondo.senzaPezzi).toHaveLength(2);
  });
});
