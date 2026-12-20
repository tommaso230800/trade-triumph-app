// Messaggio RFC 5322 per gli invii dell'Assistente AMG (nuova mail, risposta
// nella stessa conversazione, inoltro con allegati). Funzioni pure, provate
// dai test dell'app. Nessun dato dell'utente finisce nelle intestazioni senza
// essere ripulito da a-capo (niente iniezione di intestazioni).

const CHUNK = 24_576;

export function base64Utf8(v: string): string {
  return base64Bytes(new TextEncoder().encode(v));
}

export function base64Bytes(bytes: Uint8Array): string {
  const out: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK) out.push(btoa(String.fromCharCode(...bytes.subarray(i, i + CHUNK))));
  return out.join("");
}

export function piega(b64: string): string {
  const righe: string[] = [];
  for (let i = 0; i < b64.length; i += 76) righe.push(b64.slice(i, i + 76));
  return righe.join("\r\n");
}

export const base64Url = (b64: string) => b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const pulita = (v: string) => v.replace(/[\r\n]+/g, " ").trim();
const codificata = (v: string) => (/^[\x20-\x7e]*$/.test(v) ? v : `=?UTF-8?B?${base64Utf8(v)}?=`);
const idMsg = (v: string) => {
  const x = pulita(v).replace(/^<|>$/g, "");
  return x && !/[\s<>]/.test(x) ? `<${x}>` : null;
};

/** "Re: oggetto" senza raddoppiare i prefissi (Re, R, RE, Ris). */
export function oggettoRisposta(originale: string): string {
  const o = pulita(originale || "");
  return /^(re|r|ris)\s*:/i.test(o) ? o : `Re: ${o}`.trim();
}

/** "I: oggetto" (inoltro) senza raddoppiare i prefissi. */
export function oggettoInoltro(originale: string): string {
  const o = pulita(originale || "");
  return /^(i|fw|fwd|inoltro)\s*:/i.test(o) ? o : `I: ${o}`.trim();
}

/** Catena References: quelli dell'originale più il suo Message-ID (massimo 20). */
export function catenaRiferimenti(references: string[], messageId: string | null): string[] {
  const tutti = [...references, ...(messageId ? [messageId] : [])].map(idMsg).filter((x): x is string => !!x);
  return [...new Set(tutti)].slice(-20);
}

export type AllegatoMime = { nome: string; mime: string; base64: string };

export function componiMime(m: {
  da: string;
  nome?: string | null;
  a: string[];
  cc: string[];
  oggetto: string;
  corpo: string;
  messageId: string;
  inReplyTo?: string | null;
  references?: string[];
  allegati?: AllegatoMime[];
  data?: Date;
}): string {
  const confine = `amg_${m.messageId.replace(/[^A-Za-z0-9]/g, "").slice(0, 40)}`;
  const intest = [
    `From: ${m.nome ? `${codificata(pulita(m.nome))} ` : ""}<${pulita(m.da)}>`,
    `To: ${m.a.map(pulita).join(", ")}`,
    ...(m.cc.length ? [`Cc: ${m.cc.map(pulita).join(", ")}`] : []),
    `Subject: ${codificata(pulita(m.oggetto))}`,
    `Date: ${(m.data ?? new Date()).toUTCString()}`,
    `Message-ID: ${idMsg(m.messageId) ?? `<${crypto.randomUUID()}@amg.local>`}`,
    ...(m.inReplyTo && idMsg(m.inReplyTo) ? [`In-Reply-To: ${idMsg(m.inReplyTo)}`] : []),
    ...(m.references?.length ? [`References: ${m.references.join(" ")}`] : []),
    "MIME-Version: 1.0",
  ];
  const testo = ["Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", piega(base64Utf8(m.corpo))];
  if (!m.allegati?.length) return [...intest, ...testo, ""].join("\r\n");
  const parti = [`Content-Type: multipart/mixed; boundary="${confine}"`, "", `--${confine}`, ...testo];
  for (const a of m.allegati) {
    const nome = pulita(a.nome).replace(/"/g, "'").slice(0, 150) || "allegato";
    const mime = /^[\w.+-]+\/[\w.+-]+$/.test(a.mime) ? a.mime : "application/octet-stream";
    parti.push(`--${confine}`, `Content-Type: ${mime}; name="${codificata(nome)}"`, `Content-Disposition: attachment; filename="${codificata(nome)}"`, "Content-Transfer-Encoding: base64", "", piega(a.base64));
  }
  parti.push(`--${confine}--`, "");
  return [...intest, ...parti].join("\r\n");
}

/** Testo dell'inoltro: nota dell'utente, poi il messaggio originale citato. */
export function corpoInoltro(nota: string, orig: { da: string; data: string; oggetto: string; a: string[]; testo: string }): string {
  return `${nota.trim()}\n\n---------- Messaggio inoltrato ----------\nDa: ${orig.da}\nData: ${orig.data}\nOggetto: ${orig.oggetto}\nA: ${orig.a.join(", ")}\n\n${orig.testo.trim()}\n`;
}
