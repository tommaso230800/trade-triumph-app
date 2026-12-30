import { orderTotals, rowProblems, type TotalsRow } from "./orderTotals";
import { parseDecimalInput as numero } from "@/components/ordini/ordiniShared";

export type RigaSimulabile = TotalsRow & {
  prodotto_id: string;
  prodotto_nome: string;
  prezzo_unitario: string;
  sc1: string;
  sc2: string;
  sc3: string;
  prezzo_baseline: string;
  prezzo_dirty_prompted?: boolean;
};

export function totaleNetto(subtotale: number, sconto: number, abbuono: number) {
  return Math.max(0, subtotale * (1 - sconto / 100) - abbuono);
}

export function creaOmaggio<T extends RigaSimulabile>(r: T, cartoni = 0): T {
  return { ...r, quantita_cartoni: cartoni, quantita_pezzi: 0, prezzo_unitario: "0",
    sc1: "0", sc2: "0", sc3: "0", is_omaggio: true, prezzo_baseline: "0", prezzo_dirty_prompted: true };
}

export function simula<T extends RigaSimulabile>(righe: T[], indice: number, cartoni: string, extra: string,
  sconto: string, abbuono: number, minimo: string, subtotale: (r: T) => number) {
  const partenza = righe[indice];
  if (!partenza || partenza.is_omaggio || ![cartoni,extra,minimo].every(s => /^\d{1,6}$/.test(s))
    || !/^\d{1,3}([.,]\d{1,4})?$/.test(sconto) || numero(sconto)>=100 || abbuono<0) return null;
  const copia = righe.slice();
  copia[indice] = { ...partenza, quantita_cartoni: Number(cartoni) };
  if (Number(extra)) {
    const i = copia.findIndex(r => r.prodotto_id === partenza.prodotto_id && r.is_omaggio);
    if (i < 0) copia.splice(indice+1, 0, creaOmaggio(partenza, Number(extra)));
    else copia[i] = { ...copia[i], quantita_cartoni: copia[i].quantita_cartoni + Number(extra) };
  }
  if (copia.some(r => rowProblems({ ...r, prezzo: numero(r.prezzo_unitario), sc: [r.sc1,r.sc2,r.sc3].map(numero) }).length)) return null;
  const quantita = orderTotals(copia);
  const lordo = copia.reduce((sum,r) => sum + subtotale(r),0);
  const netto = totaleNetto(lordo,numero(sconto),abbuono);
  if (!quantita.completo || !Number.isFinite(netto)) return null;
  return { righe: copia, quantita, netto, mancanti: Math.max(0, Number(minimo)-quantita.cartoni) };
}
