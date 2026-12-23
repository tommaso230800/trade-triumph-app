// Assistente DOT — calcoli puri sulle righe di fatturato del CRM.
// Fatturato = ordini contabili + voci da statistiche aziende (statisticheEsterne.ts):
// la stessa regola di elenco Clienti, Analisi e scheda azienda.
import type { EsitoVerifica } from "./assistenteTipi.ts";

export type RigaFatturato = { cliente_id: string | null; azienda_id: string | null; data: string; totale: number; ordine: boolean };
export type Periodo = { dal: string; al: string };

const cent = (n: number) => Math.round(n * 100) / 100;

/** Stessi giorni, un anno prima (29 febbraio → 28). */
export function annoPrima({ dal, al }: Periodo): Periodo {
  const sposta = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    const max = new Date(Date.UTC(y - 1, m, 0)).getUTCDate();
    return `${y - 1}-${String(m).padStart(2, "0")}-${String(Math.min(d, max)).padStart(2, "0")}`;
  };
  return { dal: sposta(dal), al: sposta(al) };
}

export const nelPeriodo = (righe: RigaFatturato[], p: Periodo) => righe.filter((r) => r.data >= p.dal && r.data <= p.al);

export function riassumi(righe: RigaFatturato[]) {
  let daOrdini = 0, daStatistiche = 0, ordini = 0;
  for (const r of righe) {
    if (r.ordine) { daOrdini += r.totale; ordini++; } else daStatistiche += r.totale;
  }
  return { totale: cent(daOrdini + daStatistiche), daOrdini: cent(daOrdini), daStatistiche: cent(daStatistiche), ordini };
}

export function perChiave(righe: RigaFatturato[], chiave: (r: RigaFatturato) => string | null): Map<string, { totale: number; ordini: number }> {
  const out = new Map<string, { totale: number; ordini: number }>();
  for (const r of righe) {
    const k = chiave(r);
    if (!k) continue;
    const v = out.get(k) ?? { totale: 0, ordini: 0 };
    v.totale = cent(v.totale + r.totale);
    if (r.ordine) v.ordini++;
    out.set(k, v);
  }
  return out;
}

/** Variazione %: null (N/D) quando l'anno prima non c'è fatturato. */
export const variazionePct = (corrente: number, precedente: number): number | null => (precedente > 0 ? ((corrente - precedente) / precedente) * 100 : null);

export const giorniTra = (da: string, a: string) => Math.round((Date.parse(`${a.slice(0, 10)}T00:00:00Z`) - Date.parse(`${da.slice(0, 10)}T00:00:00Z`)) / 86_400_000);

/** Clienti che compravano e non ordinano da almeno N giorni (solo ordini, non statistiche). */
export function clientiFermi(righe: RigaFatturato[], oggi: string, giorni: number): { cliente_id: string; ultimo: string; giorni: number; ordini: number }[] {
  const per = new Map<string, { ultimo: string; ordini: number }>();
  for (const r of righe) {
    if (!r.ordine || !r.cliente_id || r.data > oggi) continue;
    const v = per.get(r.cliente_id) ?? { ultimo: r.data, ordini: 0 };
    if (r.data > v.ultimo) v.ultimo = r.data;
    v.ordini++;
    per.set(r.cliente_id, v);
  }
  return [...per].map(([cliente_id, v]) => ({ cliente_id, ultimo: v.ultimo, giorni: giorniTra(v.ultimo, oggi), ordini: v.ordini })).filter((x) => x.giorni >= giorni).sort((a, b) => b.giorni - a.giorni);
}

export const mesiDelPeriodo = ({ dal, al }: Periodo): string[] => {
  const out: string[] = [];
  let [y, m] = dal.split("-").map(Number);
  while (out.length < 36) {
    const k = `${y}-${String(m).padStart(2, "0")}`;
    if (k > al.slice(0, 7)) break;
    out.push(k);
    if (++m > 12) { m = 1; y++; }
  }
  return out;
};

// ─── Verifica degli importi ────────────────────────────────────────────────

const RE_IMPORTO = /(?:€\s*)(-?\d[\d.]*(?:,\d+)?)|(-?\d[\d.]*(?:,\d+)?)\s*(?:€|euro\b)/gi;

/** Importi in euro scritti in un testo, normalizzati ("1.234,5 €" → 1234.5). */
export function importiNelTesto(testo: string): number[] {
  const out: number[] = [];
  for (const m of testo.matchAll(RE_IMPORTO)) {
    const g = m[1] ?? m[2];
    // "12.450" è migliaia; "12.5" (raro) è un decimale.
    const v = g.includes(",") ? g.replace(/\./g, "").replace(",", ".") : /^-?\d{1,3}(\.\d{3})+$/.test(g) ? g.replace(/\./g, "") : g.replace(/\.$/, "");
    const n = Number(v);
    if (Number.isFinite(n)) out.push(Math.abs(n));
  }
  return out;
}

/**
 * Controllo deterministico: ogni importo della risposta deve comparire nei
 * dati letti (o nel messaggio dell'utente). Si accetta l'arrotondamento
 * all'euro. Non giudica il ragionamento: segnala gli importi senza riscontro.
 */
export function verificaImporti(risposta: string, letti: string[]): EsitoVerifica {
  const noti = letti.flatMap((t) => importiNelTesto(t));
  const insieme = new Set(noti.map((n) => n.toFixed(2)));
  const interi = new Set(noti.map((n) => Math.round(n)));
  const importi = [...new Set(importiNelTesto(risposta))];
  const ko = importi.filter((n) => !insieme.has(n.toFixed(2)) && !(Number.isInteger(n) && interi.has(n)));
  return { stato: ko.length ? "da_verificare" : "ok", controllati: importi.length, non_trovati: ko.slice(0, 8).map((n) => n.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true }) + " €") };
}

// ─── Memoria selettiva ─────────────────────────────────────────────────────

export type VoceMemoria = { id: string; tipo: string; testo: string; ambito?: string | null; condivisa?: boolean; user_id?: string; cliente_id?: string | null; azienda_id?: string | null; updated_at?: string | null; created_at?: string | null };

const parole = (t: string) => new Set(t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter((x) => x.length > 3));

/**
 * Solo le voci utili alla domanda: preferenze, stile e correzioni sempre; i
 * fatti commerciali se citati nel messaggio o legati al record aperto.
 */
export function scegliMemoria(voci: VoceMemoria[], messaggio: string, idAperto: string | null, max = 20): VoceMemoria[] {
  const cercate = parole(messaggio);
  const punti = (v: VoceMemoria) => {
    let p = v.tipo === "fatto" ? 0 : 5;
    if (idAperto && (v.cliente_id === idAperto || v.azienda_id === idAperto)) p += 10;
    for (const w of parole(v.testo)) if (cercate.has(w)) p += 3;
    return p;
  };
  return voci.map((v) => ({ v, p: punti(v) })).filter((x) => x.p > 0).sort((a, b) => b.p - a.p || String(b.v.updated_at ?? "").localeCompare(String(a.v.updated_at ?? ""))).slice(0, max).map((x) => x.v);
}
