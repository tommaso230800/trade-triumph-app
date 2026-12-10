import type { Ordine } from "@/hooks/useOrdini";
import { formatEuro, formatNumber } from "@/lib/format";
import { ORDINI_EXPORT_STATUS_LABEL } from "./exportOrdiniCsv";
import { STATI_ESCLUSI } from "./metricsEngine";
import { dataIt, nomeFile, nuovoReport, nota, riepilogo, salva, tabella, type Report, type Tono } from "./pdfReport";

// File separato da exportOrdiniCsv.ts e caricato solo su richiesta (import
// dinamico dal chiamante): jsPDF + jspdf-autotable pesano ~460kB, non ha
// senso scaricarli visitando la pagina Ordini se poi non si esporta mai in PDF.

type OrdinePdf = Pick<Ordine, "codice" | "data_ordine" | "totale" | "status" | "verificato_conferma"> & {
  clienti?: { nome?: string | null } | null;
  aziende?: { nome?: string | null } | null;
};

const TONO_STATO: Record<Ordine["status"], Tono> = {
  completato: "positivo",
  spedito: "neutro",
  in_attesa: "attenzione",
  stand_by: "attenzione",
  annullato: "negativo",
};

/** Report "Ordini" (senza scaricarlo): usato dall'esportazione e dai test. */
/** Annullati e stand-by: restano in elenco ma non contano nel valore (come nelle statistiche). */
const fuori = (o: OrdinePdf) => (STATI_ESCLUSI as readonly string[]).includes(o.status);

export function reportOrdini(ordini: OrdinePdf[]): Report {
  const validi = ordini.filter((o) => !fuori(o));
  const valore = Math.round(validi.reduce((s, o) => s + Number(o.totale || 0) * 100, 0)) / 100;
  const date = ordini.map((o) => o.data_ordine ?? "").filter(Boolean).sort();
  const daVerificare = validi.filter((o) => !o.verificato_conferma).length;
  const esclusi = ordini.length - validi.length;

  const r = nuovoReport({
    titolo: "Ordini",
    sottotitolo: [
      `${formatNumber(ordini.length)} ordini selezionati`,
      date.length ? `dal ${dataIt(date[0])} al ${dataIt(date[date.length - 1])}` : null,
    ].filter(Boolean).join(" · "),
    orizzontale: true,
  });
  riepilogo(r, [
    { etichetta: "Valore ordini", valore: formatEuro(valore), nota: esclusi ? `esclusi ${esclusi} annullati o in stand-by` : undefined },
    { etichetta: "Ordini", valore: formatNumber(validi.length) },
    { etichetta: "Ordine medio", valore: validi.length ? formatEuro(valore / validi.length) : "N/D" },
    { etichetta: "Conferma da verificare", valore: formatNumber(daVerificare), tono: daVerificare ? "attenzione" : "positivo" },
  ]);
  tabella(r, {
    colonne: [
      { titolo: "Data", larghezza: 22 },
      { titolo: "Codice", larghezza: 30, secondaria: true },
      { titolo: "Cliente" },
      { titolo: "Azienda", larghezza: 44 },
      { titolo: "Stato", larghezza: 24 },
      { titolo: "Conferma", larghezza: 24 },
      { titolo: "Totale", numero: true, larghezza: 26 },
    ],
    righe: ordini.map((o) => [
      dataIt(o.data_ordine),
      o.codice || "N/D",
      o.clienti?.nome || "N/D",
      o.aziende?.nome || "N/D",
      ORDINI_EXPORT_STATUS_LABEL[o.status] ?? o.status,
      fuori(o) ? "—" : o.verificato_conferma ? "Verificata" : "Da verificare",
      formatEuro(Number(o.totale || 0)),
    ]),
    toni: ordini.map((o) => [null, null, null, null, TONO_STATO[o.status] ?? null, !fuori(o) && !o.verificato_conferma ? "attenzione" : null, fuori(o) ? "spento" : null]),
    totale: ["", "", "Totale (esclusi annullati e stand-by)", "", "", "", formatEuro(valore)],
  });
  if (esclusi) nota(r, "Gli ordini annullati e in stand-by restano nell'elenco ma non entrano nel valore, come nelle statistiche dell'app.");
  return r;
}

export function exportOrdiniToPDF(ordini: Ordine[]) {
  salva(reportOrdini(ordini), nomeFile("Ordini"));
}
