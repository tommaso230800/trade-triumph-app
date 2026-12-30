import { describe, expect, it } from "vitest";
import { azioniOggi, dataRoma, percorso, prossimi } from "./oggi";
import { decodificaEan } from "./lettoreEan";
import { simula, totaleNetto, creaOmaggio, type RigaSimulabile } from "./simulazione";
import { fatturatiContratti } from "./premiContratti";
import type { Evento } from "@/hooks/useEventi";
import type { Ordine } from "@/hooks/useOrdini";
import type { MailRiepilogo } from "./mail";

describe("Oggi", () => {
  const ordine = { id:"a", codice:"ORD1", status:"in_attesa", data_ordine:"2026-12-27", totale:45 } as Ordine;
  const inviata = { status:"sent", respinta:false, confermata:false };
  const mail = { id:"1", ricevuta:"2026-12-29T22:00:00Z", stato:"da_verificare",
    collegamenti:[{tipo:"ordine",id:"a"}], oggetto:"Conferma" } as MailRiepilogo;
  it("una conferma già arrivata non genera anche un sollecito", () => {
    const voci = azioniOggi("2026-12-30",[ordine],{a:inviata},[mail],[],[]);
    expect(voci.map(a => a.link)).toEqual(["/mail?id=1"]);
  });
  it("mostra una sola volta le conferme che passano tra due code", () => {
    const daAbbinare = { ...mail, stato:"da_abbinare" as const, collegamenti:[] };
    expect(azioniOggi("2026-12-30",[],{},[mail,daAbbinare],[],[])).toHaveLength(1);
  });
  it("un rifiuto resta visibile sopra la conferma", () => {
    const voci = azioniOggi("2026-12-30",[ordine],{a:{...inviata,respinta:true}},[mail],[],[]);
    expect(voci).toHaveLength(2);
    expect(voci[0].motivo).toContain("non consegnata");
  });
  it("non propone il reinvio se l'esito è incerto", () => {
    expect(azioniOggi("2026-12-30",[ordine],{a:{...inviata,status:"sending"}},[],[],[])[0].motivo).toContain("Verifica");
  });
  it("esclude le email simulate e non inventa un invio", () => {
    const voci = azioniOggi("2026-12-30",[ordine],{},[{...mail,prova:true}],[],[]);
    expect(voci.map(a => a.motivo)).toEqual(["Verifica lo stato"]);
  });
  it("considera mezzanotte italiana, eventi in corso e appuntamenti senza ora", () => {
    const ora = new Date("2026-12-31T23:15:00Z");
    expect(dataRoma(ora)).toBe("2027-01-01");
    const e = (inizio: string | null, fine?: string) => ({data:"2027-01-01",orario_inizio:inizio,orario_fine:fine} as Evento);
    expect(prossimi([e(null), e("00:05"), e("00:10","00:20")],ora).map(x => x.orario_inizio)).toEqual(["00:10",null]);
  });
  it("rispetta la sequenza del giro senza inviare nominativi", () => {
    const url = new URL(percorso([" A & B ", "C", "D"])!);
    expect(url.searchParams.get("waypoints")).toBe("A & B|C");
    expect(url.searchParams.get("destination")).toBe("D");
    expect(percorso([])).toBeNull();
  });
});

describe("Simulatore e premi", () => {
  const r = { prodotto_id:"a",prodotto_nome:"Test",quantita_cartoni:5,quantita_pezzi:1,pezzi_per_cartone:6,
    sc1:"0",sc2:"0",sc3:"0",prezzo_baseline:"2",prezzo_unitario:"2" };
  const costo = (x:RigaSimulabile) => x.is_omaggio ? 0 : (x.quantita_cartoni*6+x.quantita_pezzi)*2;
  it("applica percentuale e sconto merce nel giusto ordine, mantiene la bozza originale", () => {
    const originale = [r,creaOmaggio(r,1)];
    const s = simula(originale,0,"10","1","10,5",3,"12",costo)!;
    expect(s.netto).toBeCloseTo(122*.895-3);
    expect(s.mancanti).toBe(2);
    expect(s.quantita.omaggioCartoni).toBe(2);
    expect(originale.map(x => x.quantita_cartoni)).toEqual([5,1]);
    expect(s.righe).toHaveLength(2);
    expect(totaleNetto(4,20,7)).toBe(0);
  });
  it("crea l'omaggio separato e a prezzo zero", () => {
    const s = simula([r],0,"5","1","0",0,"0",costo)!;
    expect(s.righe[1]).toMatchObject({ is_omaggio:true, prezzo_unitario:"0", quantita_pezzi:0 });
    expect(s.netto).toBe(62);
  });
  it("blocca valori incoerenti e confezioni mancanti", () => {
    expect(simula([r],0,"-1","0","0",0,"0",costo)).toBeNull();
    expect(simula([r],0,"1","0","100",0,"0",costo)).toBeNull();
    expect(simula([{...r,pezzi_per_cartone:0}],0,"2","0","0",0,"0",costo)).toBeNull();
  });
  it("usa l'anno del contratto e distingue cliente e consorzio omonimi", () => {
    const o = { id:"1",cliente_id:"C",azienda_id:"A",data_ordine:"2025-02-01",totale:300 };
    const f = fatturatiContratti([o,{...o,id:"2",status:"stand_by"},{...o,id:"3",data_ordine:"2026-01-10",totale:40},
      {...o,id:"4",cliente_id:"D"}],[{id:"C",consorzio:"C"},{id:"D",consorzio:"C"}]);
    const c = {anno:2025,azienda_id:"A",cliente_id:"C",consorzio:"C",is_consorzio:false};
    expect(f(c)).toBe(300);
    expect(f({...c,anno:2026})).toBe(40);
    expect(f({...c,is_consorzio:true})).toBe(600);
  });
});

it("EAN-13 legge 4006381333931 e scarta checksum errati", () => {
  const ean = "111"+"3211"+"1123"+"1114"+"1411"+"3121"+"1222"+"11111"+"1411"+"1411"+"1411"+"3112"+"1411"+"2221"+"111";
  const tratti = Array.from(ean, c => Number(c)*4);
  expect(decodificaEan(tratti)).toBe("4006381333931");
  tratti.splice(52,4,8,4,8,8);
  expect(decodificaEan(tratti)).toBeNull();
});
