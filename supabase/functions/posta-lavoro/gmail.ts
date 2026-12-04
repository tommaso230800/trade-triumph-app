// Lettura dei messaggi Gmail (formato "full" dell'API Gmail v1).
// Funzioni pure, senza rete: testate in src/lib/postaLavoroGmail.test.ts.

export type GmailHeader = { name?: string; value?: string };
export type GmailPart = {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: { size?: number; data?: string; attachmentId?: string };
  parts?: GmailPart[];
};
export type GmailMessage = {
  id: string;
  threadId?: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailPart;
};

export type AllegatoGmail = { nome: string; mime: string; dimensione: number; attachmentId: string | null; dataInline: string | null };

export type MessaggioLetto = {
  gmailId: string;
  threadId: string | null;
  messageId: string | null;
  mittenteEmail: string | null;
  mittenteNome: string | null;
  destinatari: string | null;
  oggetto: string | null;
  ricevutaAt: string;
  testo: string;
  anteprima: string;
  allegati: AllegatoGmail[];
};

/** Base64url (Gmail) → byte. */
export function base64UrlToBytes(data: string): Uint8Array {
  const b64 = data.replace(/-/g, "+").replace(/_/g, "/").replace(/\s/g, "");
  const padded = b64 + "===".slice((b64.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function base64UrlToText(data: string): string {
  return new TextDecoder("utf-8").decode(base64UrlToBytes(data));
}

export function header(headers: GmailHeader[] | undefined, name: string): string | null {
  const h = (headers ?? []).find((x) => (x.name ?? "").toLowerCase() === name.toLowerCase());
  const v = h?.value?.trim();
  return v ? v : null;
}

/** "Mario Rossi <mario@x.it>" → { nome, email } (email in minuscolo). */
export function parseIndirizzo(value: string | null): { nome: string | null; email: string | null } {
  if (!value) return { nome: null, email: null };
  const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(value);
  if (m) return { nome: m[1].trim() || null, email: m[2].trim().toLowerCase() };
  const email = /[^\s<>"]+@[^\s<>"]+/.exec(value)?.[0] ?? null;
  return { nome: null, email: email ? email.toLowerCase() : null };
}

const ENTITA: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", euro: "€", agrave: "à", egrave: "è", eacute: "é", igrave: "ì", ograve: "ò", ugrave: "ù" };

/** HTML email → testo leggibile (niente script/stili, a capo sui blocchi). */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|head)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6]|table)>/gi, "\n")
    .replace(/<td[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (all, code: string) => {
      if (code[0] === "#") {
        const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
        return Number.isFinite(n) ? String.fromCodePoint(n) : all;
      }
      return ENTITA[code.toLowerCase()] ?? all;
    })
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim();
}

/** Toglie le righe citate delle risposte ("> ...") e la cronologia "Il giorno ... ha scritto:". */
export function senzaCitazioni(text: string): string {
  const righe = text.split(/\r?\n/);
  const out: string[] = [];
  for (const r of righe) {
    if (/^\s*(il giorno|on) .+(ha scritto|wrote):\s*$/i.test(r)) break;
    if (/^-{2,}\s*(messaggio originale|original message)/i.test(r)) break;
    if (/^\s*>/.test(r)) continue;
    out.push(r);
  }
  return out.join("\n").trim();
}

/** Scorre le parti MIME: testo (preferito text/plain) e allegati. */
export function estraiContenuto(payload: GmailPart | undefined): { testo: string; allegati: AllegatoGmail[] } {
  let plain = "";
  let html = "";
  const allegati: AllegatoGmail[] = [];
  const visita = (p: GmailPart | undefined) => {
    if (!p) return;
    const mime = (p.mimeType ?? "").toLowerCase();
    const nome = (p.filename ?? "").trim();
    if (nome) {
      allegati.push({
        nome,
        mime: mime || "application/octet-stream",
        dimensione: Number(p.body?.size ?? 0),
        attachmentId: p.body?.attachmentId ?? null,
        dataInline: p.body?.attachmentId ? null : p.body?.data ?? null,
      });
      return;
    }
    if (mime === "text/plain" && p.body?.data) plain += base64UrlToText(p.body.data) + "\n";
    else if (mime === "text/html" && p.body?.data) html += base64UrlToText(p.body.data) + "\n";
    for (const c of p.parts ?? []) visita(c);
  };
  visita(payload);
  const testo = (plain.trim() ? plain : htmlToText(html)).replace(/\r\n/g, "\n").trim();
  return { testo, allegati };
}

export function leggiMessaggio(m: GmailMessage): MessaggioLetto {
  const h = m.payload?.headers;
  const da = parseIndirizzo(header(h, "From"));
  const { testo, allegati } = estraiContenuto(m.payload);
  const ms = Number(m.internalDate);
  const dataHeader = header(h, "Date");
  const ricevuta = Number.isFinite(ms) && ms > 0 ? new Date(ms) : dataHeader ? new Date(dataHeader) : new Date();
  const pulito = senzaCitazioni(testo);
  return {
    gmailId: m.id,
    threadId: m.threadId ?? null,
    messageId: header(h, "Message-ID") ?? header(h, "Message-Id"),
    mittenteEmail: da.email,
    mittenteNome: da.nome,
    destinatari: [header(h, "To"), header(h, "Cc")].filter(Boolean).join(", ") || null,
    oggetto: header(h, "Subject"),
    ricevutaAt: (Number.isNaN(ricevuta.getTime()) ? new Date() : ricevuta).toISOString(),
    testo: pulito || testo,
    anteprima: (m.snippet ? htmlToText(m.snippet) : (pulito || testo)).slice(0, 240),
    allegati,
  };
}

/** Query Gmail: posta in arrivo dopo un istante, senza promozioni e social. */
export function queryPosta(dopo: Date): string {
  return `in:inbox after:${Math.floor(dopo.getTime() / 1000)} -category:promotions -category:social`;
}

/** Allegati che l'app sa leggere (documenti, fogli, immagini). */
export const ALLEGATO_LEGGIBILE = /\.(pdf|xlsx|xls|csv|png|jpe?g)$/i;
export function allegatoLeggibile(a: { nome: string; mime: string }): boolean {
  return ALLEGATO_LEGGIBILE.test(a.nome) || /^(application\/pdf|image\/(png|jpeg)|text\/csv)$/.test(a.mime) || a.mime.includes("spreadsheet") || a.mime.includes("ms-excel");
}

/** Codici ordine dell'app (es. ORD-2026-0540) citati nel testo. */
export function codiciOrdine(...testi: (string | null | undefined)[]): string[] {
  const set = new Set<string>();
  for (const t of testi) for (const m of (t ?? "").matchAll(/\bORD-\d{4}-\d{3,6}\b/gi)) set.add(m[0].toUpperCase());
  return [...set];
}
