import { cashOf, type Commission } from "@/lib/fiscal/engine";

export type ControlloProvvigioni = { id: "senza_importo" | "senza_competenza" | "duplicati" | "previste" | "da_statistiche" | "incassato_oltre"; righe: number; importo: number | null; tono: "attenzione" | "info" };

/**
 * Verifiche di riconciliazione sulle righe provvigione con competenza nel
 * periodo [da, a] (YYYY-MM-DD). Non cambia nessun importo: elenca solo cosa
 * va controllato. Le righe senza competenza sono contate a parte (fuori periodo).
 */
export function controlliProvvigioni(righe: Commission[], da: string, a: string): ControlloProvvigioni[] {
  const nel = (c: Commission) => !!c.competence && c.competence.slice(0, 10) >= da && c.competence.slice(0, 10) <= a;
  const valide = righe.filter((c) => !c.fiscal?.duplicate_of && nel(c));
  const somma = (xs: Commission[]) => xs.reduce((t, c) => t + (c.gross ?? 0), 0);
  const senzaImporto = valide.filter((c) => c.gross == null);
  const previste = valide.filter((c) => c.estimated && c.gross != null);
  const daStatistiche = valide.filter((c) => c.source === "statistica");
  const oltre = valide.filter((c) => c.gross != null && cashOf(c).reduce((t, r) => t + (r.gross_amount || 0), 0) > c.gross + 0.005);
  const out: ControlloProvvigioni[] = [
    { id: "senza_importo", righe: senzaImporto.length, importo: null, tono: "attenzione" },
    { id: "incassato_oltre", righe: oltre.length, importo: oltre.reduce((t, c) => t + cashOf(c).reduce((s, r) => s + (r.gross_amount || 0), 0) - (c.gross ?? 0), 0), tono: "attenzione" },
    { id: "senza_competenza", righe: righe.filter((c) => !c.fiscal?.duplicate_of && !c.competence).length, importo: null, tono: "attenzione" },
    { id: "previste", righe: previste.length, importo: somma(previste), tono: "info" },
    { id: "da_statistiche", righe: daStatistiche.length, importo: somma(daStatistiche), tono: "info" },
    { id: "duplicati", righe: righe.filter((c) => !!c.fiscal?.duplicate_of && nel(c)).length, importo: null, tono: "info" },
  ];
  return out.filter((c) => c.righe > 0);
}

export const TESTI_CONTROLLI: Record<ControlloProvvigioni["id"], string> = {
  senza_importo: "senza importo: manca la percentuale dell'azienda (valgono N/D, non zero)",
  incassato_oltre: "con incassi superiori alla provvigione maturata",
  senza_competenza: "senza data di competenza: escluse da ogni periodo",
  previste: "previste e non ancora documentate da fattura o estratto conto",
  da_statistiche: "stimate sulle statistiche fornite dalle aziende (non sono ordini)",
  duplicati: "segnate come duplicate ed escluse dai totali",
};
