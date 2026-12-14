/**
 * Regole della Modifica ordine, condivise con il nuovo ordine e la proforma.
 *
 * - Confezione: vale quella registrata nella riga alla vendita. Il catalogo
 *   attuale è solo un ripiego per righe storiche senza il dato (segnalato).
 * - Omaggi: valgono sempre zero, anche se nella riga è rimasto un vecchio prezzo.
 * - Accise: fuori dal totale merce, come nel nuovo ordine e nella proforma.
 * - Totale: si ricalcola solo se cambiano righe o sconti; un ordine storico
 *   senza righe analitiche mantiene il totale registrato.
 * - Salvataggio: si inviano solo le righe davvero cambiate.
 */

export interface RigaCalcolo {
  quantita_pezzi: number;
  quantita_cartoni: number;
  pezzi_per_cartone: number;
  prezzo_unitario: number;
  sc1: number;
  sc2: number;
  sc3: number;
  is_omaggio?: boolean | null;
}

/** Confezione da usare per una riga salvata. */
export function confezioneRiga(rigaPpc: number | null | undefined, catalogoPpc: number | null | undefined): { ppc: number; daCatalogo: boolean } {
  const r = Number(rigaPpc);
  if (r > 0) return { ppc: r, daCatalogo: false };
  const c = Number(catalogoPpc);
  return { ppc: c > 0 ? c : 1, daCatalogo: true };
}

export const pezziRiga = (r: Pick<RigaCalcolo, "quantita_pezzi" | "quantita_cartoni" | "pezzi_per_cartone">) =>
  (Number(r.quantita_pezzi) || 0) + (Number(r.quantita_cartoni) || 0) * (Number(r.pezzi_per_cartone) || 0);

/** Netto della riga con sconti a cascata. Omaggio = 0. */
export function subtotaleRiga(r: RigaCalcolo): number {
  if (r.is_omaggio) return 0;
  const lordo = pezziRiga(r) * (Number(r.prezzo_unitario) || 0);
  return lordo * (1 - (Number(r.sc1) || 0) / 100) * (1 - (Number(r.sc2) || 0) / 100) * (1 - (Number(r.sc3) || 0) / 100);
}

export function totaleMerce(righe: RigaCalcolo[], scontoPct: number, scontoMerce: number): number {
  const sub = righe.reduce((s, r) => s + subtotaleRiga(r), 0);
  return Math.max(0, sub * (1 - (Number(scontoPct) || 0) / 100) - (Number(scontoMerce) || 0));
}

/** Pezzi venduti (omaggi esclusi), come in orderTotals. */
export const pezziVenduti = (righe: RigaCalcolo[]) => righe.filter((r) => !r.is_omaggio).reduce((s, r) => s + pezziRiga(r), 0);

export interface RigaModifica extends RigaCalcolo {
  id: string;
  prodotto_id: string;
  isNew?: boolean;
  accisa_pezzo?: number | null;
}

const CAMPI: (keyof RigaCalcolo)[] = ["quantita_pezzi", "quantita_cartoni", "prezzo_unitario", "sc1", "sc2", "sc3"];
const uguale = (a: number, b: number) => Math.abs((Number(a) || 0) - (Number(b) || 0)) < 1e-9;

/** Differenze tra le righe caricate e quelle in modifica. */
export function differenzeRighe(originali: RigaModifica[], correnti: RigaModifica[]) {
  const perId = new Map(originali.map((r) => [r.id, r]));
  const presenti = new Set(correnti.map((r) => r.id));
  const nuove = correnti.filter((r) => r.isNew);
  const aggiornate = correnti.filter((r) => {
    if (r.isNew) return false;
    const o = perId.get(r.id);
    return !!o && CAMPI.some((k) => !uguale(o[k] as number, r[k] as number));
  });
  const rimosse = originali.filter((o) => !presenti.has(o.id)).map((o) => o.id);
  return { nuove, aggiornate, rimosse, cambiate: nuove.length + aggiornate.length + rimosse.length > 0 };
}

/**
 * Totale e pezzi da salvare. `null` = lascia quelli registrati (nessuna riga
 * o sconto cambiato, oppure ordine storico senza righe analitiche).
 */
export function totaleDaSalvare(p: {
  righe: RigaCalcolo[];
  righeCambiate: boolean;
  scontoPct: number;
  scontoMerce: number;
  scontoPctPrima: number;
  scontoMercePrima: number;
}): { totale: number; prodotti: number } | null {
  const scontiCambiati = !uguale(p.scontoPct, p.scontoPctPrima) || !uguale(p.scontoMerce, p.scontoMercePrima);
  if (!p.righeCambiate && !scontiCambiati) return null;
  if (p.righe.length === 0) return null;
  return { totale: totaleMerce(p.righe, p.scontoPct, p.scontoMerce), prodotti: pezziVenduti(p.righe) };
}

/** Righe il cui prodotto appartiene a un'altra azienda (o non è più in catalogo). */
export function righeIncompatibili<T extends { prodotto_id: string }>(righe: T[], aziendaId: string, aziendaDelProdotto: (prodottoId: string) => string | null | undefined): T[] {
  if (!aziendaId) return [];
  return righe.filter((r) => {
    const a = aziendaDelProdotto(r.prodotto_id);
    return a !== aziendaId;
  });
}

export interface DifferenzaPrezzo {
  id: string;
  attuale: number;
  proposto: number;
  motivo: "riservato_nuovo" | "riservato_vecchio";
}

/**
 * Cambio cliente: righe il cui prezzo dipende da condizioni riservate.
 * - il nuovo cliente ha un prezzo riservato diverso → proposto quello;
 * - il prezzo applicato è il riservato del vecchio cliente → proposto il
 *   prezzo che il nuovo cliente avrebbe senza condizioni del vecchio.
 * Nulla viene applicato da solo: decide l'utente.
 */
export function differenzePrezzoCliente(p: {
  righe: { id: string; prodotto_id: string; prezzo_unitario: number; is_omaggio?: boolean | null }[];
  riservatiNuovo: Map<string, number>;
  riservatiVecchio: Map<string, number>;
  prezzoSenzaRiservati: (prodottoId: string) => number | null;
}): DifferenzaPrezzo[] {
  const out: DifferenzaPrezzo[] = [];
  for (const r of p.righe) {
    if (r.is_omaggio) continue;
    const nuovo = p.riservatiNuovo.get(r.prodotto_id);
    if (nuovo != null) {
      if (!uguale(nuovo, r.prezzo_unitario)) out.push({ id: r.id, attuale: r.prezzo_unitario, proposto: nuovo, motivo: "riservato_nuovo" });
      continue;
    }
    const vecchio = p.riservatiVecchio.get(r.prodotto_id);
    if (vecchio != null && uguale(vecchio, r.prezzo_unitario)) {
      const base = p.prezzoSenzaRiservati(r.prodotto_id);
      if (base != null && !uguale(base, r.prezzo_unitario)) out.push({ id: r.id, attuale: r.prezzo_unitario, proposto: base, motivo: "riservato_vecchio" });
    }
  }
  return out;
}
