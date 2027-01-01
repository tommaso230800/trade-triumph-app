// Conteggi "Da gestire" della Dashboard: stesse regole della pagina Ordini
// (esclusi annullati e stand-by), nessuna nuova formula. La base sono gli ultimi
// 12 mesi e non l'anno solare: a gennaio gli ordini di dicembre restano da gestire.
import { isAwaitingVerification } from "@/lib/orderVerification";
import { mancataConsegna, statoEmail, type RiepilogoEmail } from "@/lib/statiEmail";

export type OrdinePerConteggi = { id: string; status: string; verificato_conferma?: boolean | null; data_ordine?: string | null; created_at: string; note?: string | null };

export type ConteggiDaGestire = {
  /** Ordini attivi del periodo (base dei conteggi). */
  attivi: number;
  inAttesa: number;
  daVerificare: number;
  /** null = stati email non disponibili (non si inventano numeri). */
  daInviare: number | null;
  nonConsegnate: number | null;
  confermate: number | null;
};

export function ordiniAttiviAnno<T extends OrdinePerConteggi>(ordini: T[], anno: number): T[] {
  const prefisso = String(anno);
  return ordini.filter((o) => o.status !== "annullato" && o.status !== "stand_by" && (o.data_ordine || o.created_at || "").startsWith(prefisso));
}

/** Primo giorno degli ultimi 12 mesi (YYYY-MM-DD), dal primo del mese. */
export function inizioUltimi12Mesi(oggi: string): string {
  return `${Number(oggi.slice(0, 4)) - 1}${oggi.slice(4, 7)}-01`;
}

/** Ordine vero degli ultimi 12 mesi: fuori le ripartizioni "Storico 2025 ricostruito". */
export function negliUltimi12Mesi(o: Pick<OrdinePerConteggi, "data_ordine" | "created_at" | "note">, oggi: string): boolean {
  return (o.data_ordine || o.created_at || "").slice(0, 10) >= inizioUltimi12Mesi(oggi) && o.note?.trim() !== "Storico 2025 ricostruito";
}

export function ordiniAttiviUltimi12Mesi<T extends OrdinePerConteggi>(ordini: T[], oggi: string): T[] {
  return ordini.filter((o) => o.status !== "annullato" && o.status !== "stand_by" && negliUltimi12Mesi(o, oggi));
}

export function conteggiDaGestire(attivi: OrdinePerConteggi[], esiti?: Record<string, RiepilogoEmail> | null): ConteggiDaGestire {
  const conEsiti = esiti ?? null;
  return {
    attivi: attivi.length,
    inAttesa: attivi.filter(isAwaitingVerification).length,
    daVerificare: attivi.filter((o) => o.status === "completato" && !o.verificato_conferma).length,
    daInviare: conEsiti ? attivi.filter((o) => statoEmail(conEsiti[o.id]) === "daInviare").length : null,
    nonConsegnate: conEsiti ? attivi.filter((o) => mancataConsegna(conEsiti[o.id])).length : null,
    confermate: conEsiti ? attivi.filter((o) => statoEmail(conEsiti[o.id]) === "confermata").length : null,
  };
}
