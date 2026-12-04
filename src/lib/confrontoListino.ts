// Confronto tra un listino letto (PDF) e il catalogo dell'azienda.
// Solo calcolo: nessun prezzo cambia senza la scelta esplicita dell'agente.
import { normCodiceProdotto } from "@/lib/codiceProdotto";

/** Chiave anti-doppione: codice normalizzato (come l'indice unico), altrimenti nome + formato. */
export const chiaveProdotto = (codice: string | null | undefined, nome: string | null | undefined, formato: string | null | undefined) => {
  const c = normCodiceProdotto(codice);
  return c ? `c:${c}` : `n:${(nome ?? "").toLowerCase()}|${(formato ?? "").toLowerCase()}`;
};

export type ProdottoCatalogo = { id: string; codice: string | null; nome: string; formato: string | null; prezzo_listino: number | null };
export type RigaListino = { codice: string | null; nome: string; formato: string | null; prezzo_listino: number | null };

export type PrezzoVariato = {
  prodotto_id: string;
  nome: string;
  codice: string | null;
  prima: number;
  dopo: number;
  /** Variazione in percentuale sul prezzo attuale (null se il prezzo attuale è 0). */
  variazione: number | null;
};

export type EsitoConfronto = { variati: PrezzoVariato[]; invariati: number; nuovi: number; senzaPrezzo: number };

const TOLLERANZA = 0.005; // mezzo centesimo: sotto non è una variazione

export function confrontaListino(catalogo: ProdottoCatalogo[], listino: RigaListino[]): EsitoConfronto {
  const perChiave = new Map<string, ProdottoCatalogo>();
  for (const p of catalogo) perChiave.set(chiaveProdotto(p.codice, p.nome, p.formato), p);
  const visti = new Set<string>();
  const out: EsitoConfronto = { variati: [], invariati: 0, nuovi: 0, senzaPrezzo: 0 };
  for (const r of listino) {
    const k = chiaveProdotto(r.codice, r.nome, r.formato);
    if (visti.has(k)) continue;
    visti.add(k);
    const esistente = perChiave.get(k);
    if (!esistente) { out.nuovi++; continue; }
    if (r.prezzo_listino == null || !Number.isFinite(r.prezzo_listino) || r.prezzo_listino <= 0) { out.senzaPrezzo++; continue; }
    const prima = Number(esistente.prezzo_listino ?? 0);
    if (Math.abs(prima - r.prezzo_listino) < TOLLERANZA) { out.invariati++; continue; }
    out.variati.push({
      prodotto_id: esistente.id,
      nome: esistente.nome,
      codice: esistente.codice,
      prima,
      dopo: r.prezzo_listino,
      variazione: prima > 0 ? ((r.prezzo_listino - prima) / prima) * 100 : null,
    });
  }
  out.variati.sort((a, b) => Math.abs(b.variazione ?? 0) - Math.abs(a.variazione ?? 0));
  return out;
}
