// Lettura Excel isolata in un thread: il file arriva da una mail esterna.
// I numeri tornano con la virgola decimale, così non si confondono con i
// separatori delle migliaia.
import { parentPort, workerData } from "node:worker_threads";
import * as XLSX from "xlsx";

try {
  const wb = XLSX.read(workerData, { type: "buffer", dense: true, cellFormula: false, cellHTML: false, cellStyles: false, sheetRows: 2000 });
  const righe = [];
  for (const nome of wb.SheetNames.slice(0, 5)) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, raw: true, defval: "", blankrows: false });
    for (const r of rows) {
      righe.push(r.map((v) => (typeof v === "number" ? String(v).replace(".", ",") : String(v ?? ""))));
    }
  }
  parentPort.postMessage({ righe });
} catch (e) {
  parentPort.postMessage({ errore: "Excel non leggibile: " + String(e && e.message ? e.message : e).slice(0, 120) });
}
