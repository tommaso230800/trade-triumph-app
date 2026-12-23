// Assistente DOT — categoria dell'abbinamento di una conferma d'ordine.
// Si decide SOLO su criteri controllabili (riferimento, cliente e azienda,
// importo, differenze riga per riga trovate dal servizio mail), mai sulla
// sicurezza dichiarata da un modello.
import type { CandidatoConferma, CategoriaConferma, EsitoConferma } from "./assistenteTipi.ts";

export type DatiConferma = {
  documento: EsitoConferma["documento"];
  candidati: CandidatoConferma[];
  /** Ordine già collegato dal servizio o a mano. */
  collegato: { id: string; etichetta: string } | null;
  /** Avvisi ancora aperti sull'ordine collegato (quantità o prezzi diversi…). */
  avvisi: string[];
};

const RIF = /riferiment|numero ordine|n\. ordine/i;
const euro = (n: number) => `${n.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

/** Differenza di importo fra documento (imponibile) e ordine: oltre 1 centesimo per riga di arrotondamento. */
export function differenzaImporto(doc: EsitoConferma["documento"], c: Pick<CandidatoConferma, "totale">): string | null {
  if (doc.imponibile == null || c.totale == null) return null;
  const d = Math.abs(doc.imponibile - c.totale);
  return d > Math.max(0.05, doc.righe * 0.01) ? `importo: ${euro(doc.imponibile)} nel documento, ${euro(c.totale)} nell'ordine` : null;
}

export function classificaConferma(d: DatiConferma): { categoria: CategoriaConferma; criteri: string[]; candidati: CandidatoConferma[] } {
  const candidati = d.candidati.map((c) => {
    const differenze = new Set(c.differenze);
    const imp = differenzaImporto(d.documento, c);
    if (imp && !c.differenze.some((x) => /importo|totale/i.test(x))) differenze.add(imp);
    for (const motivo of c.motivi) {
      if (/cliente diverso|azienda diversa/i.test(motivo)) differenze.add(motivo);
    }
    return { ...c, differenze: [...differenze] };
  });
  const avvisi = new Set(d.avvisi);
  if (!Number.isFinite(d.documento.imponibile)) avvisi.add("Imponibile del documento non disponibile");
  if (!(d.documento.righe > 0)) avvisi.add("Righe del documento non leggibili");

  // Un collegamento non certifica le quantità, i prezzi o il totale.
  // Confronta solo l'ordine associato, non le eventuali alternative.
  const link = d.collegato;
  if (link) {
    const ordine = candidati.find(c => c.id === link.id);
    if (!ordine) avvisi.add("Confronto con l’ordine collegato non disponibile");
    else {
      if (!Number.isFinite(ordine.totale)) avvisi.add("Totale dell’ordine non disponibile");
      for (const diff of ordine.differenze) avvisi.add(diff);
    }
    const criteri = [`Collegata a ${link.etichetta}`];
    return avvisi.size
      ? { categoria: "probabile", criteri: [...criteri, ...[...avvisi].slice(0, 4)], candidati }
      : { categoria: "verificata", criteri: [...criteri, "Nessuna differenza rilevata"], candidati };
  }
  if (!candidati.length) return { categoria: "nessuna", criteri: ["Nessun ordine compatibile per cliente, azienda, riferimento o data"], candidati };
  if (candidati.length === 1 && !Number.isFinite(candidati[0].totale)) avvisi.add("Totale dell’ordine non disponibile");
  const conRif = candidati.filter((c) => c.motivi.some((m) => RIF.test(m)));
  if (!avvisi.size && conRif.length === 1 && candidati.length === 1 && !conRif[0].differenze.length) {
    return { categoria: "verificata", criteri: [...conRif[0].motivi.slice(0, 3), "Unico ordine compatibile", "Nessuna differenza"], candidati };
  }
  const criteri = [
    ...avvisi,
    candidati.length > 1 ? `${candidati.length} ordini compatibili: scegli quello giusto` : candidati[0].motivi[0] ?? "Un ordine compatibile",
    !conRif.length ? "Il documento non riporta un riferimento che identifichi un solo ordine" : null,
    candidati.length === 1 && candidati[0].differenze.length ? `${candidati[0].differenze.length === 1 ? "1 differenza" : `${candidati[0].differenze.length} differenze`} da controllare` : null,
  ].filter((x): x is string => !!x);
  return { categoria: "probabile", criteri, candidati };
}
