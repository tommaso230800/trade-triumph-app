import jsPDF from "jspdf";
import autoTable, { type CellHookData } from "jspdf-autotable";

/**
 * Formato unico dei report PDF di dati (Ordini, Provvigioni, Analisi).
 *
 * Stesse regole dell'app: un dato protagonista in alto, numeri allineati a
 * destra, colore solo per lo stato (verde/ambra/rosso), niente bordi sulle
 * celle, zebratura leggera. Testata e piè di pagina su ogni pagina con il
 * numero di pagina. Solo presentazione: i valori arrivano già calcolati.
 *
 * Caricato solo su richiesta (import dinamico): jsPDF + autotable pesano ~460kB.
 */

/** Colori di stato; "spento" = valore che non conta (es. ordine annullato). */
export type Tono = "positivo" | "attenzione" | "negativo" | "neutro" | "spento";
type Rgb = [number, number, number];

const AGENZIA = "Agenzia Mazzi Group";
const INCHIOSTRO: Rgb = [17, 24, 39];
const SECONDARIO: Rgb = [107, 114, 128];
const LINEA: Rgb = [229, 231, 235];
const ZEBRA: Rgb = [249, 250, 251];
const ACCENTO: Rgb = [37, 99, 235];
const TONI: Record<Tono, Rgb> = {
  positivo: [21, 128, 61],
  attenzione: [180, 83, 9],
  negativo: [185, 28, 28],
  neutro: INCHIOSTRO,
  spento: SECONDARIO,
};

const MARGINE = 14;
/** Spazio riservato alla testata delle pagine successive alla prima. */
const ALTO = 20;
const BASSO = 16;

export type Report = {
  doc: jsPDF;
  y: number;
  titolo: string;
  larghezza: number;
};

const pad2 = (n: number) => String(n).padStart(2, "0");
export const dataOraIt = (d = new Date()) => `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
/** "2026-03-07" → "07/03/2026" (senza fuso: la data resta quella scritta). */
export const dataIt = (iso?: string | null) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "N/D";
};
/** Nome file: "Titolo_2026-12-10.pdf", solo caratteri sicuri. */
export const nomeFile = (base: string, d = new Date()) =>
  `${base.replace(/[^A-Za-z0-9À-ÿ_-]+/g, "_").replace(/_+/g, "_")}_${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}.pdf`;

const colore = (doc: jsPDF, c: Rgb) => doc.setTextColor(c[0], c[1], c[2]);

/** Nuovo report: titolo e sottotitolo (periodo, filtri) in cima alla prima pagina. */
export function nuovoReport(opz: { titolo: string; sottotitolo?: string; orizzontale?: boolean; logo?: { dati: string; formato: "PNG" | "JPEG"; larghezza: number; altezza: number } | null }): Report {
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: opz.orizzontale ? "landscape" : "portrait", compress: true });
  doc.setProperties({ title: opz.titolo, author: AGENZIA, creator: AGENZIA });
  const larghezza = doc.internal.pageSize.getWidth() - 2 * MARGINE;
  let y = MARGINE + 2;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  colore(doc, SECONDARIO);
  if (opz.logo && opz.logo.larghezza > 0) {
    // Proporzioni originali: altezza fissa, larghezza di conseguenza.
    const h = 12;
    doc.addImage(opz.logo.dati, opz.logo.formato, MARGINE, y - 5, (h * opz.logo.larghezza) / opz.logo.altezza, h);
  } else doc.text(AGENZIA.toUpperCase(), MARGINE, y);
  doc.text(`Generato il ${dataOraIt()}`, MARGINE + larghezza, y, { align: "right" });
  y += opz.logo ? 16 : 9;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  colore(doc, INCHIOSTRO);
  doc.text(opz.titolo, MARGINE, y);
  y += 6;
  if (opz.sottotitolo) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    colore(doc, SECONDARIO);
    const righe = doc.splitTextToSize(opz.sottotitolo, larghezza) as string[];
    doc.text(righe, MARGINE, y);
    y += righe.length * 4.5;
  }
  // Unico tocco di accento: una riga sottile sotto la testata.
  doc.setDrawColor(ACCENTO[0], ACCENTO[1], ACCENTO[2]);
  doc.setLineWidth(0.6);
  doc.line(MARGINE, y + 1, MARGINE + 18, y + 1);
  return { doc, y: y + 8, titolo: opz.titolo, larghezza };
}

function spazio(r: Report, h: number) {
  const fine = r.doc.internal.pageSize.getHeight() - BASSO;
  if (r.y + h > fine) {
    r.doc.addPage();
    r.y = ALTO + 4;
  }
}

export type Voce = { etichetta: string; valore: string; nota?: string; tono?: Tono };

/** Riga di numeri chiave: il primo è il protagonista (più grande). Fino a 4 per riga. */
export function riepilogo(r: Report, voci: Voce[], opz: { protagonista?: boolean } = {}) {
  const { doc } = r;
  const perRiga = Math.min(4, voci.length);
  const w = r.larghezza / perRiga;
  for (let i = 0; i < voci.length; i += perRiga) {
    spazio(r, 20);
    voci.slice(i, i + perRiga).forEach((v, j) => {
      const x = MARGINE + j * w;
      const grande = opz.protagonista !== false && i === 0 && j === 0;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      colore(doc, SECONDARIO);
      doc.text(v.etichetta, x, r.y);
      doc.setFont("helvetica", "bold");
      let size = grande ? 20 : 14;
      doc.setFontSize(size);
      while (size > 9 && doc.getTextWidth(v.valore) > w - 4) doc.setFontSize(--size);
      colore(doc, TONI[v.tono ?? "neutro"]);
      doc.text(v.valore, x, r.y + (grande ? 8 : 6.5));
      if (v.nota) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        colore(doc, SECONDARIO);
        doc.text(doc.splitTextToSize(v.nota, w - 4) as string[], x, r.y + (grande ? 12.5 : 11));
      }
    });
    r.y += 18;
  }
  r.y += 2;
}

/** Titolo di sezione. */
export function sezione(r: Report, titolo: string, nota?: string) {
  spazio(r, 24);
  r.doc.setFont("helvetica", "bold");
  r.doc.setFontSize(11);
  colore(r.doc, INCHIOSTRO);
  r.doc.text(titolo, MARGINE, r.y);
  if (nota) {
    r.doc.setFont("helvetica", "normal");
    r.doc.setFontSize(8);
    colore(r.doc, SECONDARIO);
    r.doc.text(nota, MARGINE + r.larghezza, r.y, { align: "right" });
  }
  r.y += 3;
}

export type Colonna = {
  titolo: string;
  /** Numeri e importi: allineati a destra. */
  numero?: boolean;
  /** Larghezza in mm; senza, la colonna si adatta. */
  larghezza?: number;
  /** Testo secondario (grigio). */
  secondaria?: boolean;
};

/**
 * Tabella con intestazione ripetuta su ogni pagina e totale in fondo.
 * `toni[riga][colonna]`: colore di stato della cella (solo per comunicare uno stato).
 */
export function tabella(r: Report, opz: {
  colonne: Colonna[];
  righe: string[][];
  totale?: string[];
  toni?: (Tono | null)[][];
  vuoto?: string;
}) {
  if (!opz.righe.length) {
    spazio(r, 10);
    r.doc.setFont("helvetica", "normal");
    r.doc.setFontSize(9);
    colore(r.doc, SECONDARIO);
    r.doc.text(opz.vuoto ?? "Nessun dato", MARGINE, r.y + 4);
    r.y += 12;
    return;
  }
  const columnStyles: Record<number, Record<string, unknown>> = {};
  opz.colonne.forEach((c, i) => {
    columnStyles[i] = {
      halign: c.numero ? "right" : "left",
      ...(c.larghezza ? { cellWidth: c.larghezza } : {}),
      ...(c.secondaria ? { textColor: SECONDARIO } : {}),
    };
  });
  autoTable(r.doc, {
    startY: r.y,
    margin: { left: MARGINE, right: MARGINE, top: ALTO + 4, bottom: BASSO + 2 },
    theme: "plain",
    head: [opz.colonne.map((c) => c.titolo)],
    body: opz.righe,
    foot: opz.totale ? [opz.totale] : undefined,
    showHead: "everyPage",
    showFoot: "lastPage",
    rowPageBreak: "avoid",
    styles: { font: "helvetica", fontSize: 8.5, textColor: INCHIOSTRO, cellPadding: { top: 1.3, bottom: 1.3, left: 2, right: 2 }, overflow: "linebreak", valign: "top" },
    headStyles: { fontStyle: "bold", fontSize: 7.5, textColor: SECONDARIO, lineColor: LINEA, lineWidth: { bottom: 0.3 } },
    footStyles: { fontStyle: "bold", textColor: INCHIOSTRO, lineColor: LINEA, lineWidth: { top: 0.3 } },
    alternateRowStyles: { fillColor: ZEBRA },
    columnStyles,
    didParseCell: (d: CellHookData) => {
      if (d.section !== "body" && opz.colonne[d.column.index]?.numero) d.cell.styles.halign = "right";
      const tono = d.section === "body" ? opz.toni?.[d.row.index]?.[d.column.index] : null;
      if (tono) d.cell.styles.textColor = TONI[tono];
    },
  });
  r.y = (r.doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
}

/** Nota a piè di contenuto (fonti, esclusioni). */
export function nota(r: Report, testo: string) {
  const righe = r.doc.splitTextToSize(testo, r.larghezza) as string[];
  spazio(r, righe.length * 3.6 + 2);
  r.doc.setFont("helvetica", "normal");
  r.doc.setFontSize(7.5);
  colore(r.doc, SECONDARIO);
  r.doc.text(righe, MARGINE, r.y);
  r.y += righe.length * 3.6 + 3;
}

/** Testata ridotta dalla seconda pagina e piè di pagina "Pagina x di n" su tutte. */
function impagina(r: Report) {
  const { doc } = r;
  const n = doc.getNumberOfPages();
  const h = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    colore(doc, SECONDARIO);
    if (i > 1) {
      doc.text(`${AGENZIA} · ${r.titolo}`, MARGINE, MARGINE + 2);
      doc.setDrawColor(LINEA[0], LINEA[1], LINEA[2]);
      doc.setLineWidth(0.2);
      doc.line(MARGINE, MARGINE + 4, MARGINE + r.larghezza, MARGINE + 4);
    }
    doc.text(`${r.titolo} · ${dataOraIt()}`, MARGINE, h - 8);
    doc.text(`Pagina ${i} di ${n}`, MARGINE + r.larghezza, h - 8, { align: "right" });
  }
}

/** Impagina e scarica. */
export function salva(r: Report, nome: string) {
  impagina(r);
  r.doc.save(nome);
}

/** Impagina e restituisce il PDF (per test e anteprime). */
export function chiudi(r: Report): ArrayBuffer {
  impagina(r);
  return r.doc.output("arraybuffer");
}
