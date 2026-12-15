/**
 * Ricerca in anagrafica (clienti, aziende) per i campi dei moduli ordine.
 *
 * - Ignora maiuscole, accenti, spazi multipli e punteggiatura ("C&C Wine" = "cc wine").
 * - Cerca nel nome e nei termini secondari (alias verificati, città, codice, P.IVA).
 * - Ordina: corrispondenza esatta, poi "inizia con", poi parola che inizia con,
 *   poi contenuto nel nome, poi i termini secondari; a parità, ordine alfabetico.
 * Il salvataggio usa sempre l'ID dell'opzione, mai il testo.
 */

export interface VoceRicerca {
  value: string;
  label: string;
  /** Alias verificati, città, codice, P.IVA… */
  searchTerms?: string[];
}

/** Testo normalizzato: minuscolo, senza accenti, punteggiatura → spazio, spazi compattati. */
export function normalizzaTesto(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase("it")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Versione senza spazi, per "c&c" ↔ "cc" e "12 345" ↔ "12345". */
const compatto = (s: string) => s.replace(/ /g, "");

interface Indicizzata {
  nome: string;
  nomeCompatto: string;
  parole: string[];
  termini: string[];
  terminiCompatti: string[];
}

function indicizza(v: VoceRicerca): Indicizzata {
  const nome = normalizzaTesto(v.label);
  const termini = (v.searchTerms ?? []).map(normalizzaTesto).filter(Boolean);
  return { nome, nomeCompatto: compatto(nome), parole: nome.split(" "), termini, terminiCompatti: termini.map(compatto) };
}

/** Punteggio (più basso = più pertinente); null se non corrisponde. */
function punteggio(ix: Indicizzata, q: string, qc: string, parole: string[]): number | null {
  if (ix.nome === q || ix.nomeCompatto === qc) return 0;
  if (ix.nome.startsWith(q) || ix.nomeCompatto.startsWith(qc)) return 1;
  if (ix.parole.some((p) => p.startsWith(q))) return 2;
  if (ix.nome.includes(q) || ix.nomeCompatto.includes(qc)) return 3;
  // Più parole in qualsiasi ordine ("enoteca duomo" → "Enoteca Al Duomo").
  if (parole.length > 1 && parole.every((w) => ix.parole.some((p) => p.startsWith(w)))) return 3.5;
  if (ix.termini.some((t, i) => t === q || ix.terminiCompatti[i] === qc)) return 4;
  if (ix.termini.some((t, i) => t.startsWith(q) || ix.terminiCompatti[i].startsWith(qc))) return 5;
  if (ix.termini.some((t, i) => t.includes(q) || ix.terminiCompatti[i].includes(qc))) return 6;
  // Parole divise tra nome e termini ("bar lucca" → "Bar Centrale", Lucca).
  if (parole.length > 1) {
    const tutto = [ix.nome, ...ix.termini].join(" ");
    if (parole.every((w) => tutto.includes(w))) return 7;
  }
  return null;
}

export interface Risultato<T extends VoceRicerca> {
  voce: T;
  /** Vero se la corrispondenza viene solo dai termini secondari (alias, città, P.IVA). */
  daTermini: boolean;
}

/** Filtra e ordina le voci per la stringa digitata. Stringa vuota: ordine alfabetico. */
export function cercaVoci<T extends VoceRicerca>(voci: T[], testo: string): Risultato<T>[] {
  const q = normalizzaTesto(testo);
  const conNome = voci.map((voce) => ({ voce, ix: indicizza(voce) }));
  const alfa = (a: { ix: Indicizzata }, b: { ix: Indicizzata }) => a.ix.nome.localeCompare(b.ix.nome, "it");
  if (!q) return conNome.sort(alfa).map(({ voce }) => ({ voce, daTermini: false }));
  const qc = compatto(q);
  const parole = q.split(" ").filter(Boolean);
  return conNome
    .map((x) => ({ ...x, p: punteggio(x.ix, q, qc, parole) }))
    .filter((x): x is typeof x & { p: number } => x.p !== null)
    .sort((a, b) => a.p - b.p || alfa(a, b))
    .map(({ voce, p }) => ({ voce, daTermini: p >= 4 }));
}

/** Nomi (normalizzati) presenti più di una volta: per mostrare un dato distintivo. */
export function nomiOmonimi(voci: VoceRicerca[]): Set<string> {
  const visti = new Map<string, number>();
  for (const v of voci) {
    const n = normalizzaTesto(v.label);
    visti.set(n, (visti.get(n) ?? 0) + 1);
  }
  return new Set([...visti].filter(([, c]) => c > 1).map(([n]) => n));
}
