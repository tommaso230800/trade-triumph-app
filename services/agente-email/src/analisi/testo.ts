// Separa la parte nuova di una mail dalla cronologia citata e riconosce gli
// inoltri. Solo la parte nuova (o, per un inoltro, il messaggio inoltrato)
// produce elementi nel CRM: una frase ripetuta nella cronologia non crea un
// secondo ordine o promemoria.

export type Inoltro = {
  mittente: string | null;
  email: string | null;
  /** Destinatari (A e Cc) del messaggio inoltrato. */
  destinatari: string[];
  data: string | null;
  oggetto: string | null;
  testo: string;
};
export type TestoDiviso = { nuovo: string; citato: string; inoltro: Inoltro | null };

const INIZIO_CITAZIONE = [
  /^\s*il giorno .{3,160}ha scritto:?\s*$/i,
  /^\s*on .{3,160}wrote:?\s*$/i,
  /^\s*-{2,}\s*(messaggio originale|original message)\s*-{2,}\s*$/i,
  /^\s*_{10,}\s*$/,
];
const INIZIO_INOLTRO = [
  /^\s*-{3,}\s*(forwarded message|messaggio inoltrato|inoltrato|messaggio inoltrato originale)\s*-{3,}\s*$/i,
  /^\s*inizio messaggio inoltrato:?\s*$/i,
  /^\s*begin forwarded message:?\s*$/i,
];
const INTESTAZIONE = /^\s*(da|from|data|date|inviato|sent|a|to|cc|oggetto|subject)\s*:\s*(.*)$/i;

function emailIn(s: string): string | null {
  const m = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.exec(s);
  return m ? m[0].toLowerCase() : null;
}

function emailTutte(s: string | undefined): string[] {
  return s ? [...s.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)].map((m) => m[0].toLowerCase()) : [];
}

function leggiIntestazione(righe: string[]): { campi: Record<string, string>; resto: string[] } {
  const campi: Record<string, string> = {};
  let i = 0;
  while (i < righe.length && righe[i].trim() === "") i++;
  for (; i < righe.length; i++) {
    const m = INTESTAZIONE.exec(righe[i]);
    if (!m) break;
    const k = m[1].toLowerCase();
    const chiave = k === "from" || k === "da" ? "da" : k === "date" || k === "data" || k === "inviato" || k === "sent" ? "data" : k === "subject" || k === "oggetto" ? "oggetto" : k === "to" ? "a" : k;
    campi[chiave] = m[2].trim();
  }
  return { campi, resto: righe.slice(i) };
}

/** Outlook: blocco "Da: … / Inviato: … / A: … / Oggetto: …" senza riga di separazione. */
function inizioOutlook(righe: string[], i: number): boolean {
  if (!/^\s*(da|from)\s*:/i.test(righe[i])) return false;
  const blocco = righe.slice(i, i + 6).join("\n");
  return /^\s*(inviato|sent|data|date)\s*:/im.test(blocco) && /^\s*(oggetto|subject)\s*:/im.test(blocco);
}

/** Riga di soli trattini bassi che Outlook mette sopra l'intestazione del messaggio inoltrato o citato. */
const SEPARATORE = /^\s*_{10,}\s*$/;

function prossimaPiena(righe: string[], i: number): number {
  let j = i;
  while (j < righe.length && righe[j].trim() === "") j++;
  return j;
}

export function dividiTesto(testo: string, oggetto = ""): TestoDiviso {
  const righe = testo.replace(/\r\n?/g, "\n").split("\n");
  const inoltroOggetto = /^\s*(i|fw|fwd|inoltro|tr)\s*:/i.test(oggetto);
  for (let i = 0; i < righe.length; i++) {
    const r = righe[i];
    const separato = SEPARATORE.test(r) && inoltroOggetto && inizioOutlook(righe, prossimaPiena(righe, i + 1));
    const eInoltro = INIZIO_INOLTRO.some((re) => re.test(r)) || (inoltroOggetto && inizioOutlook(righe, i)) || separato;
    if (eInoltro) {
      const nuovo = righe.slice(0, i).join("\n").trim();
      const { campi, resto } = leggiIntestazione(INIZIO_INOLTRO.some((re) => re.test(r)) || separato ? righe.slice(i + 1) : righe.slice(i));
      // Nel messaggio inoltrato la cronologia più vecchia resta citata; un inoltro
      // di un inoltro porta al messaggio originale (quello con il contenuto vero).
      const interno = dividiTesto(resto.join("\n"), campi.oggetto ?? "");
      if (interno.inoltro) return { nuovo, citato: interno.citato, inoltro: interno.inoltro };
      return {
        nuovo,
        citato: interno.citato,
        inoltro: {
          mittente: campi.da ?? null,
          email: campi.da ? emailIn(campi.da) : null,
          destinatari: [...emailTutte(campi.a), ...emailTutte(campi.cc)],
          data: campi.data ?? null,
          oggetto: campi.oggetto ?? null,
          testo: interno.nuovo,
        },
      };
    }
    if (INIZIO_CITAZIONE.some((re) => re.test(r)) || inizioOutlook(righe, i)) {
      return { nuovo: righe.slice(0, i).join("\n").trim(), citato: righe.slice(i).join("\n").trim(), inoltro: null };
    }
  }
  const nuove: string[] = [];
  const citate: string[] = [];
  for (const r of righe) (/^\s*>/.test(r) ? citate : nuove).push(r);
  return { nuovo: nuove.join("\n").trim(), citato: citate.join("\n").trim(), inoltro: null };
}

/** Testo da HTML, senza dipendenze: abbastanza per mail commerciali. */
export function testoDaHtml(html: string): string {
  return html
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<blockquote[\s\S]*?<\/blockquote>/gi, (m) => "\n" + m.replace(/<[^>]+>/g, " ").split("\n").map((l) => "> " + l).join("\n") + "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
}

export function normalizza(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’']/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Oggetto senza prefissi di risposta/inoltro ("R: Fw: ORDINE X" → "ordine x"): identifica la conversazione. */
export function oggettoFilo(oggetto: string): string {
  let s = oggetto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const prefisso = /^\s*(\[[^\]]{0,30}\]\s*)?(re|r|ris|risp|fw|fwd|i|inoltro|inoltrato|tr|aw|wg|rif|sv|vs)\s*(\[\d+\])?\s*[:.]\s*/i;
  for (let i = 0; i < 10 && prefisso.test(s); i++) s = s.replace(prefisso, "");
  return s.replace(/[^a-z0-9/]+/g, " ").replace(/\s+/g, " ").trim();
}

const OGGETTI_GENERICI = /^(ordine|nuovo ordine|ordini|conferma|conferma ordine|conferma d ordine|proforma|pro forma|ordine n|documenti|documento|preventivo|offerta|fattura|info|richiesta)( n)?( \d+)?$/;

/** Stessa conversazione: oggetti uguali, o uno contiene l'altro se abbastanza specifico. Mai su oggetti generici. */
export function stessoFilo(a: string, b: string): boolean {
  const x = oggettoFilo(a);
  const y = oggettoFilo(b);
  if (x.length < 10 || y.length < 10 || OGGETTI_GENERICI.test(x) || OGGETTI_GENERICI.test(y)) return false;
  if (x === y) return true;
  const [corto, lungo] = x.length <= y.length ? [x, y] : [y, x];
  return corto.length >= 16 && lungo.includes(corto);
}
