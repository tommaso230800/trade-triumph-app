/**
 * Report Statistiche — motore di impaginazione PDF (jsPDF, tutto vettoriale).
 *
 * Testo selezionabile con font incorporato (AMG Report Sans: DM Sans con cifre
 * tabulari), A4 verticale e orizzontale nello stesso documento, testata e piè
 * di pagina su ogni pagina, indice cliccabile e segnalibri, tabelle con
 * intestazione ripetuta, righe "segue" e nessuna intestazione orfana.
 */

import jsPDF from "jspdf";
import { formatEuro, formatNumber } from "@/lib/format";
import type { Stato, Variazione } from "../calcolo";

export type Rgb = [number, number, number];
const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** Palette del report (unica fonte dei colori). */
export const C = {
  navy: hex("#10233F"),
  blu: hex("#21466F"),
  accento: hex("#3478C7"),
  testo: hex("#253247"),
  secondario: hex("#667085"),
  chiaro: hex("#F2F5F9"),
  linea: hex("#DCE3EC"),
  precedente: hex("#A3B4C9"),
  verde: hex("#087A55"),
  rosso: hex("#C0393E"),
  ambra: hex("#B7791F"),
  bianco: [255, 255, 255] as Rgb,
};

/** Tinta chiara di un colore (per i fondi dei badge). */
export const tinta = (c: Rgb, quanto = 0.88): Rgb => c.map((v) => Math.round(v + (255 - v) * quanto)) as Rgb;

export type Orientamento = "portrait" | "landscape";
export type Peso = "normale" | "semi" | "bold" | "display";

export interface Immagine { dati: string; formato: "PNG" | "JPEG"; larghezza: number; altezza: number }

export interface FontReport { regular: string; semibold: string; bold: string; display: string }

export interface MetaPagina {
  orientamento: Orientamento;
  sezione: string;
  /** Logo e nome della mandante da mostrare nella testata. */
  azienda?: { nome: string; logo: Immagine | null } | null;
  /** Pagina di copertina: niente testata. */
  copertina?: boolean;
}

export interface VoceIndice { titolo: string; livello: number; pagina: number; segnalibro: boolean }

export const MARGINE = 14;
const ALTO = 24;
const BASSO = 16;

export class Documento {
  pdf: jsPDF;
  y = ALTO;
  meta: MetaPagina[] = [];
  indice: VoceIndice[] = [];
  /** Valori non finiti incontrati durante la formattazione (non devono esistere). */
  anomalie: string[] = [];
  private famiglia = "helvetica";
  private famigliaSemi = "helvetica";
  private famigliaDisplay = "helvetica";
  fontIncorporato = false;

  constructor(private opz: { titolo: string; sottotitolo: string; loghi: { amg: Immagine | null } ; font: FontReport | null }) {
    this.pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true, putOnlyUsedFonts: true });
    this.pdf.setProperties({ title: opz.titolo, subject: opz.sottotitolo, author: "Agenzia Mazzi Group", creator: "AMG CRM", keywords: "report commerciale, statistiche" });
    if (opz.font) {
      try {
        const p = this.pdf;
        p.addFileToVFS("AMGReportSans-Regular.ttf", opz.font.regular);
        p.addFont("AMGReportSans-Regular.ttf", "AMG", "normal");
        p.addFileToVFS("AMGReportSans-Bold.ttf", opz.font.bold);
        p.addFont("AMGReportSans-Bold.ttf", "AMG", "bold");
        p.addFileToVFS("AMGReportSans-SemiBold.ttf", opz.font.semibold);
        p.addFont("AMGReportSans-SemiBold.ttf", "AMGSemi", "normal");
        p.addFileToVFS("AMGReportDisplay-Bold.ttf", opz.font.display);
        p.addFont("AMGReportDisplay-Bold.ttf", "AMGDisplay", "normal");
        p.setFont("AMG", "normal");
        this.famiglia = "AMG";
        this.famigliaSemi = "AMGSemi";
        this.famigliaDisplay = "AMGDisplay";
        this.fontIncorporato = true;
      } catch {
        this.famiglia = this.famigliaSemi = this.famigliaDisplay = "helvetica";
      }
    }
    // La prima pagina esiste già: la registriamo come copertina.
    this.meta.push({ orientamento: "portrait", sezione: "", copertina: true });
  }

  get pagina() { return this.pdf.getNumberOfPages(); }
  get larghezzaPagina() { return this.pdf.internal.pageSize.getWidth(); }
  get altezzaPagina() { return this.pdf.internal.pageSize.getHeight(); }
  get x0() { return MARGINE; }
  get x1() { return this.larghezzaPagina - MARGINE; }
  get larghezza() { return this.x1 - this.x0; }
  get fondo() { return this.altezzaPagina - BASSO; }
  get metaCorrente() { return this.meta[this.pagina - 1]; }

  nuovaPagina(meta: Omit<MetaPagina, "orientamento"> & { orientamento?: Orientamento }) {
    const o = meta.orientamento ?? this.metaCorrente.orientamento;
    this.pdf.addPage("a4", o);
    this.meta.push({ ...meta, orientamento: o });
    this.y = ALTO + 2;
  }

  /** Nuova pagina con la stessa sezione/orientamento (continuazione). */
  continua() {
    const m = this.metaCorrente;
    this.nuovaPagina({ ...m, copertina: false });
  }

  /** Garantisce `h` mm liberi; altrimenti va a capo pagina. Restituisce true se ha cambiato pagina. */
  spazio(h: number): boolean {
    if (this.y + h > this.fondo) { this.continua(); return true; }
    return false;
  }

  font(peso: Peso = "normale", size = 9, colore: Rgb = C.testo) {
    if (peso === "semi") this.pdf.setFont(this.famigliaSemi, "normal");
    else if (peso === "display") this.pdf.setFont(this.famigliaDisplay, this.famigliaDisplay === "helvetica" ? "bold" : "normal");
    else this.pdf.setFont(this.famiglia, peso === "bold" ? "bold" : "normal");
    this.pdf.setFontSize(size);
    this.pdf.setTextColor(colore[0], colore[1], colore[2]);
  }

  larghezzaTesto(s: string) { return this.pdf.getTextWidth(s); }

  /** Va a capo entro `w` mm; le parole troppo lunghe vengono spezzate, mai tagliate. */
  aCapo(s: string, w: number): string[] {
    return (this.pdf.splitTextToSize(s ?? "", Math.max(4, w)) as string[]).filter((r, i, a) => r !== "" || a.length === 1);
  }

  testo(s: string | string[], x: number, y: number, opz: { align?: "left" | "right" | "center"; maxW?: number } = {}) {
    this.pdf.text(s, x, y, { align: opz.align ?? "left", baseline: "alphabetic", ...(opz.maxW ? { maxWidth: opz.maxW } : {}) });
  }

  riempi(c: Rgb) { this.pdf.setFillColor(c[0], c[1], c[2]); }
  traccia(c: Rgb, w = 0.2) { this.pdf.setDrawColor(c[0], c[1], c[2]); this.pdf.setLineWidth(w); }
  rett(x: number, y: number, w: number, h: number, fondo: Rgb, raggio = 0) {
    this.riempi(fondo);
    if (raggio > 0) this.pdf.roundedRect(x, y, w, h, raggio, raggio, "F");
    else this.pdf.rect(x, y, w, h, "F");
  }
  linea(x1: number, y1: number, x2: number, y2: number, c: Rgb = C.linea, w = 0.2) { this.traccia(c, w); this.pdf.line(x1, y1, x2, y2); }

  immagine(img: Immagine, x: number, y: number, maxW: number, maxH: number, align: "left" | "right" | "center" = "left", alias?: string) {
    const r = Math.min(maxW / img.larghezza, maxH / img.altezza);
    const w = img.larghezza * r, h = img.altezza * r;
    const xx = align === "right" ? x + maxW - w : align === "center" ? x + (maxW - w) / 2 : x;
    this.pdf.addImage(img.dati, img.formato, xx, y + (maxH - h) / 2, w, h, alias, "FAST");
    return { w, h };
  }

  /** Voce dell'indice/segnalibri per la pagina corrente. */
  segna(titolo: string, livello = 0, inIndice = true) {
    this.indice.push({ titolo, livello, pagina: this.pagina, segnalibro: true });
    if (!inIndice) this.indice[this.indice.length - 1].livello = livello + 10;
  }

  /** Titolo di sezione grande. */
  titoloSezione(titolo: string, nota?: string) {
    this.spazio(22);
    this.font("display", 16, C.navy);
    this.testo(titolo, this.x0, this.y + 6);
    this.y += 9;
    if (nota) {
      this.font("normale", 9, C.secondario);
      const r = this.aCapo(nota, this.larghezza);
      this.testo(r, this.x0, this.y + 3.5);
      this.y += r.length * 4 + 1;
    }
    this.riempi(C.accento);
    this.pdf.rect(this.x0, this.y + 1, 16, 0.8, "F");
    this.y += 6;
  }

  /** Sottotitolo di blocco. */
  sottotitolo(titolo: string, nota?: string, minimoDopo = 30) {
    this.y += 3;
    this.spazio(12 + minimoDopo);
    this.font("semi", 11, C.navy);
    this.testo(titolo, this.x0, this.y + 4);
    if (nota) {
      this.font("normale", 8, C.secondario);
      this.testo(nota, this.x1, this.y + 4, { align: "right" });
    }
    this.y += 8;
  }

  paragrafo(s: string, opz: { size?: number; colore?: Rgb; rientro?: number; puntato?: boolean } = {}) {
    const size = opz.size ?? 9.5;
    const rientro = opz.rientro ?? 0;
    this.font("normale", size, opz.colore ?? C.testo);
    const pref = opz.puntato ? 4 : 0;
    const righe = this.aCapo(s, this.larghezza - rientro - pref);
    const hRiga = size * 0.42;
    this.spazio(righe.length * hRiga + 2);
    if (opz.puntato) { this.riempi(C.accento); this.pdf.circle(this.x0 + rientro + 1.2, this.y + hRiga - 1.2, 0.6, "F"); }
    this.testo(righe, this.x0 + rientro + pref, this.y + hRiga);
    this.y += righe.length * hRiga + 1.6;
  }

  // ─── Formattazione (mai NaN o Infinity) ────────────────────────────────────

  private finito(v: number, dove: string) {
    if (!Number.isFinite(v)) { this.anomalie.push(dove); return false; }
    return true;
  }
  euro(v: number) { return this.finito(v, "importo") ? formatEuro(v) : "N/D"; }
  euroIntero(v: number) { return this.finito(v, "importo") ? formatEuro(v, 0) : "N/D"; }
  numero(v: number, dec = 0) { return this.finito(v, "numero") ? formatNumber(v, Number.isInteger(v) ? 0 : dec) : "N/D"; }
  intero(v: number) { return this.finito(v, "numero") ? formatNumber(v, 0) : "N/D"; }
  pct(v: number, dec = 1) { return this.finito(v, "percentuale") ? `${formatNumber(v, dec)}%` : "N/D"; }

  /** Variazione percentuale con le regole del report: NUOVO, -100%, –. */
  varPct(v: Variazione): { t: string; c: Rgb } {
    switch (v.tipo) {
      case "nd": return { t: "N/D", c: C.secondario };
      case "nessuno": return { t: "–", c: C.secondario };
      case "nuovo": return { t: "NUOVO", c: C.accento };
      case "perso": return { t: "-100%", c: C.rosso };
      default: {
        if (!this.finito(v.pct, "variazione")) return { t: "N/D", c: C.secondario };
        const s = formatNumber(v.pct, 1);
        const zero = /^-?0,0$/.test(s);
        return { t: zero ? "0,0%" : `${v.pct > 0 ? "+" : ""}${s}%`, c: zero ? C.secondario : v.pct > 0 ? C.verde : C.rosso };
      }
    }
  }
  /** Differenza in euro con segno. */
  varEuro(v: Variazione): { t: string; c: Rgb } {
    if (v.tipo === "nd") return { t: "N/D", c: C.secondario };
    if (v.tipo === "nessuno") return { t: "–", c: C.secondario };
    const d = v.diff;
    if (!this.finito(d, "differenza")) return { t: "N/D", c: C.secondario };
    if (Math.abs(d) < 0.005) return { t: formatEuro(0), c: C.secondario };
    return { t: `${d > 0 ? "+" : "-"}${formatEuro(Math.abs(d))}`, c: d > 0 ? C.verde : C.rosso };
  }
  varNumero(v: Variazione): { t: string; c: Rgb } {
    if (v.tipo === "nd") return { t: "N/D", c: C.secondario };
    if (v.tipo === "nessuno") return { t: "–", c: C.secondario };
    const d = v.diff;
    if (Math.abs(d) < 1e-9) return { t: "0", c: C.secondario };
    return { t: `${d > 0 ? "+" : "-"}${formatNumber(Math.abs(d), Number.isInteger(d) ? 0 : 1)}`, c: d > 0 ? C.verde : C.rosso };
  }

  // ─── Badge di stato ────────────────────────────────────────────────────────

  static coloreStato(s: Stato): Rgb {
    return s === "NUOVO" ? C.accento : s === "IN CRESCITA" ? C.verde : s === "IN CALO" ? C.rosso : s === "NON RIORDINATO" ? C.ambra : C.secondario;
  }

  badge(testo: string, colore: Rgb, x: number, yBase: number, align: "left" | "right" | "center" = "left", size = 6.5) {
    this.font("bold", size, colore);
    const w = this.larghezzaTesto(testo) + 2.4;
    const h = size * 0.42 + 1.4;
    const xx = align === "right" ? x - w : align === "center" ? x - w / 2 : x;
    this.rett(xx, yBase - h + 1.05, w, h, tinta(colore, 0.86), 0.9);
    this.testo(testo, xx + 1.2, yBase);
    return w;
  }

  // ─── Testata, piè di pagina, indice ────────────────────────────────────────

  /** Disegna testate e piè di pagina su tutte le pagine (dopo l'impaginazione). */
  finalizza() {
    const tot = this.pagina;
    for (let i = 1; i <= tot; i++) {
      this.pdf.setPage(i);
      const m = this.meta[i - 1];
      const W = this.pdf.internal.pageSize.getWidth();
      const H = this.pdf.internal.pageSize.getHeight();
      if (!m.copertina) {
        // Testata: logo AMG a sinistra, mandante a destra, sezione al centro.
        if (this.opz.loghi.amg) this.immagine(this.opz.loghi.amg, MARGINE, 7, 26, 8, "left", "logo-amg");
        else { this.font("bold", 9, C.navy); this.testo("AMG · Agenzia Mazzi Group", MARGINE, 12.5); }
        if (m.azienda) {
          if (m.azienda.logo) this.immagine(m.azienda.logo, W - MARGINE - 34, 7, 34, 8, "right", `logo-${m.azienda.nome}`);
          else {
            // Il nome non deve invadere la sezione al centro: prima si riduce il
            // carattere, poi (solo se ancora non entra) si accorcia con "…".
            this.font("normale", 7.5, C.secondario);
            const spazio = W / 2 - MARGINE - this.larghezzaTesto(m.sezione) / 2 - 4;
            let size = 9;
            this.font("semi", size, C.navy);
            while (size > 7 && this.larghezzaTesto(m.azienda.nome) > spazio) this.font("semi", (size -= 0.5), C.navy);
            let nome = m.azienda.nome;
            while (nome.length > 4 && this.larghezzaTesto(nome) > spazio) nome = `${nome.slice(0, -2).trimEnd()}…`;
            this.testo(nome, W - MARGINE, 12.5, { align: "right" });
          }
        }
        this.font("normale", 7.5, C.secondario);
        this.testo(m.sezione, W / 2, 12.5, { align: "center" });
        this.linea(MARGINE, 17.5, W - MARGINE, 17.5, C.linea, 0.25);
      }
      // Piè di pagina.
      this.linea(MARGINE, H - 12, W - MARGINE, H - 12, C.linea, 0.25);
      this.font("semi", 7, C.secondario);
      this.testo("Documento riservato – Uso commerciale", MARGINE, H - 8.2);
      this.testo(`Pagina ${i}/${tot}`, W - MARGINE, H - 8.2, { align: "right" });
      this.font("normale", 6.5, C.secondario);
      this.testo(this.aCapo(`${this.opz.titolo} · ${this.opz.sottotitolo}`, W - 2 * MARGINE - 30)[0], MARGINE, H - 5);
    }
  }

  /** Scrive l'indice cliccabile nelle pagine riservate e aggiunge i segnalibri. */
  scriviIndice(primaPagina: number, pagineRiservate: number) {
    const voci = this.indice.filter((v) => v.livello < 10);
    let pag = primaPagina;
    this.pdf.setPage(pag);
    let y = ALTO + 2;
    const W = this.pdf.internal.pageSize.getWidth();
    this.font("display", 16, C.navy);
    this.testo("Indice", MARGINE, y + 6);
    y += 14;
    for (const v of voci) {
      if (y > this.altezzaPagina - BASSO - 6) {
        if (pag - primaPagina + 1 >= pagineRiservate) break;
        pag++;
        this.pdf.setPage(pag);
        y = ALTO + 2;
      }
      const rientro = v.livello * 6;
      const size = v.livello === 0 ? 10 : 9;
      this.font(v.livello === 0 ? "semi" : "normale", size, v.livello === 0 ? C.navy : C.testo);
      const nr = String(v.pagina);
      const larg = W - 2 * MARGINE - rientro - 14;
      const titolo = this.aCapo(v.titolo, larg)[0];
      this.testo(titolo, MARGINE + rientro, y);
      this.testo(nr, W - MARGINE, y, { align: "right" });
      // Puntini di guida.
      const xa = MARGINE + rientro + this.larghezzaTesto(titolo) + 2;
      const xb = W - MARGINE - this.larghezzaTesto(nr) - 2;
      if (xb > xa) { this.traccia(C.linea, 0.3); this.pdf.setLineDashPattern([0.3, 1.2], 0); this.pdf.line(xa, y - 0.6, xb, y - 0.6); this.pdf.setLineDashPattern([], 0); }
      this.pdf.link(MARGINE, y - 4, W - 2 * MARGINE, 5.5, { pageNumber: v.pagina });
      y += v.livello === 0 ? 7 : 5.6;
    }
    // Segnalibri (struttura del documento nel lettore PDF).
    const outline = (this.pdf as unknown as { outline: { add: (p: unknown, t: string, o: { pageNumber: number }) => unknown } }).outline;
    const genitori: unknown[] = [null];
    for (const v of this.indice) {
      const liv = v.livello % 10;
      const padre = genitori[liv] ?? null;
      const nodo = outline.add(padre, v.titolo, { pageNumber: v.pagina });
      genitori[liv + 1] = nodo;
      genitori.length = liv + 2;
    }
  }
}
