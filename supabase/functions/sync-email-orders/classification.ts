export const kinds = [
  "canvass",
  "proposta",
  "conferma",
  "proforma",
  "ordine",
  "sollecito",
  "listino",
  "attivita",
] as const;
export type Kind = (typeof kinds)[number];
export type Item = {
  tipo: Kind;
  titolo: string;
  dettagli: string;
  mandante: string | null;
  grossista: string | null;
  riferimento: string | null;
  scadenza: string | null;
  ora: string | null;
  indice_file: number | null;
  verifica: boolean;
};

function short(value: unknown, limit: number) {
  return typeof value === "string" && value.trim()
    ? value.trim().slice(0, limit)
    : null;
}

export function readClassification(value: unknown, fileCount: number): Item[] {
  if (
    !value ||
    typeof value !== "object" ||
    !("lavoro" in value) ||
    typeof value.lavoro !== "boolean"
  )
    throw Error("Classificazione incompleta");
  if (!value.lavoro) return [];
  if (!("elementi" in value) || !Array.isArray(value.elementi))
    throw Error("Elementi mancanti");
  return value.elementi.map((raw) => {
    if (
      !raw ||
      !kinds.includes(raw.tipo) ||
      !short(raw.titolo, 180) ||
      typeof raw.verifica !== "boolean"
    )
      throw Error("Elemento incompleto");
    const date = short(raw.scadenza, 40);
    const validDate =
      date &&
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      Number.isFinite(Date.parse(date)) &&
      new Date(date).toISOString().slice(0, 10) === date;
    const time = short(raw.ora, 20);
    const validTime = time && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
    const index = raw.indice_file;
    const validIndex =
      Number.isInteger(index) && index >= 0 && index < fileCount;
    return {
      tipo: raw.tipo,
      titolo: short(raw.titolo, 180)!,
      dettagli: short(raw.dettagli, 2400) ?? "",
      mandante: short(raw.mandante, 150),
      grossista: short(raw.grossista, 150),
      riferimento: short(raw.riferimento, 100),
      scadenza: validDate ? date : null,
      ora: validTime ? time : null,
      indice_file: validIndex ? index : null,
      verifica:
        raw.verifica ||
        Boolean(
          (date && !validDate) ||
          (time && !validTime) ||
          (index != null && !validIndex),
        ),
    };
  });
}
