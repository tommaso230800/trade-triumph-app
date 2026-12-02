/**
 * Ordini creati dalle fatture storiche (su richiesta dell'agente): un ordine
 * per fattura, SENZA righe prodotto, alla data della fattura (la data vera
 * dell'ordine commerciale non è disponibile), stato completato e verificato.
 *
 * - Collegamento: la nota dell'ordine inizia con "Fattura storica n. <numero>".
 *   Una fattura già trasformata in ordine non conta più come fattura storica
 *   (conta l'ordine): mai due volte.
 * - Notifiche: il database non notifica gli ordini con la nota tecnica
 *   NOTA_SENZA_NOTIFICA (funzione ordine_notificabile) e notifica solo su
 *   inserimento o cambio di stato/cancellazione. L'ordine nasce quindi con
 *   quella nota e subito dopo riceve la nota vera: nessuna notifica
 *   "nuovo ordine" a nessun account per questi ordini storici.
 */
import type { FatturaEsterna } from "@/lib/fattureEsterne";
import { centesimi, dataIt } from "@/lib/fattureEsterne";

export const NOTA_SENZA_NOTIFICA = "Storico 2025 ricostruito";
const PREFISSO = "Fattura storica n. ";

export function notaOrdineDaFattura(f: Pick<FatturaEsterna, "numero" | "codice_documento" | "data_documento" | "scadenza" | "pagamento">): string {
  return [
    `${PREFISSO}${f.numero}${f.codice_documento ? ` (${f.codice_documento})` : ""} del ${dataIt(f.data_documento)}`,
    f.scadenza ? `scadenza ${dataIt(f.scadenza)}` : null,
    f.pagamento || null,
    "ordine senza prodotti",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Numero della fattura da cui è nato l'ordine (null se non è un ordine da fattura). */
export function numeroFatturaDaNota(note: string | null | undefined): string | null {
  const m = /^Fattura storica n\. (\S+)/.exec((note ?? "").trim());
  return m ? m[1] : null;
}

export type OrdineDaFattura = {
  cliente_id: string;
  azienda_id: string;
  data_ordine: string;
  data_conferma: string;
  totale: number;
  prodotti: 0;
  sconto: 0;
  sconto_merce: 0;
  status: "completato";
  verificato_conferma: true;
  tipo_pagamento: string;
  note: string;
};

/** Fatture ancora da trasformare in ordine e relativi ordini da creare. */
export function ordiniDaCreare(fatture: FatturaEsterna[], giaConvertite: Set<string>, aziendaId: string): { fattura: FatturaEsterna; ordine: OrdineDaFattura; nota: string }[] {
  return fatture
    .filter((f) => f.azienda_id === aziendaId && f.cliente_id && !giaConvertite.has(f.numero))
    .sort((a, b) => a.data_documento.localeCompare(b.data_documento) || a.numero.localeCompare(b.numero))
    .map((f) => ({
      fattura: f,
      nota: notaOrdineDaFattura(f),
      ordine: {
        cliente_id: f.cliente_id,
        azienda_id: f.azienda_id,
        data_ordine: f.data_documento,
        data_conferma: f.data_documento,
        totale: (centesimi(f.importo) ?? 0) / 100,
        prodotti: 0,
        sconto: 0,
        sconto_merce: 0,
        status: "completato",
        verificato_conferma: true,
        tipo_pagamento: f.pagamento || "Come da fattura",
        note: NOTA_SENZA_NOTIFICA,
      },
    }));
}
