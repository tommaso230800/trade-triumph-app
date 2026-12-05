// Lettura Gmail via IMAP in SOLA LETTURA: cartella aperta readOnly, contenuto
// scaricato senza marcare come letto. Nessun invio, nessuno spostamento, nessuna
// cancellazione. Accesso con "password per le app" di Google (verifica in due
// passaggi attiva), salvata come variabile su Railway: mai in chat o nell'app.

import { ImapFlow } from "imapflow";
import { config, type ConfigCasella } from "../config.ts";

type ErroreImap = Error & { authenticationFailed?: boolean; responseText?: string; serverResponseCode?: string; code?: string };

/** Errore IMAP in italiano, con il motivo dato da Gmail (mai il comando inviato: contiene la password). */
export function descriviErroreImap(err: unknown): string {
  const e = err as ErroreImap;
  const testo = `${e.message ?? ""} ${e.responseText ?? ""} ${e.serverResponseCode ?? ""}`;
  if (/Application-specific password required/i.test(testo)) {
    return "Gmail chiede una password per le app (16 lettere), non la password dell'account: creala e aggiornala su Railway";
  }
  if (/WEBALERT|web browser|ALERT/i.test(testo)) {
    return `Google ha bloccato l'accesso: entra in Gmail dal browser, conferma l'avviso di sicurezza e riprova (${(e.responseText ?? "").slice(0, 120)})`;
  }
  if (/IMAP.*(disabled|not enabled)/i.test(testo)) return "In Gmail l'accesso IMAP è disattivato: attivalo in Impostazioni → Inoltro e POP/IMAP";
  if (e.authenticationFailed || /AUTHENTICATIONFAILED|Invalid credentials/i.test(testo)) {
    return "Gmail ha rifiutato l'accesso: rigenera la password per le app e aggiornala su Railway";
  }
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ECONNRESET|timeout/i.test(`${testo} ${e.code ?? ""}`)) return "Gmail non raggiungibile, nuovo tentativo al prossimo giro";
  return `Lettura non riuscita: ${`${e.message ?? ""}${e.responseText ? ` — ${e.responseText}` : ""}`.slice(0, 200)}`;
}

export type MessaggioGrezzo = { uid: number; ricevuta: Date; raw: Buffer };

function client(c: ConfigCasella) {
  return new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    auth: { user: c.indirizzo, pass: c.password ?? "" },
    logger: false,
    disableAutoIdle: true,
    connectionTimeout: 30_000,
    socketTimeout: 120_000,
  });
}

/**
 * Messaggi con UID oltre il cursore (o, al primo avvio o se Gmail ha
 * rinumerato la cartella, ricevuti dopo `dal`), dal più vecchio al più nuovo.
 * `consegna` viene chiamata per ciascuno nell'ordine: il cursore avanza solo
 * dopo che il messaggio è stato salvato.
 */
export async function leggiNuovi(
  c: ConfigCasella,
  cursore: { uidvalidity: bigint | null; ultimoUid: bigint; dal: Date },
  consegna: (m: MessaggioGrezzo, uidvalidity: bigint) => Promise<void>,
  limite = 200,
): Promise<{ uidvalidity: bigint; letti: number }> {
  const imap = client(c);
  await imap.connect();
  try {
    const lock = await imap.getMailboxLock(config.cartella, { readOnly: true });
    try {
      const box = imap.mailbox;
      if (!box) throw new Error(`Cartella ${config.cartella} non disponibile`);
      const uidvalidity = box.uidValidity;
      const stessaNumerazione = cursore.uidvalidity != null && cursore.uidvalidity === uidvalidity && cursore.ultimoUid > 0n;
      // Dal giorno prima per il fuso; il filtro preciso sull'istante è sotto.
      const giorno = new Date(cursore.dal.getTime() - 86_400_000);
      const uids = stessaNumerazione
        ? ((await imap.search({ uid: `${cursore.ultimoUid + 1n}:*` }, { uid: true })) || []).filter((u) => BigInt(u) > cursore.ultimoUid)
        : (await imap.search({ since: giorno }, { uid: true })) || [];
      uids.sort((a, b) => a - b);
      let letti = 0;
      for (const uid of uids.slice(0, limite)) {
        const m = await imap.fetchOne(String(uid), { uid: true, source: true, internalDate: true }, { uid: true });
        if (!m || !m.source) continue;
        const ricevuta = m.internalDate ? new Date(m.internalDate) : new Date();
        if (!stessaNumerazione && ricevuta < cursore.dal) {
          // Prima dell'inizio della lettura: non si elabora, ma il cursore avanza.
          await consegna({ uid, ricevuta, raw: Buffer.alloc(0) }, uidvalidity);
          continue;
        }
        await consegna({ uid, ricevuta, raw: m.source }, uidvalidity);
        letti++;
      }
      return { uidvalidity, letti };
    } finally {
      lock.release();
    }
  } finally {
    await imap.logout().catch(() => imap.close());
  }
}

/** Ultimi N messaggi, per l'anteprima: nessun cursore toccato. */
export async function ultimi(c: ConfigCasella, n: number): Promise<MessaggioGrezzo[]> {
  const imap = client(c);
  await imap.connect();
  try {
    const lock = await imap.getMailboxLock(config.cartella, { readOnly: true });
    try {
      const tot = imap.mailbox ? imap.mailbox.exists : 0;
      if (!tot) return [];
      const out: MessaggioGrezzo[] = [];
      for await (const m of imap.fetch(`${Math.max(1, tot - n + 1)}:*`, { uid: true, source: true, internalDate: true })) {
        if (m.source) out.push({ uid: m.uid, ricevuta: m.internalDate ? new Date(m.internalDate) : new Date(), raw: m.source });
      }
      return out.reverse();
    } finally {
      lock.release();
    }
  } finally {
    await imap.logout().catch(() => imap.close());
  }
}

/** Prova d'accesso: login e uscita, nessuna cartella aperta, nessun messaggio letto. */
export async function provaAccesso(c: ConfigCasella): Promise<{ ok: boolean; motivo: string | null }> {
  const imap = client(c);
  try {
    await imap.connect();
    await imap.logout().catch(() => imap.close());
    return { ok: true, motivo: null };
  } catch (e) {
    imap.close();
    return { ok: false, motivo: descriviErroreImap(e) };
  }
}
