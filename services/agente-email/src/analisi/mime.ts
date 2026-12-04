// Da messaggio RFC 822 grezzo a `Messaggio`: mittente, destinatari, oggetto,
// testo (o HTML ridotto a testo), riferimenti di conversazione e allegati letti.

import { simpleParser, type AddressObject } from "mailparser";
import { createHash } from "node:crypto";
import type { Messaggio } from "../tipi.ts";
import { leggiAllegato } from "./allegati.ts";
import { testoDaHtml } from "./testo.ts";

function indirizzi(a: AddressObject | AddressObject[] | undefined): { nome: string | null; email: string }[] {
  const lista = Array.isArray(a) ? a : a ? [a] : [];
  return lista.flatMap((x) => x.value).filter((v) => v.address).map((v) => ({ nome: v.name || null, email: v.address!.toLowerCase() }));
}

export async function leggiMessaggio(raw: Buffer, ricevutaDefault?: Date): Promise<Messaggio> {
  const p = await simpleParser(raw, { skipImageLinks: true, skipTextToHtml: true, skipTextLinks: true });
  const da = indirizzi(p.from)[0] ?? { nome: null, email: "sconosciuto@invalid" };
  const testo = p.text?.trim() ? p.text : p.html ? testoDaHtml(String(p.html)) : "";
  const intestazioni: Record<string, string> = {};
  for (const k of ["list-unsubscribe", "precedence", "auto-submitted", "x-autoreply", "list-id"]) {
    const v = p.headers.get(k);
    if (v) intestazioni[k] = typeof v === "string" ? v : JSON.stringify(v);
  }
  const refs = p.references ? (Array.isArray(p.references) ? p.references : [p.references]) : [];
  const allegati = [];
  for (const a of p.attachments ?? []) {
    if (a.related && /^image\//.test(a.contentType)) continue; // immagini nel corpo (loghi, firme)
    allegati.push(await leggiAllegato(a.filename ?? "allegato", a.contentType ?? "application/octet-stream", a.content));
  }
  // Senza Message-ID si usa un'impronta stabile del contenuto.
  const messageId = (p.messageId ?? "").trim() || `<sha-${createHash("sha256").update(raw).digest("hex").slice(0, 32)}@senza-id>`;
  return {
    messageId,
    ricevuta: p.date && !Number.isNaN(p.date.getTime()) ? p.date : (ricevutaDefault ?? new Date()),
    da,
    a: indirizzi(p.to).map((x) => x.email),
    cc: indirizzi(p.cc).map((x) => x.email),
    oggetto: (p.subject ?? "").trim(),
    testo,
    inReplyTo: p.inReplyTo ?? null,
    references: refs,
    intestazioni,
    allegati,
  };
}
