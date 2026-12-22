// Conteggi "Da gestire" della Dashboard: stesse regole della pagina Ordini
// (anno in corso, esclusi annullati e stand-by), nessuna nuova formula.
import { isAwaitingVerification } from "@/lib/orderVerification";
import { mancataConsegna, statoEmail, type RiepilogoEmail } from "@/lib/statiEmail";

export type OrdinePerConteggi = { id: string; status: string; verificato_conferma?: boolean | null; data_ordine?: string | null; created_at: string };

export type ConteggiDaGestire = {
  /** Ordini attivi dell'anno (base dei conteggi). */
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
