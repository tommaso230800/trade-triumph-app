import { describe, expect, it } from "vitest";
import { COPPIE_NON_DOPPIONI, PRODOTTI_ZUEGG_2026 } from "@/data/prodottiZuegg2026";
import {
  classificaRighe,
  nomiQuasiUguali,
  nuoviProdotti,
  pezziRiga,
  prezzoPezzo,
  type ProdottoEsistente,
} from "@/lib/importProdottiZuegg";
import { normCodiceProdotto } from "@/lib/codiceProdotto";

const AZ = "az-zuegg";
let n = 0;
const prod = (p: Partial<ProdottoEsistente>): ProdottoEsistente => ({
  id: `p${++n}`, nome: "", codice: null, formato: null, brand_id: null,
  pezzi_per_cartone: 1, prezzo_listino: 0, deleted_at: null, ...p,
});
const riga = (codice: string) => PRODOTTI_ZUEGG_2026.find((r) => r.codice === codice)!;

describe("file Prodotti da importare", () => {
  it("115 righe, codici unici anche normalizzati, zeri iniziali conservati", () => {
    expect(PRODOTTI_ZUEGG_2026).toHaveLength(115);
    const codici = PRODOTTI_ZUEGG_2026.map((r) => normCodiceProdotto(r.codice));
    expect(new Set(codici).size).toBe(115);
    expect(riga("054221").codice).toBe("054221");
    expect(PRODOTTI_ZUEGG_2026.filter((r) => r.codice.startsWith("0"))).toHaveLength(20);
  });

  it("pezzi per cartone solo per i formati indicati dall'agente", () => {
    const conPezzi = PRODOTTI_ZUEGG_2026.filter((r) => pezziRiga(r) !== null);
    expect(conPezzi).toHaveLength(75);
    expect(pezziRiga(riga("P0937308"))).toBe(24); // 200ml bar
    expect(pezziRiga(riga("P0879308"))).toBe(3); // 3x200ml
    expect(pezziRiga(riga("P0879208"))).toBe(24); // 24x200ml
    expect(pezziRiga(riga("054221"))).toBeNull(); // confettura 320g: non noto
    expect(pezziRiga(riga("054221"), { "Confetture · 320g": 12 })).toBe(12);
  });

  it("listino a pezzo dal prezzo cartone", () => {
    expect(prezzoPezzo(12.36, 24)).toBe(0.515);
    expect(prezzoPezzo(8.85, 24)).toBe(0.3688);
  });
});

describe("classificazione A/B/C", () => {
  it("catalogo vuoto: 75 nuove importabili, 40 in attesa dei pezzi", () => {
    const r = classificaRighe(PRODOTTI_ZUEGG_2026, [], [], { aziendaId: AZ });
    expect([r.A.length, r.B.length, r.C.length, r.senzaPezzi.length, r.daDecidere.length]).toEqual([0, 0, 75, 40, 0]);
    expect(r.C.every((c) => c.pezzi && c.prezzo && c.prezzo > 0)).toBe(true);
    expect(r.senzaPezzi.every((c) => c.pezzi === null && c.prezzo === null)).toBe(true);
  });

  it("A: codice già presente (anche senza zeri iniziali) o in prodotti_alias", () => {
    const esistenti = [prod({ codice: "54221", nome: "Albicocche" }), prod({ codice: "p0937308", nome: "Ace" })];
    const alias = [{ prodotto_id: esistenti[0].id, codice_fornitore: "P0937312" }];
    const r = classificaRighe(PRODOTTI_ZUEGG_2026, esistenti, alias, { aziendaId: AZ });
    expect(r.A.map((a) => a.riga.codice).sort()).toEqual(["054221", "P0937308", "P0937312"]);
    expect(r.A.find((a) => a.riga.codice === "P0937312")!.via).toBe("alias");
  });

  it("nel cestino non conta come presente, ma si segnala", () => {
    const r = classificaRighe([riga("054221")], [prod({ codice: "054221", deleted_at: "2026-12-02" })], [], { aziendaId: AZ });
    expect(r.A).toHaveLength(0);
    expect(r.nelCestino).toHaveLength(1);
    expect(r.senzaPezzi).toHaveLength(1);
  });

  it("B: prodotto senza codice con lo stesso nome (o quasi) riceve codice e campi vuoti", () => {
    const p = prod({ nome: "zu 200 ml BAR ace", pezzi_per_cartone: 24, prezzo_listino: 0 });
    const brands = [{ id: "b-zu", name: "ZUEGG", azienda_id: AZ }, { id: "b-other", name: "Zuegg", azienda_id: null }];
    const r = classificaRighe([riga("P0937308")], [p], [], { aziendaId: AZ, brands });
    expect(r.B).toHaveLength(1);
    expect(r.B[0].aggiorna).toEqual({ codice: "P0937308", formato: "200ml", brand_id: "b-zu", prezzo_listino: 0.515 });
  });

  it("B: non sovrascrive campi già compilati e non tocca il listino se i pezzi non coincidono", () => {
    const p = prod({ nome: "ZU 200ml bar ACE", formato: "200 ml", brand_id: "x", pezzi_per_cartone: 1, prezzo_listino: 0 });
    const r = classificaRighe([riga("P0937308")], [p], [], { aziendaId: AZ });
    expect(r.B[0].aggiorna).toEqual({ codice: "P0937308" });
  });

  it("le coppie del foglio Controllo doppioni non si abbinano mai tra loro", () => {
    for (const [a, b] of COPPIE_NON_DOPPIONI) {
      expect(nomiQuasiUguali(riga(a).nome, riga(b).nome)).toBe(false);
      // un prodotto senza codice col nome di una non viene abbinato all'altra
      const r = classificaRighe([riga(b)], [prod({ nome: riga(a).nome })], [], { aziendaId: AZ });
      expect(r.B).toHaveLength(0);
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
    const r = classificaRighe([riga("P0937308")], [prod({ nome: "ZU 200ml bar ACE" }), prod({ nome: "zu 200ml bar ace" })], [], { aziendaId: AZ });
    expect(r.B).toHaveLength(0);
    expect(r.daDecidere).toHaveLength(1);
    expect(r.daDecidere[0].candidati).toHaveLength(2);
  });

  it("doppioni già presenti: stesso codice normalizzato o stesso nome", () => {
    const r = classificaRighe([], [
      prod({ codice: "054221", nome: "A" }), prod({ codice: "54221", nome: "B" }),
      prod({ nome: "Pesca 1L" }), prod({ nome: "pesca  1l" }),
      prod({ codice: "X1", nome: "Unico", deleted_at: "2026-01-01" }), prod({ codice: "X1", nome: "Unico 2" }),
    ], [], { aziendaId: AZ });
    expect(r.doppioniCodice).toHaveLength(1);
    expect(r.doppioniNome).toHaveLength(1);
  });

  it("si può rilanciare: dopo l'import tutte le righe importate sono A e non si inserisce nulla", () => {
    const brands = [{ id: "b-sk", name: "Skipper", azienda_id: null }];
    const primo = classificaRighe(PRODOTTI_ZUEGG_2026, [], [], { aziendaId: AZ, brands });
    const inseriti = nuoviProdotti(primo, brands, AZ).map((p) => prod({ ...p }));
    expect(inseriti).toHaveLength(75);
    expect(inseriti.filter((p) => p.brand_id === "b-sk").length).toBeGreaterThan(0);
    expect(inseriti.some((p) => p.pezzi_per_cartone === 1)).toBe(false);
    const secondo = classificaRighe(PRODOTTI_ZUEGG_2026, inseriti, [], { aziendaId: AZ, brands });
    expect(nuoviProdotti(secondo, brands, AZ)).toHaveLength(0);
    expect(secondo.A).toHaveLength(75);
    expect(secondo.senzaPezzi).toHaveLength(40);
  });
});
