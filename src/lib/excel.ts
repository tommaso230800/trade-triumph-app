import type { WorkBook, WorkSheet, CellObject } from "xlsx";

/**
 * Formato unico dei file Excel: un foglio per argomento, numeri e date come
 * valori veri (non testo), formato italiano, filtri sull'intestazione e totali
 * con SUBTOTALE, che seguono il filtro scelto in Excel.
 * I valori mancanti restano "N/D": mai trasformati in zero.
 */
export type TipoColonna = "testo" | "euro" | "intero" | "percento" | "data";
export type Valore = string | number | null | undefined;
export interface ColonnaExcel { titolo: string; tipo?: TipoColonna; larghezza?: number; totale?: boolean }
export interface FoglioExcel { nome: string; intestazione?: string[]; colonne: ColonnaExcel[]; righe: Valore[][] }

const FORMATO: Record<TipoColonna, string | undefined> = {
  testo: undefined,
  euro: '#,##0.00\\ "€"',
  intero: "#,##0",
  percento: "0.0%",
  data: "dd/mm/yyyy",
};

/** "2026-03-07…" → numero seriale di Excel, senza passare dal fuso orario. */
export function serialeExcel(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86_400_000 + 25_569 : null;
}

function cella(v: Valore, tipo: TipoColonna): CellObject {
  if (v == null || v === "" || (typeof v === "number" && !Number.isFinite(v))) return { t: "s", v: "N/D" };
  if (tipo === "data") {
    const s = serialeExcel(String(v));
    return s == null ? { t: "s", v: "N/D" } : { t: "n", v: s, z: FORMATO.data };
  }
  // Precisione piena (2 decimali solo a vista): arrotondando ogni cella il totale perderebbe centesimi.
  // Le percentuali arrivano come 12,5 e in Excel valgono 0,125.
  if (typeof v === "number") return { t: "n", v: tipo === "percento" ? v / 100 : tipo === "euro" ? Math.round(v * 1e6) / 1e6 : v, z: FORMATO[tipo] };
  return { t: "s", v };
}

/** Nome foglio valido: massimo 31 caratteri, senza i simboli vietati. */
export const nomeFoglio = (n: string) => n.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31) || "Foglio";

export async function creaExcel(fogli: FoglioExcel[]): Promise<{ wb: WorkBook; blob: Blob }> {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  for (const f of fogli) {
    const ws: WorkSheet = {};
    const metti = (r: number, c: number, x: CellObject) => { ws[XLSX.utils.encode_cell({ r, c })] = x; };
    let r = 0;
    for (const t of f.intestazione ?? []) metti(r++, 0, { t: "s", v: t });
    if (f.intestazione?.length) r++;
    const testa = r;
    f.colonne.forEach((c, i) => metti(testa, i, { t: "s", v: c.titolo }));
    f.righe.forEach((riga, k) => f.colonne.forEach((c, i) => metti(testa + 1 + k, i, cella(riga[i], c.tipo ?? "testo"))));
    const ultima = testa + f.righe.length;
    let fine = ultima;
    if (f.righe.length > 0) {
      ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: testa, c: 0 }, e: { r: ultima, c: f.colonne.length - 1 } }) };
      if (f.colonne.some((c) => c.totale)) {
        // Riga vuota prima del totale: resta fuori da filtro e ordinamento.
        fine = ultima + 2;
        metti(fine, 0, { t: "s", v: "Totale" });
        f.colonne.forEach((c, i) => {
          if (!c.totale) return;
          const col = XLSX.utils.encode_col(i);
          const valore = f.righe.reduce((s, riga) => { const x = cella(riga[i], c.tipo ?? "testo"); return s + (x.t === "n" ? (x.v as number) : 0); }, 0);
          metti(fine, i, { t: "n", v: Math.round(valore * 100) / 100, f: `SUBTOTAL(109,${col}${testa + 2}:${col}${ultima + 1})`, z: FORMATO[c.tipo ?? "testo"] });
        });
      }
    }
    ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: fine, c: Math.max(0, f.colonne.length - 1) } });
    ws["!cols"] = f.colonne.map((c) => ({ wch: c.larghezza ?? (c.tipo && c.tipo !== "testo" ? 14 : 28) }));
    XLSX.utils.book_append_sheet(wb, ws, nomeFoglio(f.nome));
  }
  const dati = XLSX.write(wb, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  return { wb, blob: new Blob([dati], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }) };
}
