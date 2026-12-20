// Caselle Gmail collegate tramite il connettore (gateway Lovable), identificate
// dal loro indirizzo reale e mai dalla posizione della chiave. Stessa logica di
// send-order-email, raccolta qui per le funzioni nuove (send-order-email resta
// invariata).

export const GMAIL_GATEWAY = "https://connector-gateway.lovable.dev/google_mail/gmail/v1";

export type CaselleCollegate = {
  collegate: Map<string, Record<string, string>>;
  ultimoErrore: { status: number; details: string } | null;
  configurato: boolean;
};

export async function caselleCollegate(): Promise<CaselleCollegate> {
  const gatewayKey = Deno.env.get("LOVABLE_API_KEY");
  const keys = ["AGENCY_GOOGLE_MAIL_API_KEY", "GOOGLE_MAIL_API_KEY_1", "GOOGLE_MAIL_API_KEY_2", "GOOGLE_MAIL_API_KEY"]
    .map((name) => Deno.env.get(name))
    .filter((v, i, all): v is string => !!v && all.indexOf(v) === i);
  const collegate = new Map<string, Record<string, string>>();
  if (!gatewayKey || !keys.length) return { collegate, ultimoErrore: null, configurato: false };
  let ultimoErrore: { status: number; details: string } | null = null;
  const profili = await Promise.all(keys.map(async (connectionKey) => {
    const headers = { Authorization: `Bearer ${gatewayKey}`, "X-Connection-Api-Key": connectionKey, "Content-Type": "application/json" };
    try {
      const r = await fetch(`${GMAIL_GATEWAY}/users/me/profile`, { headers, signal: AbortSignal.timeout(15_000) });
      if (!r.ok) return { headers, errore: { status: r.status, details: (await r.text()).slice(0, 300) } };
      return { headers, indirizzo: String((await r.json()).emailAddress ?? "").toLowerCase() };
    } catch (e) {
      return { headers, errore: { status: 503, details: e instanceof Error ? e.message : String(e) } };
    }
  }));
  for (const p of profili) {
    if (p.errore) {
      ultimoErrore = p.errore;
      continue;
    }
    if (p.indirizzo && !collegate.has(p.indirizzo)) collegate.set(p.indirizzo, p.headers);
  }
  return { collegate, ultimoErrore, configurato: true };
}

/** Conversazione Gmail del messaggio originale nella casella che invia (null se non c'è). */
export async function threadDaMessageId(headers: Record<string, string>, messageId: string): Promise<string | null> {
  const id = messageId.replace(/^<|>$/g, "");
  if (!id || /[\s"]/.test(id)) return null;
  try {
    const r = await fetch(`${GMAIL_GATEWAY}/users/me/messages?maxResults=1&q=${encodeURIComponent(`rfc822msgid:${id}`)}`, { headers, signal: AbortSignal.timeout(15_000) });
    if (!r.ok) return null;
    const j = await r.json();
    return typeof j?.messages?.[0]?.threadId === "string" ? j.messages[0].threadId : null;
  } catch {
    return null;
  }
}
