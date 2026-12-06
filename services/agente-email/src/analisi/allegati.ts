// Lettura degli allegati commerciali: PDF (testo e posizione delle celle),
// Excel (in un thread separato con limiti di tempo e memoria, perché il file
// arriva da fuori), CSV/testo. Un PDF senza testo è una scansione: senza
// lettura OCR/AI configurata resta illeggibile e va verificato a mano.

import { createHash } from "node:crypto";
import { Worker } from "node:worker_threads";
import type { Allegato, Cella } from "../tipi.ts";

export const MAX_ALLEGATO = 15 * 1024 * 1024;

export function sha256(b: Buffer | Uint8Array): string {
  return createHash("sha256").update(b).digest("hex");
}

export function eFoglio(nome: string, mime: string) {
  return /\.(xlsx|xlsm|xls|ods)$/i.test(nome) || /spreadsheet|ms-excel|opendocument\.spreadsheet/.test(mime);
}
export function ePdf(nome: string, mime: string) {
  return /\.pdf$/i.test(nome) || mime === "application/pdf";
}
export function eImmagine(nome: string, mime: string) {
  return /^image\//.test(mime) || /\.(png|jpe?g|webp|heic|tiff?)$/i.test(nome);
}

type Voce = { x: number; y: number; w: number; s: string };

/** Raggruppa le voci di testo per riga (y) e le unisce in celle (spazi tra x). */
export function celleDaVoci(voci: Voce[]): Cella[][] {
  const ordinate = voci.filter((v) => v.s.trim() !== "").sort((a, b) => b.y - a.y || a.x - b.x);
  const righe: Voce[][] = [];
  for (const v of ordinate) {
    const r = righe.find((rr) => Math.abs(rr[0].y - v.y) <= 2.5);
    if (r) r.push(v);
    else righe.push([v]);
  }
  return righe.map((r) => {
    r.sort((a, b) => a.x - b.x);
    const celle: Cella[] = [];
    for (const v of r) {
      const ultima = celle[celle.length - 1];
      if (ultima && v.x - ultima.fine < 5) {
        ultima.testo += (v.x - ultima.fine > 1 ? " " : "") + v.s;
        ultima.fine = Math.max(ultima.fine, v.x + v.w);
      } else celle.push({ x: v.x, fine: v.x + v.w, testo: v.s, y: v.y });
    }
    return celle.map((c) => ({ ...c, testo: c.testo.replace(/\s+/g, " ").trim() }));
  });
}

async function leggiPdf(contenuto: Buffer): Promise<{ righe: Cella[][]; pagine: number }> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(contenuto),
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  }).promise;
  const righe: Cella[][] = [];
  try {
    const pagine = Math.min(doc.numPages, 30);
    for (let n = 1; n <= pagine; n++) {
      const pagina = await doc.getPage(n);
      const tc = await pagina.getTextContent();
      const voci: Voce[] = [];
      // Pagine successive più in basso: le y restano decrescenti lungo tutto il documento.
      const scarto = -(n - 1) * 10_000;
      for (const it of tc.items) {
        if (!("str" in it)) continue;
        voci.push({ x: it.transform[4], y: it.transform[5] + scarto, w: it.width, s: it.str });
      }
      righe.push(...celleDaVoci(voci));
    }
    return { righe, pagine };
  } finally {
    await doc.destroy();
  }
}

function leggiFoglio(contenuto: Buffer): Promise<Cella[][]> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL("./foglio-worker.mjs", import.meta.url), {
      workerData: contenuto,
      resourceLimits: { maxOldGenerationSizeMb: 256 },
    });
    const timer = setTimeout(() => {
      void w.terminate();
      reject(new Error("Lettura Excel troppo lenta"));
    }, 20_000);
    w.once("message", (m: { righe?: string[][]; errore?: string }) => {
      clearTimeout(timer);
      void w.terminate();
      if (m.errore) reject(new Error(m.errore));
      else resolve((m.righe ?? []).map((r) => r.map((t, i) => ({ x: i, fine: i + 1, testo: String(t ?? "").trim() })).filter((c) => c.testo !== "")));
    });
    w.once("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
  });
}

export function testoDaRighe(righe: Cella[][]): string {
  return righe.map((r) => r.map((c) => c.testo).join("  ")).join("\n");
}

export async function leggiAllegato(nome: string, mime: string, contenuto: Buffer): Promise<Allegato> {
  const base: Allegato = {
    nome,
    mime,
    dimensione: contenuto.length,
    sha256: sha256(contenuto),
    contenuto,
    testo: "",
    righe: [],
    leggibile: false,
    motivoIlleggibile: null,
  };
  if (contenuto.length > MAX_ALLEGATO) return { ...base, motivoIlleggibile: "File oltre 15 MB" };
  try {
    if (ePdf(nome, mime)) {
      const { righe, pagine } = await leggiPdf(contenuto);
      const testo = testoDaRighe(righe);
      if (testo.replace(/\s/g, "").length < 30 * Math.max(1, Math.min(pagine, 3)) / 3) {
        return { ...base, righe, testo, motivoIlleggibile: "PDF scansionato (immagine senza testo)" };
      }
      return { ...base, righe, testo, leggibile: true };
    }
    if (eFoglio(nome, mime)) {
      const righe = await leggiFoglio(contenuto);
      return { ...base, righe, testo: testoDaRighe(righe), leggibile: righe.length > 0, motivoIlleggibile: righe.length ? null : "Foglio vuoto" };
    }
    if (/^text\/(csv|plain)/.test(mime) || /\.(csv|txt)$/i.test(nome)) {
      const testo = contenuto.toString("utf8");
      const sep = (testo.match(/;/g)?.length ?? 0) > (testo.match(/,/g)?.length ?? 0) ? ";" : /\t/.test(testo) ? "\t" : ",";
      const righe = testo.split(/\r?\n/).map((l) => l.split(sep).map((t, i) => ({ x: i, fine: i + 1, testo: t.trim() })).filter((c) => c.testo));
      return { ...base, righe, testo, leggibile: true };
    }
    if (eImmagine(nome, mime)) return { ...base, motivoIlleggibile: "Immagine (foto o scansione)" };
    return { ...base, motivoIlleggibile: "Formato non letto" };
  } catch (e) {
    // Mai messaggi tecnici grezzi: cosa è successo e cosa fare.
    const m = (e as Error).message ?? "";
    const motivo = /password/i.test(m) ? "PDF protetto da password"
      : /pdf|xref|structure|stream|trailer/i.test(m) ? "PDF danneggiato o non valido: il bot non riesce ad aprirlo"
      : "File danneggiato o in un formato non riconosciuto";
    return { ...base, motivoIlleggibile: motivo };
  }
}

/** Allegati che non sono documenti commerciali: loghi, firme, inviti calendario. */
export function eAllegatoDiServizio(nome: string, mime: string, dimensione: number): boolean {
  if (/\.(ics|vcf|p7s|asc|sig)$/i.test(nome) || /calendar|pkcs7|pgp-signature/.test(mime)) return true;
  if (eImmagine(nome, mime) && (dimensione < 40_000 || /^(image\d*|logo|firma|signature|outlook|banner)/i.test(nome))) return true;
  return false;
}
