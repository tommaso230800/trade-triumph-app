/**
 * Grafici vettoriali del report (rettangoli e linee jsPDF: nitidi a ogni zoom,
 * testo selezionabile). Un solo asse per grafico, periodo corrente in blu
 * accento, periodo di confronto in grigio-blu di contesto, etichette dirette
 * e legenda sempre presente quando le serie sono due.
 */

import { formatNumber } from "@/lib/format";
import { C, Documento, type Rgb } from "./motore";

/** Passo "rotondo" per la griglia dell'asse. */
export function passoAsse(max: number, tacche = 4): number {
  if (!(max > 0)) return 1;
  const grezzo = max / tacche;
  const p = 10 ** Math.floor(Math.log10(grezzo));
  const r = grezzo / p;
  return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * p;
}

/** Importo compatto per assi ed etichette: 12,5 k€, 1,2 M€. */
export function compatto(v: number, unita = "€"): string {
  const a = Math.abs(v);
  const sp = unita ? ` ${unita}` : "";
  if (a >= 1e6) return `${formatNumber(v / 1e6, 1)} M${unita}`;
  if (a >= 1e4) return `${formatNumber(v / 1e3, 0)} k${unita}`;
  if (a >= 1e3) return `${formatNumber(v / 1e3, 1)} k${unita}`;
  return `${formatNumber(v, 0)}${sp}`;
}

function legenda(doc: Documento, x: number, y: number, voci: { t: string; c: Rgb }[]) {
  let xx = x;
  for (const v of voci) {
    doc.rett(xx, y - 2.3, 3, 2.6, v.c, 0.4);
    doc.font("normale", 7.5, C.testo);
    doc.testo(v.t, xx + 4.2, y);
    xx += 4.2 + doc.larghezzaTesto(v.t) + 6;
  }
}

export interface SerieMensile { etichetta: string; curr: number; prev: number }

/** Barre affiancate mese per mese (periodo e confronto). */
export function barreMensili(doc: Documento, o: { titolo: string; mesi: SerieMensile[]; unita: string; confronto: boolean; etichettaCurr: string; etichettaPrev: string; h?: number }) {
  const h = o.h ?? 62;
  doc.spazio(h + 14);
  const x0 = doc.x0, w = doc.larghezza;
  doc.font("semi", 10, C.navy);
  doc.testo(o.titolo, x0, doc.y + 4);
  if (o.confronto) legenda(doc, x0 + w - 60, doc.y + 4, [{ t: o.etichettaCurr, c: C.accento }, { t: o.etichettaPrev, c: C.precedente }]);
  const top = doc.y + 9;
  const asseX = x0 + 16;
  const pw = w - 16;
  const ph = h - 16;
  const max = Math.max(0, ...o.mesi.map((m) => Math.max(m.curr, o.confronto ? m.prev : 0)));
  const passo = passoAsse(max);
  const scalaMax = Math.max(passo, Math.ceil(max / passo) * passo);
  doc.font("normale", 7, C.secondario);
  for (let v = 0; v <= scalaMax + 1e-9; v += passo) {
    const y = top + ph - (v / scalaMax) * ph;
    doc.linea(asseX, y, x0 + w, y, v === 0 ? C.precedente : C.linea, v === 0 ? 0.3 : 0.15);
    doc.testo(compatto(v, o.unita), asseX - 1.5, y + 1, { align: "right" });
  }
  const n = Math.max(1, o.mesi.length);
  const slot = pw / n;
  const gap = Math.min(1.2, slot * 0.06);
  const bw = o.confronto ? Math.min(7, (slot * 0.72 - gap) / 2) : Math.min(10, slot * 0.6);
  o.mesi.forEach((m, i) => {
    const cx = asseX + slot * i + slot / 2;
    const barra = (v: number, x: number, c: Rgb) => {
      if (!(v > 0)) return;
      const bh = Math.max(0.3, (v / scalaMax) * ph);
      doc.rett(x, top + ph - bh, bw, bh, c, Math.min(0.6, bw / 4));
      doc.rett(x, top + ph - Math.min(bh, 0.7), bw, Math.min(bh, 0.7), c); // base dritta sull'asse
    };
    if (o.confronto) { barra(m.prev, cx - bw - gap / 2, C.precedente); barra(m.curr, cx + gap / 2, C.accento); }
    else barra(m.curr, cx - bw / 2, C.accento);
    doc.font("normale", 7, C.secondario);
    doc.testo(m.etichetta, cx, top + ph + 4, { align: "center" });
  });
  doc.y = top + ph + 9;
}

export interface VoceBarra { etichetta: string; valore: number; prev?: number | null; destra: string }

/** Barre orizzontali con etichetta a sinistra e valore a destra; il confronto è una tacca. */
export function barreOrizzontali(doc: Documento, o: { titolo: string; nota?: string; voci: VoceBarra[]; confronto: boolean; etichettaCurr?: string; etichettaPrev?: string; larghezzaEtichetta?: number; larghezzaValore?: number }) {
  const le = o.larghezzaEtichetta ?? 52;
  const lv = o.larghezzaValore ?? 38;
  const hRiga = 6.2;
  doc.spazio(14 + Math.min(4, o.voci.length) * hRiga);
  doc.font("semi", 10, C.navy);
  doc.testo(o.titolo, doc.x0, doc.y + 4);
  if (o.confronto && o.etichettaCurr) legenda(doc, doc.x1 - 78, doc.y + 4, [{ t: o.etichettaCurr, c: C.accento }, { t: `${o.etichettaPrev} (tacca)`, c: C.navy }]);
  doc.y += 6;
  if (o.nota) { doc.font("normale", 7.5, C.secondario); doc.testo(o.nota, doc.x0, doc.y + 2.5); doc.y += 4; }
  doc.y += 1;
  if (!o.voci.length) { doc.font("normale", 8.5, C.secondario); doc.testo("Nessun dato nel periodo.", doc.x0, doc.y + 4); doc.y += 8; return; }
  const max = Math.max(...o.voci.map((v) => Math.max(v.valore, o.confronto ? v.prev ?? 0 : 0)), 0) || 1;
  const xb = doc.x0 + le + 2;
  const wb = doc.larghezza - le - lv - 4;
  for (const v of o.voci) {
    doc.font("normale", 8, C.testo);
    const righe = doc.aCapo(v.etichetta, le);
    const h = Math.max(hRiga, righe.length * 3.4 + 2.4);
    doc.spazio(h);
    const y = doc.y;
    doc.testo(righe, doc.x0, y + 3.8);
    const bw = (Math.max(0, v.valore) / max) * wb;
    if (bw > 0) doc.rett(xb, y + 1.3, Math.max(0.6, bw), 3.4, C.accento, 0.5);
    if (o.confronto && v.prev != null && v.prev > 0) {
      const px = xb + (v.prev / max) * wb;
      doc.linea(px, y + 0.6, px, y + 5.4, C.navy, 0.5);
    }
    doc.font("semi", 8, C.testo);
    doc.testo(v.destra, doc.x1, y + 3.8, { align: "right" });
    doc.y += h;
  }
  doc.y += 3;
}

export interface VoceContributo { etichetta: string; diff: number; destra: string }

/** Barre divergenti: contributo di ciascuna voce alla variazione totale. */
export function contributi(doc: Documento, o: { titolo: string; nota?: string; voci: VoceContributo[] }) {
  const le = 56, lv = 34, hRiga = 6;
  doc.spazio(16 + Math.min(4, o.voci.length) * hRiga);
  doc.font("semi", 10, C.navy);
  doc.testo(o.titolo, doc.x0, doc.y + 4);
  doc.y += 6;
  if (o.nota) { doc.font("normale", 7.5, C.secondario); doc.testo(o.nota, doc.x0, doc.y + 2.5); doc.y += 4; }
  doc.y += 1;
  if (!o.voci.length) { doc.font("normale", 8.5, C.secondario); doc.testo("Nessuna variazione nel periodo.", doc.x0, doc.y + 4); doc.y += 8; return; }
  const max = Math.max(...o.voci.map((v) => Math.abs(v.diff))) || 1;
  const xb = doc.x0 + le + 2;
  const wb = doc.larghezza - le - lv - 4;
  const centro = xb + wb / 2;
  const yInizio = doc.y;
  for (const v of o.voci) {
    doc.font("normale", 8, C.testo);
    const righe = doc.aCapo(v.etichetta, le);
    const h = Math.max(hRiga, righe.length * 3.4 + 2.2);
    doc.spazio(h);
    const y = doc.y;
    doc.testo(righe, doc.x0, y + 3.8);
    const bw = (Math.abs(v.diff) / max) * (wb / 2);
    const c = v.diff >= 0 ? C.verde : C.rosso;
    if (bw > 0) doc.rett(v.diff >= 0 ? centro : centro - bw, y + 1.3, Math.max(0.6, bw), 3.4, c, 0.5);
    doc.font("semi", 8, c);
    doc.testo(v.destra, doc.x1, y + 3.8, { align: "right" });
    doc.y += h;
  }
  if (doc.y > yInizio) doc.linea(centro, Math.max(yInizio, doc.y - o.voci.length * hRiga - 1), centro, doc.y, C.secondario, 0.25);
  doc.y += 3;
}

export interface Tessera { etichetta: string; valore: string; nota?: string; variazione?: { t: string; c: Rgb }; protagonista?: boolean }

/** Griglia di indicatori (il primo può essere il dato protagonista). */
export function tessere(doc: Documento, voci: Tessera[], colonne = 3) {
  const gap = 3;
  const w = (doc.larghezza - gap * (colonne - 1)) / colonne;
  const h = 21;
  for (let i = 0; i < voci.length; i += colonne) {
    doc.spazio(h + gap);
    voci.slice(i, i + colonne).forEach((v, j) => {
      const x = doc.x0 + j * (w + gap);
      const y = doc.y;
      doc.rett(x, y, w, h, v.protagonista ? C.navy : C.chiaro, 1.6);
      const chiaro = v.protagonista;
      doc.font("normale", 7.5, chiaro ? [200, 212, 228] : C.secondario);
      doc.testo(v.etichetta, x + 3, y + 5);
      let size = v.protagonista ? 15 : 13;
      doc.font("display", size, chiaro ? C.bianco : C.navy);
      while (size > 8 && doc.larghezzaTesto(v.valore) > w - 6) doc.font("display", --size, chiaro ? C.bianco : C.navy);
      doc.testo(v.valore, x + 3, y + 12.4);
      let xn = x + 3;
      if (v.variazione) {
        doc.font("semi", 8, chiaro ? C.bianco : v.variazione.c);
        doc.testo(v.variazione.t, xn, y + 17.6);
        xn += doc.larghezzaTesto(v.variazione.t) + 2;
      }
      if (v.nota) {
        doc.font("normale", 7.5, chiaro ? [200, 212, 228] : C.secondario);
        doc.testo(doc.aCapo(v.nota, x + w - 3 - xn)[0] ?? "", xn, y + 17.6);
      }
    });
    doc.y += h + gap;
  }
  doc.y += 2;
}
