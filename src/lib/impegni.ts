/**
 * Di chi è un impegno. La tabella `eventi` è condivisa dall'agenzia e il
 * database la intesta a un solo titolare, quindi le persone si scrivono nella
 * prima riga della descrizione: "Impegno di: Tommaso, Andrea". Senza quella
 * riga (impegni già presenti) l'impegno riguarda tutta l'agenzia.
 */
const RIGA = /^Impegno di: ([^\n]+)(?:\n|$)/;
const stesso = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Nome breve di un collega, come si legge in agenda. */
export const nomeBreve = (m: { full_name?: string | null; username: string }) =>
  (m.full_name?.trim() || m.username).split(/\s+/)[0];

/** Nome da mostrare per ogni collega: quello breve, intero solo se due si chiamano uguale. */
export function nomiMembri(membri: { user_id: string; full_name?: string | null; username: string }[]): Map<string, string> {
  const brevi = membri.map(nomeBreve);
  return new Map(
    membri.map((m, i) => [
      m.user_id,
      brevi.filter((n) => stesso(n, brevi[i])).length > 1 ? m.full_name?.trim() || m.username : brevi[i],
    ]),
  );
}

export function personeImpegno(descrizione?: string | null): string[] {
  return (RIGA.exec(descrizione ?? "")?.[1] ?? "").split(",").map((x) => x.trim()).filter(Boolean);
}

export const notaImpegno = (descrizione?: string | null) => (descrizione ?? "").replace(RIGA, "").trim();

export function descrizioneImpegno(persone: string[], nota = ""): string | null {
  return [persone.length ? `Impegno di: ${persone.join(", ")}` : "", nota.trim()].filter(Boolean).join("\n") || null;
}

/** L'impegno riguarda questa persona? Senza nomi vale per tutti. */
export function riguarda(descrizione: string | null | undefined, nome?: string | null): boolean {
  const persone = personeImpegno(descrizione);
  return !persone.length || !nome || persone.some((x) => stesso(x, nome));
}

/** Ora del ricontatto: le 9, oppure le 18 se è per oggi e le 9 sono già passate. */
export const oraRicontatto = (giorno: string, oggi: string, adesso: string) =>
  giorno === oggi && adesso >= "09:00" && adesso < "18:00" ? "18:00" : "09:00";

/**
 * Id del promemoria personale legato a una nota o trattativa: sempre lo stesso
 * per la stessa persona, così salvando due volte non si duplica e si può
 * spostare o chiudere insieme alla sua scheda.
 */
export function idRicontatto(scheda: string, utente: string): string {
  const a = scheda.replace(/-/g, ""), b = utente.replace(/-/g, "");
  const x = Array.from({ length: 32 }, (_, i) => (parseInt(a[i], 16) ^ parseInt(b[i], 16)).toString(16)).join("");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
