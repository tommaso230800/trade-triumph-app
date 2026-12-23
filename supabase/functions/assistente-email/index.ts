import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { allowedMailboxes, requiredSenderFor } from "../_shared/senders.ts";
import { caselleCollegate, GMAIL_GATEWAY, threadDaMessageId } from "../_shared/gmailCaselle.ts";
import { base64Bytes, base64Url, base64Utf8, catenaRiferimenti, componiMime, corpoInoltro, oggettoInoltro, oggettoRisposta, type AllegatoMime } from "../_shared/assistenteMime.ts";
import { emailValida } from "../_shared/assistenteProposte.ts";

// Invio email dell'Assistente AMG, SOLO dopo la conferma dell'utente nell'app.
// Controlli sul server (mai fidandosi dell'app o del modello):
//   - utente autenticato; casella permessa al suo profilo (senders.ts) e
//     realmente collegata a Gmail;
//   - destinatari solo fra contatti noti: rubrica aziende, email di clienti e
//     aziende, destinatari salvati per gli ordini, mittente/destinatari della
//     mail a cui si risponde o che si inoltra (letti dal servizio agente email
//     con il token dell'utente, non dall'app);
//   - idempotenza: l'id dell'azione (scelto dall'app una volta per bozza) si
//     registra PRIMA dell'invio in assistente_azioni; un secondo tocco o un
//     nuovo tentativo dopo un errore di rete restituisce l'esito registrato
//     senza inviare di nuovo;
//   - esito: "eseguita" solo con l'id del messaggio restituito da Gmail;
//     con errori 5xx o di rete "incerta" (controllare Posta inviata).

const AGENTE_URL = (Deno.env.get("AGENTE_EMAIL_URL") ?? "https://agente-email-production-8a790ff4.up.railway.app").replace(/\/+$/, "");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_ALLEGATI = 15 * 1024 * 1024;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

type Intestazioni = { casella: string; message_id: string; references: string[]; da: { nome: string | null; email: string } | null; a: string[]; cc: string[]; oggetto: string; ricevuta: string; contenuto: boolean; allegati: { indice: number; nome: string; mime: string; dimensione: number }[] };

async function agente(jwt: string, percorso: string, init?: RequestInit): Promise<Response> {
  return fetch(`${AGENTE_URL}${percorso}`, { ...init, headers: { Authorization: `Bearer ${jwt}`, ...(init?.body ? { "Content-Type": "application/json" } : {}) }, signal: AbortSignal.timeout(30_000) });
}

const esc = (v: string) => v.replace(/[%_\\]/g, (c) => `\\${c}`);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Metodo non consentito" }, 405);
  const authH = req.headers.get("Authorization") ?? "";
  const jwt = authH.replace(/^Bearer\s+/i, "");
  if (!jwt) return json({ error: "Accedi per inviare email." }, 401);
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const sb = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") ?? "", { global: { headers: { Authorization: `Bearer ${jwt}` } }, auth: { persistSession: false } });
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return json({ error: "Sessione scaduta. Accedi di nuovo." }, 401);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let b: any;
  try {
    b = await req.json();
  } catch {
    return json({ error: "Richiesta non valida." }, 400);
  }
  const azioneId = String(b?.azione_id ?? "");
  if (!UUID.test(azioneId)) return json({ error: "Identificativo dell'invio mancante." }, 400);

  // Già registrato: si restituisce l'esito, senza inviare di nuovo.
  const { data: esistente } = await sb.from("assistente_azioni").select("*").eq("id", azioneId).maybeSingle();
  if (esistente) return json({ azione: esistente, duplicato: true });

  const p = b?.email ?? {};
  const modo = p.modo === "risposta" || p.modo === "inoltro" ? p.modo : "nuova";
  const mailId = typeof p.mail_id === "string" && /^\d{1,18}$/.test(p.mail_id) ? p.mail_id : null;
  const casella = p.casella === "agenzia" ? "agenzia" : "personale";
  const norm = (l: unknown) => (Array.isArray(l) ? l : []).map((x) => String(x).trim().toLowerCase()).filter(Boolean);
  let a = norm(p.a);
  const cc = norm(p.cc);
  const corpoUtente = typeof p.corpo === "string" ? p.corpo.slice(0, 20000) : "";
  let oggetto = typeof p.oggetto === "string" ? p.oggetto.replace(/[\r\n]+/g, " ").trim().slice(0, 300) : "";
  const indici = (Array.isArray(p.allegati) ? p.allegati : []).map(Number).filter((x: number) => Number.isInteger(x) && x >= 0 && x < 60).slice(0, 10);
  if ([...a, ...cc].some((x) => !emailValida(x)) || a.length + cc.length > 40) return json({ error: "Controlla gli indirizzi dei destinatari." }, 400);
  if (corpoUtente.trim().length < 2) return json({ error: "Il testo dell'email è vuoto." }, 400);
  if (modo !== "nuova" && !mailId) return json({ error: "Manca la mail a cui rispondere o da inoltrare." }, 400);

  // Mail di partenza: intestazioni lette dal servizio agente email con il token dell'utente.
  let orig: Intestazioni | null = null;
  if (mailId) {
    const r = await agente(jwt, `/assistente/mail/${mailId}/intestazioni`).catch(() => null);
    if (!r || !r.ok) return json({ error: r?.status === 404 ? "Mail di partenza non trovata o contenuto non più conservato." : "Servizio email non raggiungibile: nessuna email inviata." }, r?.status === 404 ? 404 : 503);
    orig = await r.json();
    if (modo === "risposta" && !a.length && orig?.da?.email) a = [orig.da.email.toLowerCase()];
    if (!oggetto) oggetto = modo === "risposta" ? oggettoRisposta(orig?.oggetto ?? "") : oggettoInoltro(orig?.oggetto ?? "");
  }
  if (!a.length) return json({ error: "Manca il destinatario." }, 400);
  if (!oggetto) return json({ error: "Manca l'oggetto." }, 400);

  // Casella dell'agenzia non ancora attivata per l'assistente (scelta del titolare): solo con ASSISTENTE_CASELLA_AGENZIA=1.
  if (casella === "agenzia" && Deno.env.get("ASSISTENTE_CASELLA_AGENZIA") !== "1") return json({ error: "La casella dell'agenzia non è attiva per l'assistente: l'email può partire solo dalla tua casella personale. Nessuna email inviata." }, 403);

  // Casella: permessa al profilo e collegata a Gmail.
  const { data: membro } = await sb.from("agency_members").select("username, full_name").eq("user_id", user.id).eq("active", true).maybeSingle();
  const mittente = requiredSenderFor(membro?.username, casella);
  if (!mittente) return json({ error: casella === "personale" ? "Il tuo profilo non ha una casella personale autorizzata." : "Casella non autorizzata per il tuo profilo." }, 403);
  const { collegate, ultimoErrore, configurato } = await caselleCollegate();
  if (!configurato) return json({ error: "Gmail non è collegato sul server: nessuna email inviata." }, 503);
  const headers = collegate.get(mittente);
  if (!headers) {
    return json({ error: `La casella ${mittente} non è collegata a Gmail (connettore). Nessuna email inviata.`, caselle: allowedMailboxes(membro?.username).map((m) => ({ ...m, collegata: collegate.has(m.email) })), dettaglio: ultimoErrore?.status }, 412);
  }

  // Destinatari: solo contatti noti.
  const noti = new Set<string>([...collegate.keys()]);
  if (orig) for (const x of [orig.da?.email, ...orig.a, ...orig.cc]) if (x) noti.add(x.toLowerCase());
  const daVerificare = [...new Set([...a, ...cc])].filter((x) => !noti.has(x));
  await Promise.all(daVerificare.map(async (x) => {
    const v = esc(x);
    const [c1, c2, c3, c4] = await Promise.all([
      sb.from("aziende_email_contatti").select("id").ilike("email", v).limit(1),
      sb.from("aziende").select("id").ilike("email", v).limit(1),
      sb.from("clienti").select("id").or(`email.ilike.${v},pec.ilike.${v}`).limit(1),
      sb.from("clienti").select("id").contains("email_aggiuntive", [x]).limit(1),
    ]);
    let trovato = [c1, c2, c3, c4].some((r) => (r.data ?? []).length > 0);
    if (!trovato) {
      const { data: imp } = await sb.from("azienda_order_email_settings").select("id").or(`to_addresses.cs.{${x}},cc_addresses.cs.{${x}}`).limit(1);
      trovato = (imp ?? []).length > 0;
    }
    if (trovato) noti.add(x);
  }));
  const sconosciuti = [...a, ...cc].filter((x) => !noti.has(x));
  if (sconosciuti.length) return json({ error: `Questi indirizzi non sono fra i contatti del CRM: ${sconosciuti.join(", ")}. Salvali prima nella scheda del cliente o dell'azienda. Nessuna email inviata.`, sconosciuti }, 422);

  // Corpo e allegati (inoltro: messaggio originale citato).
  let corpo = corpoUtente;
  const allegati: AllegatoMime[] = [];
  if (orig && modo === "inoltro") {
    const d = await agente(jwt, `/mail/${mailId}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const testoOrig = d?.testo ? [d.testo.nuovo ?? "", d.testo.inoltro?.testo ?? "", d.testo.citato ?? ""].filter((x: string) => x.trim()).join("\n\n") : "(testo originale non disponibile)";
    corpo = corpoInoltro(corpoUtente, { da: orig.da ? `${orig.da.nome ?? ""} <${orig.da.email}>`.trim() : "N/D", data: new Date(orig.ricevuta).toLocaleString("it-IT", { timeZone: "Europe/Rome" }), oggetto: orig.oggetto, a: orig.a, testo: String(testoOrig).slice(0, 30000) });
  }
  if (orig && indici.length) {
    let totale = 0;
    for (const i of indici) {
      const info = orig.allegati.find((x) => x.indice === i);
      if (!info) return json({ error: `Allegato ${i} non trovato nella mail originale. Nessuna email inviata.` }, 400);
      totale += info.dimensione;
      if (totale > MAX_ALLEGATI) return json({ error: "Gli allegati superano 15 MB. Nessuna email inviata." }, 413);
      const r = await agente(jwt, `/mail/${mailId}/allegati/${i}`).catch(() => null);
      if (!r || !r.ok) return json({ error: `Allegato «${info.nome}» non disponibile. Nessuna email inviata.` }, 502);
      allegati.push({ nome: info.nome, mime: info.mime, base64: base64Bytes(new Uint8Array(await r.arrayBuffer())) });
    }
  }

  // Registrazione PRIMA dell'invio (chiave di idempotenza).
  const dati = { modo, mail_id: mailId, casella, mittente, a, cc, oggetto, corpo: corpoUtente, allegati: allegati.map((x) => x.nome), proposta_id: UUID.test(String(b?.proposta_id ?? "")) ? b.proposta_id : null };
  const conv = UUID.test(String(b?.conversazione_id ?? "")) ? b.conversazione_id : null;
  const { data: azione, error: errClaim } = await sb.from("assistente_azioni").insert({ id: azioneId, user_id: user.id, conversazione_id: conv, tipo: "email", stato: "in_esecuzione", dati }).select("*").single();
  if (errClaim) {
    if (errClaim.code === "23505") {
      const { data: gia } = await sb.from("assistente_azioni").select("*").eq("id", azioneId).maybeSingle();
      if (!gia) return json({ error: "Identificativo dell'invio non valido. Nessuna email inviata." }, 409);
      return json({ azione: gia, duplicato: true });
    }
    // Permesso "Invio email" negato o modalità consultazione (controllo del database, migrazione 0062).
    if (errClaim.code === "42501") return json({ error: "Invio email non autorizzato: attivalo in Impostazioni → Assistente. Nessuna email inviata." }, 403);
    return json({ error: "Impossibile registrare l'invio. Nessuna email inviata." }, 500);
  }
  const aggiorna = (campi: Record<string, unknown>) => sb.from("assistente_azioni").update(campi).eq("id", azioneId).select("*").single();

  const threadId = orig && modo === "risposta" && orig.casella.toLowerCase() === mittente ? await threadDaMessageId(headers, orig.message_id) : null;
  const mime = componiMime({
    da: mittente,
    nome: membro?.full_name ?? null,
    a,
    cc,
    oggetto,
    corpo,
    messageId: `${azioneId}@${mittente.split("@")[1]}`,
    inReplyTo: modo === "risposta" ? orig?.message_id : null,
    references: modo === "risposta" && orig ? catenaRiferimenti(orig.references, orig.message_id) : [],
    allegati,
  });
  try {
    const r = await fetch(`${GMAIL_GATEWAY}/users/me/messages/send`, { method: "POST", headers, body: JSON.stringify({ raw: base64Url(base64Utf8(mime)), ...(threadId ? { threadId } : {}) }), signal: AbortSignal.timeout(60_000) });
    if (!r.ok) {
      const det = (await r.text()).slice(0, 400);
      console.error(`assistente-email Gmail [${r.status}]: ${det}`);
      const incerto = r.status >= 500;
      const messaggio = incerto ? "Esito non confermato da Gmail: controlla Posta inviata prima di riprovare." : "Gmail ha rifiutato l'invio. Controlla il collegamento della casella.";
      const { data: agg } = await aggiorna({ stato: incerto ? "incerta" : "errore", errore: messaggio, esito: { http: r.status } });
      return json({ azione: agg ?? azione, error: messaggio }, incerto ? 202 : 502);
    }
    const res = await r.json();
    if (!res?.id) throw new Error("Gmail non ha restituito l'identificativo");
    const esito = { provider_message_id: res.id, thread_id: res.threadId ?? threadId, mittente, a, cc, oggetto, nella_conversazione: !!threadId || modo === "risposta", allegati: allegati.length };
    const { data: agg, error: errAgg } = await aggiorna({ stato: "eseguita", esito, errore: null, eseguita_at: new Date().toISOString() });
    if (mailId && modo === "risposta") {
      const segna = agente(jwt, `/assistente/mail/${mailId}/risposta`, { method: "POST", body: JSON.stringify({ provider_message_id: res.id }) }).catch((e) => console.error("segna risposta", e));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (globalThis as any).EdgeRuntime?.waitUntil?.(segna);
    }
    if (errAgg) return json({ azione: { ...azione, stato: "eseguita", esito }, avviso: "Email inviata da Gmail; registro da aggiornare. Non ripetere l'invio." }, 200);
    return json({ azione: agg });
  } catch (e) {
    console.error("assistente-email esito incerto", e);
    const messaggio = "Esito non confermato: controlla Posta inviata in Gmail prima di riprovare.";
    const { data: agg } = await aggiorna({ stato: "incerta", errore: messaggio });
    return json({ azione: agg ?? azione, error: messaggio }, 202);
  }
});
