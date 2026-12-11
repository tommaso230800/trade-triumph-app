// Quanto si manda all'AI per classificare un documento. Per riconoscere tipo, parti, numero e date
// bastano le prime pagine: il resto costa crediti senza cambiare la classificazione.
// Il testo completo resta comunque salvato nel documento (testo_estratto).
export const MAX_CARATTERI_ANALISI = 24_000;
export const MAX_PAGINE_ANALISI = 6;

/** Inizio del testo, tagliato a fine riga. */
export function testoPerAnalisi(testo: string, max = MAX_CARATTERI_ANALISI): { testo: string; ridotto: boolean } {
  if (testo.length <= max) return { testo, ridotto: false };
  const aCapo = testo.lastIndexOf("\n", max);
  return { testo: testo.slice(0, aCapo > max * 0.8 ? aCapo : max), ridotto: true };
}

type PdfPagina = unknown;
type PdfDoc = {
  isEncrypted: boolean;
  getPageCount(): number;
  copyPages(origine: PdfDoc, indici: number[]): Promise<PdfPagina[]>;
  addPage(pagina: PdfPagina): unknown;
  save(): Promise<Uint8Array>;
};
type PdfLib = { load(bytes: Uint8Array, opzioni?: { ignoreEncryption?: boolean }): Promise<PdfDoc>; create(): Promise<PdfDoc> };

/** Prime pagine di un PDF (pdf-lib passato da fuori). Se il PDF è protetto o non leggibile si usa l'originale. */
export async function primePagine(bytes: Uint8Array, pdf: PdfLib, max = MAX_PAGINE_ANALISI): Promise<{ bytes: Uint8Array; pagine: number | null; totali: number | null }> {
  try {
    const origine = await pdf.load(bytes, { ignoreEncryption: true });
    const totali = origine.getPageCount();
    if (origine.isEncrypted || totali <= max) return { bytes, pagine: totali, totali };
    const ridotto = await pdf.create();
    for (const pagina of await ridotto.copyPages(origine, Array.from({ length: max }, (_, i) => i))) ridotto.addPage(pagina);
    return { bytes: await ridotto.save(), pagine: max, totali };
  } catch {
    return { bytes, pagine: null, totali: null };
  }
}

/** Avviso per l'AI quando riceve solo una parte del documento, così non lo descrive come completo. */
export function notaParziale(testoRidotto: boolean, pdf: { pagine: number | null; totali: number | null } | null): string {
  const note: string[] = [];
  if (testoRidotto) note.push("Del testo ricevi solo l'inizio: il documento continua.");
  if (pdf?.pagine && pdf.totali && pdf.pagine < pdf.totali) note.push(`Del PDF ricevi solo le prime ${pdf.pagine} pagine su ${pdf.totali}.`);
  return note.join(" ");
}
