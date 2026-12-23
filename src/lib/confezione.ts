/**
 * Tipo di confezione letto dal campo "formato" del prodotto.
 * Vale solo la parola scritta (latta, vetro, PET, busta…): millilitri e grammi
 * non dicono la forma, quindi "1000ml" resta uno schema generico.
 */
export type TipoConfezione = "latta" | "vetro" | "pet" | "busta" | "secchiello" | "vaschetta" | "generico";

export const NOME_CONFEZIONE: Record<TipoConfezione, string> = {
  latta: "latta",
  vetro: "contenitore in vetro",
  pet: "bottiglia in PET",
  busta: "busta",
  secchiello: "secchiello",
  vaschetta: "vaschetta",
  generico: "confezione",
};

const REGOLE: [TipoConfezione, RegExp][] = [
  ["secchiello", /\bsecchiell[oi]\b/],
  ["vaschetta", /\bvasch(etta|ette|\.)?(?=\s|$|·)/],
  ["latta", /\blatt(a|e|ina|ine)\b/],
  ["vetro", /\b(vetro|vasetto|vasetti|vaso)\b/],
  ["pet", /\bpet\b/],
  ["busta", /\bbust(a|e|ina|ine)\b/],
];

export function tipoConfezione(formato: string | null | undefined): TipoConfezione {
  const f = (formato ?? "").toLowerCase();
  for (const [tipo, re] of REGOLE) if (re.test(f)) return tipo;
  return "generico";
}

/** Griglia per disegnare esattamente `pezzi` unità nel cartone: la disposizione reale non è registrata. */
export function disposizioneCartone(pezzi: number | null | undefined): { colonne: number; file: number; livelli: number } | null {
  const n = Number(pezzi);
  if (!Number.isInteger(n) || n < 1) return null;
  const livelli = Math.ceil(n / 24);
  const perLivello = Math.ceil(n / livelli);
  const colonne = Math.max(1, Math.ceil(Math.sqrt(perLivello * 1.5)));
  const file = Math.ceil(perLivello / colonne);
  return { colonne, file, livelli };
}

/** Prezzo del cartone dal prezzo a pezzo del listino; null se un dato manca. */
export function prezzoCartone(prezzoPezzo: number | null | undefined, pezziPerCartone: number | null | undefined): number | null {
  const p = Number(prezzoPezzo);
  const n = Number(pezziPerCartone);
  if (!(p > 0) || !Number.isInteger(n) || n < 1) return null;
  return Math.round(p * n * 100) / 100;
}
