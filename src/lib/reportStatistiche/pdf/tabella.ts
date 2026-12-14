/**
 * Tabella del report: intestazione ripetuta a ogni pagina, righe di gruppo
 * (banda scura del cliente, sintesi chiara, linea, subtotale, totale),
 * etichetta "segue" sulle pagine di continuazione e nessuna intestazione
 * orfana (una banda o un gruppo non resta mai da solo in fondo alla pagina).
 * Il testo va a capo: niente viene tagliato.
 */

import { C, Documento, tinta, type Rgb } from "./motore";

export interface Colonna {
  titolo: string;
  /** Larghezza in mm; le colonne senza larghezza si dividono lo spazio restante. */
  w?: number;
  align?: "left" | "right" | "center";
  /** Testo che può andare a capo (di solito la colonna del nome). */
  aCapo?: boolean;
}

export interface Cella {
  t: string;
  colore?: Rgb;
  peso?: "normale" | "semi" | "bold";
  /** Disegnata come badge di stato. */
  badge?: Rgb;
  /** Seconda riga in grigio (es. codice e formato sotto il nome). */
  sotto?: string;
}

export type TipoRiga = "dato" | "banda" | "sintesi" | "gruppo" | "subtotale" | "totale" | "nota";

export interface Riga {
  tipo: TipoRiga;
  celle: (Cella | string)[];
  /** Per banda/gruppo/nota: testo unico su tutta la larghezza. */
  testo?: string;
  /** Testo secondario a destra della banda. */
  destra?: string;
  /** Contesto per l'etichetta "segue" (livello 0 = banda, 1 = gruppo). */
  segue?: { livello: number; testo: string };
  /** Callback dopo il disegno (per registrare gli id esportati, i segnalibri…). */
  disegnata?: (pagina: number) => void;
}

const PAD_X = 1.6;
const SIZE = 9;
const RIGA_H = SIZE * 0.42;

const TESTATE = new Set<TipoRiga>(["banda", "sintesi", "gruppo"]);

const cella = (c: Cella | string): Cella => (typeof c === "string" ? { t: c } : c);

export function larghezzeColonne(doc: Documento, colonne: Colonna[]): number[] {
  const fisse = colonne.reduce((s, c) => s + (c.w ?? 0), 0);
  const libere = colonne.filter((c) => !c.w).length;
  const resto = Math.max(20, doc.larghezza - fisse);
  return colonne.map((c) => c.w ?? resto / Math.max(1, libere));
}

export function tabella(doc: Documento, colonne: Colonna[], righe: Riga[], opz: { zebra?: boolean; vuoto?: string; contestoBase?: string } = {}) {
  const ws = larghezzeColonne(doc, colonne);
  const xs: number[] = [];
  ws.reduce((x, w, i) => { xs[i] = x; return x + w; }, doc.x0);
  const contesto: string[] = [];

  const altezzaIntestazione = () => {
    doc.font("semi", 7.5, C.secondario);
    return Math.max(...colonne.map((c, i) => doc.aCapo(c.titolo, ws[i] - 2 * PAD_X).length)) * 3.2 + 3;
  };
  const intestazione = (segue: boolean) => {
    const parti = [opz.contestoBase, ...contesto].filter(Boolean);
    if (segue && parti.length) {
      const t = `${parti.join(" · ")} (segue)`;
      doc.rett(doc.x0, doc.y, doc.larghezza, 6, C.navy, 0.8);
      doc.font("semi", 8.5, C.bianco);
      doc.testo(doc.aCapo(t, doc.larghezza - 4)[0], doc.x0 + 2, doc.y + 4.2);
      doc.y += 7.5;
    }
    const h = altezzaIntestazione();
    doc.font("semi", 7.5, C.secondario);
    colonne.forEach((c, i) => {
      const r = doc.aCapo(c.titolo, ws[i] - 2 * PAD_X);
      const x = c.align === "right" ? xs[i] + ws[i] - PAD_X : c.align === "center" ? xs[i] + ws[i] / 2 : xs[i] + PAD_X;
      doc.testo(r, x, doc.y + h - 1.6 - (r.length - 1) * 3.2, { align: c.align ?? "left" });
    });
    doc.linea(doc.x0, doc.y + h, doc.x1, doc.y + h, C.navy, 0.3);
    doc.y += h + 0.6;
  };

  const altezzaRiga = (r: Riga): number => {
    if (r.tipo === "banda") return 8;
    if (r.tipo === "gruppo") return 6.4;
    if (r.tipo === "nota") {
      doc.font("normale", 8, C.secondario);
      return doc.aCapo(r.testo ?? "", doc.larghezza - 4).length * 3.6 + 2.4;
    }
    let linee = 1;
    r.celle.forEach((c0, i) => {
      const c = cella(c0);
      if (!colonne[i]) return;
      doc.font(c.peso ?? (r.tipo === "dato" ? "normale" : "semi"), SIZE);
      const n = colonne[i].aCapo ? doc.aCapo(c.t, ws[i] - 2 * PAD_X).length : 1;
      linee = Math.max(linee, n + (c.sotto ? 1 : 0));
    });
    return linee * RIGA_H + (r.tipo === "dato" ? 2.4 : 3);
  };

  if (!righe.length) {
    doc.spazio(10);
    doc.font("normale", 9, C.secondario);
    doc.testo(opz.vuoto ?? "Nessun dato nel periodo.", doc.x0, doc.y + 4);
    doc.y += 9;
    return;
  }

  // Intestazione: almeno intestazione + prima riga (+ la successiva se la prima è un titolo).
  const minimoIniziale = altezzaIntestazione() + righe.slice(0, righe[0].tipo === "banda" || righe[0].tipo === "gruppo" ? 3 : 1).reduce((s, r) => s + altezzaRiga(r), 0);
  doc.spazio(minimoIniziale + 2);
  intestazione(false);
  let zebra = 0;

  righe.forEach((r, idx) => {
    const h = altezzaRiga(r);
    // Niente titoli orfani: banda e gruppo restano con le due righe successive.
    // Le righe di testata (banda, sintesi, gruppo) restano sulla stessa pagina
    // delle testate che le seguono e di almeno due righe di dati.
    let serve = h;
    if (TESTATE.has(r.tipo)) {
      let k = idx + 1, dati = 0;
      while (k < righe.length && dati < 2) {
        const t = righe[k].tipo;
        if (t === "banda" && k > idx) break;
        serve += altezzaRiga(righe[k]);
        if (!TESTATE.has(t)) dati++;
        k++;
      }
    }
    if (doc.y + serve > doc.fondo) {
      doc.continua();
      // Una riga che apre un blocco porta il "segue" solo dei livelli sopra di lei.
      if (r.segue) contesto.length = r.segue.livello;
      intestazione(true);
      zebra = 0;
    }
    if (r.segue) { contesto.length = r.segue.livello; contesto[r.segue.livello] = r.segue.testo; }
    const y = doc.y;
    if (r.tipo === "banda") {
      doc.rett(doc.x0, y + 1, doc.larghezza, 6.6, C.navy, 1);
      doc.font("bold", 9.5, C.bianco);
      const destra = r.destra ?? "";
      doc.font("normale", 8, C.bianco);
      const wd = destra ? doc.larghezzaTesto(destra) + 4 : 0;
      doc.font("bold", 9.5, C.bianco);
      doc.testo(doc.aCapo(r.testo ?? "", doc.larghezza - wd - 6)[0], doc.x0 + 2.4, y + 5.6);
      if (destra) { doc.font("normale", 8, tinta(C.navy, 0.75)); doc.testo(destra, doc.x1 - 2.4, y + 5.6, { align: "right" }); }
      doc.y += h;
      zebra = 0;
    } else if (r.tipo === "gruppo") {
      doc.font("semi", 8.5, C.blu);
      doc.testo(r.testo ?? "", doc.x0 + PAD_X, y + 4.6);
      doc.linea(doc.x0, y + 6, doc.x1, y + 6, C.linea, 0.2);
      doc.y += h;
      zebra = 0;
    } else if (r.tipo === "nota") {
      doc.font("normale", 8, C.secondario);
      doc.testo(doc.aCapo(r.testo ?? "", doc.larghezza - 4), doc.x0 + PAD_X, y + 3.6);
      doc.y += h;
    } else {
      if (r.tipo === "sintesi") doc.rett(doc.x0, y, doc.larghezza, h, C.chiaro);
      else if (r.tipo === "subtotale") { doc.rett(doc.x0, y, doc.larghezza, h, tinta(C.chiaro, 0.3)); doc.linea(doc.x0, y, doc.x1, y, C.linea, 0.2); }
      else if (r.tipo === "totale") { doc.rett(doc.x0, y, doc.larghezza, h, tinta(C.blu, 0.9)); doc.linea(doc.x0, y, doc.x1, y, C.navy, 0.4); }
      else if (opz.zebra !== false && zebra++ % 2 === 1) doc.rett(doc.x0, y, doc.larghezza, h, tinta(C.chiaro, 0.45));
      r.celle.forEach((c0, i) => {
        const c = cella(c0);
        const col = colonne[i];
        if (!col) return;
        const pesoBase = r.tipo === "dato" ? "normale" : "semi";
        const yb = y + RIGA_H + (r.tipo === "dato" ? 0.9 : 1.2);
        const xr = col.align === "right" ? xs[i] + ws[i] - PAD_X : col.align === "center" ? xs[i] + ws[i] / 2 : xs[i] + PAD_X;
        if (c.badge && c.t) { doc.badge(c.t, c.badge, xr, yb, col.align ?? "left"); return; }
        doc.font(c.peso ?? pesoBase, SIZE, c.colore ?? (r.tipo === "totale" ? C.navy : C.testo));
        // Un numero non va mai a capo né invade la colonna accanto: se non entra, si rimpicciolisce.
        const spazio = ws[i] - 2 * PAD_X;
        if (!col.aCapo && doc.larghezzaTesto(c.t) > spazio) {
          doc.font(c.peso ?? pesoBase, Math.max(6.5, (SIZE * spazio) / doc.larghezzaTesto(c.t)), c.colore ?? (r.tipo === "totale" ? C.navy : C.testo));
        }
        const linee = col.aCapo ? doc.aCapo(c.t, spazio) : [c.t];
        doc.testo(linee, xr, yb, { align: col.align ?? "left" });
        if (c.sotto) {
          doc.font("normale", 7.5, C.secondario);
          doc.testo(doc.aCapo(c.sotto, ws[i] - 2 * PAD_X)[0], xr, yb + linee.length * RIGA_H, { align: col.align ?? "left" });
        }
      });
      doc.y += h;
    }
    r.disegnata?.(doc.pagina);
  });
  doc.y += 3;
}
