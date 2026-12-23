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

/** Parte comune a Mail e DOT. Solo i dati già presenti nella mail, senza interrogare il CRM. */
type Allegato = {
  nome: string; tipo?: string | null; numero?: string | null; data?: string | null;
  righe?: number; riferimentoAmg?: string | null; riferimentoOrdine?: string | null; imponibile?: number | null;
};
type Suggerimento = Omit<CandidatoConferma, "motivi" | "differenze"> & { motivi?: string[]; differenze?: string[] };
export function preparaConfrontoMail(d: {
  allegati: Allegato[];
  azioni: { stato: string; da_verificare?: string | null; visto?: boolean; candidati?: Suggerimento[] }[];
  collegamenti?: { tipo: string; id: string; etichetta: string }[];
}) {
  const doc = d.allegati.find((x) => ["conferma", "proforma"].includes(x.tipo ?? "")) ?? d.allegati.find((x) => x.numero || x.imponibile != null) ?? null;
  const documento: EsitoConferma["documento"] = { numero: doc?.numero ?? null, data: doc?.data ?? null, riferimento: doc?.riferimentoAmg ?? doc?.riferimentoOrdine ?? null, imponibile: doc?.imponibile ?? null, righe: doc?.righe ?? 0 };
  const candidati = new Map<string, CandidatoConferma>();
  for (const az of d.azioni) {
    for (const c of az.candidati ?? []) {
      const precedente = candidati.get(c.id);
      const differenze = new Set([...(precedente?.differenze ?? []), ...(c.differenze ?? [])]);
      if (precedente?.totale != null && c.totale != null && precedente.totale !== c.totale) {
        differenze.add("Totali diversi per lo stesso ordine");
      }
      candidati.set(c.id, {
        id: c.id, codice: c.codice ?? precedente?.codice ?? null, data: c.data ?? precedente?.data ?? null,
        totale: c.totale ?? precedente?.totale ?? null, prodotti: c.prodotti ?? precedente?.prodotti ?? null,
        motivi: [...new Set([...(precedente?.motivi ?? []), ...(c.motivi ?? [])])], differenze: [...differenze],
      });
    }
  }
  const ordiniCollegati = (d.collegamenti ?? []).filter(c => c.tipo === "ordine");
  const col = ordiniCollegati.length === 1 ? ordiniCollegati[0] : null;
  const avvisi = d.azioni.filter((x) => x.da_verificare && !x.visto && x.stato === "applicata" && (col || x.da_verificare !== "Scegli l'ordine")).map((x) => String(x.da_verificare));
  if (ordiniCollegati.length > 1) avvisi.push("Più ordini collegati a questa mail. Controlla ogni documento.");
  if (d.allegati.filter(x => x.tipo === "conferma").length > 1) avvisi.push("Più conferme allegate. Controlla ogni documento.");
  if (doc?.tipo !== "conferma") avvisi.push("Nessuna conferma identificata con certezza");
  return { doc, documento, candidati, col, avvisi, multiplo: ordiniCollegati.length > 1 };
}
