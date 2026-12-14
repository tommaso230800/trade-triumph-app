// deno-lint-ignore-file no-explicit-any -- le righe con any sono segnate anche per eslint
// Posta di lavoro: legge la casella Gmail personale di UN profilo (username con
// casella in send-order-email/senders.ts → oggi solo "tommaso",
// tommasosalti@gmail.com), classifica ogni email e la collega ad azienda,
// cliente e ordine.
//
// Cosa fa da sola (decisione dell'agente, 03/12/2026):
// - conferma d'ordine con allegato: la aggancia all'ordine dell'app e confronta
//   righe, quantità, prezzi e importi con lo stesso motore della verifica
//   manuale (copia identica di src/lib/orderMatchEngine.ts). Se tutto torna
//   segna l'ordine come verificato, altrimenti avvisa con le differenze.
// - email urgenti: notifica push al solo proprietario; riepilogo giornaliero.
// Tutto il resto (canvass, listini, promemoria, ordini dei clienti, provvigioni,
// fatture, statistiche) viene solo PREPARATO: lo conferma l'agente dall'app.
//
// Azioni (POST JSON):
//   { action: "controlla" }                          utente autorizzato
//   { action: "rielabora", id }                       utente autorizzato
//   { action: "verifica_conferma", id, ordine_id }    utente autorizzato
//   chiamata programmata (LOVABLE_CRON_SECRET)        controlla + riepilogo
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { generateChatCompletion, GatewayError } from "npm:@lovable.dev/ai-gateway@0.1.11";
import type {} from "../classify-document/generated/models.d.ts";
import { corsHeaders } from "../_shared/cors.ts";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { resolveDataOwner } from "../_shared/agency.ts";
import { dispatchPending } from "../_shared/pushDispatch.ts";
import { resolveAzienda } from "../_shared/resolveAzienda.ts";
import { resolveCliente } from "../_shared/resolveCliente.ts";
import { cercaOrdineCandidato, type CandidatoOrdine } from "../_shared/matchOrdineCandidati.ts";
import { xlsxBytesToSheetText } from "../_shared/xlsxToCsv.ts";
import { confrontaOrdine, type CRMRiga, type PDFRiga, type ConfrontoEsito } from "../_shared/orderMatchEngineApp.ts";
import { PERSONAL_SENDERS } from "../send-order-email/senders.ts";
import { allegatoLeggibile, base64UrlToBytes, codiciOrdine, leggiMessaggio, queryPosta, type GmailMessage, type MessaggioLetto } from "./gmail.ts";
import { normalizzaClassificazione, promptSistema, testoAvviso, type Classificazione } from "./classifica.ts";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/google_mail/gmail/v1";
const BUCKET = "posta-lavoro";
const PRIMO_CONTROLLO_GIORNI = 7;
const MARGINE_GIORNI = 2;
const MAX_PER_GIRO = 6;
const TEMPO_MAX_MS = 100_000;
const MAX_ALLEGATO = 15 * 1024 * 1024;
const MAX_ALLEGATI = 8;
const MAX_ALLEGATO_AI = 8 * 1024 * 1024;
const TOLLERANZA_EURO = 0.05;
const GIORNI_FINESTRA = 10;
const RIEPILOGO_DALLE_ORE = 8;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

class ErroreGmail extends Error {
  constructor(message: string, public status: number) { super(message); }
}

type Ctx = {
  admin: SupabaseClient;
  url: string;
  serviceKey: string;
  userId: string; // proprietario della posta (righe personali)
  ownerId: string; // titolare dei dati d'agenzia (ordini, aziende, clienti)
  casella: string;
  gmail: Record<string, string>;
  aziendeNomi: string[];
};

type AllegatoSalvato = { id: string; nome: string; mime: string; bytes: Uint8Array; path: string };

// ---------- utilità ----------

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

const nomeSicuro = (n: string) => n.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "allegato";
const oggiRoma = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(new Date());
const oraRoma = () => Number(new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", hour12: false }).format(new Date()));
const isFoglio = (a: { nome: string; mime: string }) => /\.(xlsx|xls)$/i.test(a.nome) || a.mime.includes("spreadsheet") || a.mime.includes("ms-excel");
const isPdf = (a: { nome: string; mime: string }) => /\.pdf$/i.test(a.nome) || a.mime === "application/pdf";

async function gmailGet<T>(ctx: Pick<Ctx, "gmail">, path: string): Promise<T> {
  const res = await fetch(`${GATEWAY_URL}${path}`, { headers: ctx.gmail });
  if (!res.ok) {
    const dettagli = await res.text().catch(() => "");
    console.error(`Gmail ${path.split("?")[0]} [${res.status}]: ${dettagli.slice(0, 300)}`);
    if (res.status === 401 || res.status === 403) {
      throw new ErroreGmail("Il collegamento Gmail non permette di leggere la posta. Ricollega la casella concedendo anche la lettura.", res.status);
    }
    throw new ErroreGmail(`Gmail non disponibile (${res.status}). Riprova tra poco.`, res.status);
  }
  return await res.json() as T;
}

async function callFunction(ctx: Ctx, name: string, body: unknown) {
  const res = await fetch(`${ctx.url}/functions/v1/${name}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${ctx.serviceKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out?.error || `${name} ha risposto ${res.status}`);
  return out;
}

/** Profilo autorizzato: membro attivo con casella personale in senders.ts. */
async function profiloPosta(admin: SupabaseClient, userId?: string): Promise<{ userId: string; casella: string } | null> {
  let q = admin.from("agency_members").select("user_id, username").eq("active", true);
  if (userId) q = q.eq("user_id", userId);
  const { data } = await q;
  for (const m of data ?? []) {
    const casella = PERSONAL_SENDERS[String(m.username ?? "").trim().toLowerCase()];
    if (casella) return { userId: m.user_id as string, casella };
  }
  return null;
}

/** Intestazioni del collegamento Gmail che corrisponde alla casella richiesta. */
async function collegamentoGmail(casella: string): Promise<Record<string, string>> {
  const gatewayKey = Deno.env.get("LOVABLE_API_KEY");
  const keys = ["GOOGLE_MAIL_API_KEY_1", "GOOGLE_MAIL_API_KEY_2", "GOOGLE_MAIL_API_KEY", "AGENCY_GOOGLE_MAIL_API_KEY"]
    .map((n) => Deno.env.get(n)).filter((v, i, all): v is string => !!v && all.indexOf(v) === i);
  if (!gatewayKey || keys.length === 0) throw new ErroreGmail("Gmail non è collegato.", 503);
  for (const connectionKey of keys) {
    const headers = { Authorization: `Bearer ${gatewayKey}`, "X-Connection-Api-Key": connectionKey };
    try {
      const res = await fetch(`${GATEWAY_URL}/users/me/profile`, { headers });
      if (!res.ok) continue;
      const address = String((await res.json()).emailAddress ?? "").toLowerCase();
      if (address === casella) return headers;
    } catch { /* prova il collegamento successivo */ }
  }
  throw new ErroreGmail(`La casella ${casella} non risulta collegata.`, 412);
}

async function preparaCtx(admin: SupabaseClient, url: string, serviceKey: string, profilo: { userId: string; casella: string }): Promise<Ctx> {
  const [ownerId, gmail] = await Promise.all([resolveDataOwner(admin, profilo.userId), collegamentoGmail(profilo.casella)]);
  const { data: aziende } = await admin.from("aziende").select("nome").eq("user_id", ownerId).is("deleted_at", null);
  return { admin, url, serviceKey, userId: profilo.userId, ownerId, casella: profilo.casella, gmail, aziendeNomi: (aziende ?? []).map((a) => a.nome as string) };
}

// ---------- abbinamenti deterministici ----------

/** Azienda dal mittente: rubrica email per azienda o email dell'azienda. */
async function aziendaDaMittente(ctx: Ctx, email: string | null): Promise<string | null> {
  if (!email) return null;
  const { data: rubrica } = await ctx.admin.from("aziende_email_contatti").select("azienda_id").eq("user_id", ctx.ownerId).ilike("email", email).limit(2);
  const ids = [...new Set((rubrica ?? []).map((r) => r.azienda_id as string))];
  if (ids.length === 1) return ids[0];
  const { data: az } = await ctx.admin.from("aziende").select("id").eq("user_id", ctx.ownerId).ilike("email", email).is("deleted_at", null).limit(2);
  return az && az.length === 1 ? (az[0].id as string) : null;
}

async function clienteDaMittente(ctx: Ctx, email: string | null): Promise<string | null> {
  if (!email) return null;
  const { data } = await ctx.admin.from("clienti").select("id").eq("user_id", ctx.ownerId).ilike("email", email).is("deleted_at", null).limit(2);
  return data && data.length === 1 ? (data[0].id as string) : null;
}

// ---------- allegati ----------

async function salvaAllegati(ctx: Ctx, postaId: string, m: MessaggioLetto): Promise<AllegatoSalvato[]> {
  const salvati: AllegatoSalvato[] = [];
  for (const [i, a] of m.allegati.entries()) {
    let saltato: string | null = null;
    if (i >= MAX_ALLEGATI) saltato = `oltre ${MAX_ALLEGATI} allegati`;
    else if (!allegatoLeggibile(a)) saltato = "formato non letto dall'app";
    else if (a.dimensione > MAX_ALLEGATO) saltato = "oltre 15 MB";
    if (saltato) {
      await ctx.admin.from("posta_lavoro_allegati").insert({ user_id: ctx.userId, posta_id: postaId, nome_file: a.nome, mime_type: a.mime, dimensione: a.dimensione, saltato_motivo: saltato });
      continue;
    }
    const data = a.attachmentId
      ? (await gmailGet<{ data?: string }>(ctx, `/users/me/messages/${m.gmailId}/attachments/${a.attachmentId}`)).data ?? ""
      : a.dataInline ?? "";
    const bytes = base64UrlToBytes(data);
    if (bytes.byteLength > MAX_ALLEGATO) {
      await ctx.admin.from("posta_lavoro_allegati").insert({ user_id: ctx.userId, posta_id: postaId, nome_file: a.nome, mime_type: a.mime, dimensione: bytes.byteLength, saltato_motivo: "oltre 15 MB" });
      continue;
    }
    const path = `${ctx.userId}/${postaId}/${i}-${nomeSicuro(a.nome)}`;
    const { error: upErr } = await ctx.admin.storage.from(BUCKET).upload(path, bytes, { contentType: a.mime, upsert: true });
    if (upErr) throw new Error(`Allegato ${a.nome}: ${upErr.message}`);
    const { data: row, error } = await ctx.admin.from("posta_lavoro_allegati")
      .insert({ user_id: ctx.userId, posta_id: postaId, nome_file: a.nome, mime_type: a.mime, dimensione: bytes.byteLength, storage_path: path })
      .select("id").single();
    if (error) throw error;
    salvati.push({ id: row.id as string, nome: a.nome, mime: a.mime, bytes, path });
  }
  return salvati;
}

async function allegatiDaArchivio(ctx: Ctx, postaId: string): Promise<AllegatoSalvato[]> {
  const { data } = await ctx.admin.from("posta_lavoro_allegati").select("id, nome_file, mime_type, storage_path").eq("posta_id", postaId).not("storage_path", "is", null);
  const out: AllegatoSalvato[] = [];
  for (const r of data ?? []) {
    const { data: blob } = await ctx.admin.storage.from(BUCKET).download(r.storage_path as string);
    if (blob) out.push({ id: r.id as string, nome: r.nome_file as string, mime: (r.mime_type as string) ?? "application/octet-stream", bytes: new Uint8Array(await blob.arrayBuffer()), path: r.storage_path as string });
  }
  return out;
}

// ---------- classificazione AI ----------

async function classifica(ctx: Ctx, m: MessaggioLetto, allegati: AllegatoSalvato[]): Promise<Classificazione> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const media: any[] = [];
  const fogli: string[] = [];
  let bytesAI = 0;
  for (const a of allegati) {
    if (isFoglio(a)) {
      try { fogli.push(`--- ${a.nome} ---\n${xlsxBytesToSheetText(a.bytes).slice(0, 15000)}`); } catch { /* foglio non leggibile */ }
      continue;
    }
    if (media.length >= 2 || bytesAI + a.bytes.byteLength > MAX_ALLEGATO_AI) continue;
    bytesAI += a.bytes.byteLength;
    if (isPdf(a)) media.push({ type: "file", file: { filename: a.nome, file_data: `data:application/pdf;base64,${bytesToBase64(a.bytes)}` } });
    else if (/^image\/(png|jpeg)$/.test(a.mime)) media.push({ type: "image_url", image_url: { url: `data:${a.mime};base64,${bytesToBase64(a.bytes)}` } });
    else if (/\.csv$/i.test(a.nome)) fogli.push(`--- ${a.nome} ---\n${new TextDecoder().decode(a.bytes).slice(0, 15000)}`);
  }
  const testo = [
    `Da: ${m.mittenteNome ?? ""} <${m.mittenteEmail ?? ""}>`,
    `A: ${m.destinatari ?? ""}`,
    `Data: ${m.ricevutaAt}`,
    `Oggetto: ${m.oggetto ?? ""}`,
    `Allegati: ${m.allegati.map((a) => a.nome).join(", ") || "nessuno"}`,
    "",
    m.testo.slice(0, 15000),
    ...fogli,
  ].join("\n");
  let result;
  try {
    result = await generateChatCompletion({
      model: "google/gemini-3-flash-preview",
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: promptSistema(ctx.aziendeNomi, ctx.casella) },
        { role: "user", content: [{ type: "text", text: testo }, ...media] },
      ],
    });
  } catch (e) {
    if (e instanceof GatewayError) throw new Error(`Lettura AI non riuscita: ${e.message}`);
    throw e;
  }
  const raw = result.choices?.[0]?.message?.content;
  let parsed: unknown = {};
  try { parsed = JSON.parse(typeof raw === "string" ? raw.replace(/^```(json)?|```$/g, "").trim() : "{}"); } catch { parsed = {}; }
  return normalizzaClassificazione(parsed, m.allegati.map((a) => a.nome));
}

// ---------- conferme d'ordine ----------

async function righeCRM(ctx: Ctx, ordineId: string): Promise<CRMRiga[]> {
  // Stessa lettura di loadCRMRighe (src/hooks/useOrdiniConferme.tsx).
  const { data, error } = await ctx.admin
    .from("ordini_righe")
    .select("id, prodotto_id, quantita_cartoni, quantita_pezzi, prezzo_unitario, sc1, sc2, sc3, is_omaggio, prodotti(nome, codice, pezzi_per_cartone)")
    .eq("ordine_id", ordineId);
  if (error) throw error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data || []).map((r: any) => ({
    id: r.id,
    prodotto_id: r.prodotto_id,
    prodotto_nome: r.prodotti?.nome ?? null,
    prodotto_codice: r.prodotti?.codice ?? null,
    quantita_cartoni: Number(r.quantita_cartoni ?? 0),
    quantita_pezzi: Number(r.quantita_pezzi ?? 0),
    pezzi_per_cartone: Number(r.prodotti?.pezzi_per_cartone ?? 1) || 1,
    prezzo_unitario: Number(r.prezzo_unitario ?? 0),
    sc1: Number(r.sc1 ?? 0),
    sc2: Number(r.sc2 ?? 0),
    sc3: Number(r.sc3 ?? 0),
    is_omaggio: !!r.is_omaggio,
  }));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function righePDF(ordineEstratto: any): PDFRiga[] {
  // Stessa mappatura di VerificaConfermaDialog.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (ordineEstratto?.righe || []).map((r: any) => ({
    codice_prodotto: r.codice_prodotto ?? null,
    nome_prodotto: r.nome_prodotto ?? "",
    quantita_cartoni: Number(r.quantita_cartoni ?? 0),
    pezzi_per_cartone: Number(r.pezzi_per_cartone ?? 0),
    prezzo_per_cartone: Number(r.prezzo_per_cartone ?? 0),
    sc1: Number(r.sc1 ?? 0),
    sc2: Number(r.sc2 ?? 0),
    sc3: Number(r.sc3 ?? 0),
    is_omaggio: !!r.is_omaggio,
    importo_riga: Number(r.importo_riga ?? 0),
  }));
}

async function leggiOrdineDaDocumento(ctx: Ctx, a: AllegatoSalvato) {
  const body = isFoglio(a)
    ? { sheetText: xlsxBytesToSheetText(a.bytes), fileName: a.nome }
    : { fileBase64: bytesToBase64(a.bytes), mimeType: a.mime || "application/pdf", fileName: a.nome };
  const res = await callFunction(ctx, "parse-order-multi", body);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const parsed = res?.data as { document_type?: string; orders?: any[] } | undefined;
  return parsed?.document_type === "order" && parsed.orders?.length ? parsed.orders[0] : null;
}

/** Ordini possibili quando l'abbinamento automatico non è certo (stessa finestra di date). */
async function ordiniPossibili(ctx: Ctx, aziendaId: string | null, clienteId: string | null, data: string): Promise<CandidatoOrdine[]> {
  if (!aziendaId && !clienteId) return [];
  const d = new Date(data);
  const dal = new Date(d.getTime() - GIORNI_FINESTRA * 86400000).toISOString().slice(0, 10);
  const al = new Date(d.getTime() + GIORNI_FINESTRA * 86400000).toISOString().slice(0, 10);
  let q = ctx.admin.from("ordini").select("id, codice, data_ordine, totale").eq("user_id", ctx.ownerId).neq("status", "annullato")
    .is("deleted_at", null).gte("data_ordine", dal).lte("data_ordine", al).order("data_ordine", { ascending: false }).limit(8);
  if (aziendaId) q = q.eq("azienda_id", aziendaId);
  if (clienteId) q = q.eq("cliente_id", clienteId);
  const { data: rows } = await q;
  return (rows ?? []).map((o) => ({ ordine_id: o.id as string, codice: o.codice as string, data_ordine: o.data_ordine as string | null, totale: Number(o.totale), score: 0 }));
}

/** Ordine inviato da questa casella nella stessa conversazione Gmail. */
async function ordineDaConversazione(ctx: Ctx, threadId: string | null): Promise<string | null> {
  if (!threadId) return null;
  try {
    const thread = await gmailGet<{ messages?: { id: string }[] }>(ctx, `/users/me/threads/${threadId}?format=minimal`);
    const ids = (thread.messages ?? []).map((x) => x.id);
    if (!ids.length) return null;
    const { data } = await ctx.admin.from("order_email_sends").select("ordine_id").eq("user_id", ctx.ownerId).in("provider_message_id", ids).limit(5);
    const ordini = [...new Set((data ?? []).map((r) => r.ordine_id as string))];
    return ordini.length === 1 ? ordini[0] : null;
  } catch {
    return null;
  }
}

type EsitoVerifica = { conferma_id: string; codice: string; cfr: ConfrontoEsito; perfetta: boolean };

/** Confronta la conferma con l'ordine, archivia il documento nell'ordine e salva l'esito. */
async function verificaSuOrdine(ctx: Ctx, ordineId: string, allegato: AllegatoSalvato, pdf: PDFRiga[]): Promise<EsitoVerifica> {
  const { data: ordine, error: oErr } = await ctx.admin.from("ordini").select("id, codice, azienda_id, cliente_id, verificato_conferma").eq("id", ordineId).eq("user_id", ctx.ownerId).single();
  if (oErr || !ordine) throw new Error("Ordine non trovato");
  const cfr = confrontaOrdine(await righeCRM(ctx, ordineId), pdf);

  // Documento dentro l'ordine (stesso archivio della verifica manuale).
  const path = `${ctx.ownerId}/ordine/${crypto.randomUUID()}-${nomeSicuro(allegato.nome)}`;
  let documentoId: string | null = null;
  const { error: upErr } = await ctx.admin.storage.from("documenti").upload(path, allegato.bytes, { contentType: allegato.mime, upsert: false });
  if (!upErr) {
    const { data: doc } = await ctx.admin.from("documenti").insert({
      user_id: ctx.ownerId,
      entita: "ordine",
      entita_id: ordineId,
      tipo: "conferma_ordine",
      nome_file: allegato.nome,
      storage_path: path,
      mime_type: allegato.mime,
      dimensione: allegato.bytes.byteLength,
      hash_sha256: await sha256Hex(allegato.bytes),
      company_id: ordine.azienda_id,
      customer_id: ordine.cliente_id,
      association_status: "manual",
      stato_elaborazione: "archiviato",
      note: "Dalla posta di lavoro",
    }).select("id").single();
    documentoId = (doc?.id as string) ?? null;
  }

  const perfetta = cfr.righe_ok > 0 && cfr.righe_diff === 0 && cfr.righe_mancanti === 0 && cfr.righe_extra === 0;
  const { data: conferma, error: cErr } = await ctx.admin.from("ordini_conferme").insert({
    user_id: ctx.ownerId,
    ordine_id: ordineId,
    documento_id: documentoId,
    nome_sorgente: allegato.nome,
    esito: cfr,
    score: cfr.score,
    righe_ok: cfr.righe_ok,
    righe_diff: cfr.righe_diff,
    righe_mancanti: cfr.righe_mancanti,
    righe_extra: cfr.righe_extra,
    note: "Confronto automatico dalla posta di lavoro",
    verificato_manualmente: false,
  }).select("id").single();
  if (cErr) throw cErr;
  if (perfetta && !ordine.verificato_conferma) {
    await ctx.admin.from("ordini").update({ verificato_conferma: true, verificato_conferma_at: new Date().toISOString() }).eq("id", ordineId);
  }
  return { conferma_id: conferma.id as string, codice: ordine.codice as string, cfr, perfetta };
}

function testoEsito(v: EsitoVerifica): string {
  if (v.perfetta) return `Agganciata a ${v.codice}: ${v.cfr.righe_ok} righe, quantità e prezzi corrispondono. Ordine segnato come verificato.`;
  const parti = [
    v.cfr.righe_diff ? (v.cfr.righe_diff === 1 ? "1 riga diversa" : `${v.cfr.righe_diff} righe diverse`) : "",
    v.cfr.righe_mancanti ? (v.cfr.righe_mancanti === 1 ? "1 riga mancante nella conferma" : `${v.cfr.righe_mancanti} righe mancanti nella conferma`) : "",
    v.cfr.righe_extra ? (v.cfr.righe_extra === 1 ? "1 riga in più nella conferma" : `${v.cfr.righe_extra} righe in più nella conferma`) : "",
  ].filter(Boolean);
  return `Agganciata a ${v.codice}: ${parti.join(", ") || "da controllare"}.`;
}

async function gestisciConferma(ctx: Ctx, m: MessaggioLetto, c: Classificazione, allegati: AllegatoSalvato[], aziendaId: string | null, clienteId: string | null) {
  const documenti = allegati.filter((a) => isPdf(a) || isFoglio(a))
    .sort((a, b) => (a.nome === c.allegato_principale ? -1 : b.nome === c.allegato_principale ? 1 : 0))
    .slice(0, 2);
  if (!documenti.length) {
    return { stato: "da_rivedere", esito: "Conferma d'ordine senza documento allegato: controlla il testo." };
  }
  for (const doc of documenti) {
    const estratto = await leggiOrdineDaDocumento(ctx, doc);
    if (!estratto) continue;
    const pdf = righePDF(estratto);
    const az = aziendaId ?? (await resolveAzienda(ctx.admin, ctx.ownerId, estratto.azienda_nome ?? c.azienda)).azienda_id;
    const cl = clienteId ?? (await resolveCliente(ctx.admin, ctx.ownerId, estratto.cliente_nome ?? c.cliente, az, false)).cliente_id;
    const dataDoc = estratto.data_ordine || m.ricevutaAt.slice(0, 10);

    // 1) codice ordine dell'app citato, 2) stessa conversazione dell'ordine inviato, 3) ricerca per azienda/cliente/data/importo
    let ordineId: string | null = null;
    const codici = codiciOrdine(m.oggetto, m.testo, c.codice_ordine, JSON.stringify(estratto));
    if (codici.length) {
      const { data } = await ctx.admin.from("ordini").select("id").eq("user_id", ctx.ownerId).in("codice", codici).is("deleted_at", null);
      if (data && data.length === 1) ordineId = data[0].id as string;
    }
    if (!ordineId) ordineId = await ordineDaConversazione(ctx, m.threadId);
    let candidati: CandidatoOrdine[] = [];
    if (!ordineId) {
      const ricerca = await cercaOrdineCandidato(ctx.admin, {
        userId: ctx.ownerId, aziendaId: az, clienteId: cl, dataDocumento: dataDoc,
        imponibileTotale: Number(estratto.imponibile_totale) || 0, giorniFinestra: GIORNI_FINESTRA, tolleranzaEuro: TOLLERANZA_EURO,
      });
      if (ricerca.esito === "trovato") ordineId = ricerca.candidato.ordine_id;
      else candidati = ricerca.esito === "ambiguo" ? ricerca.candidati : await ordiniPossibili(ctx, az, cl, dataDoc);
    }
    const patchAbbinamento = { azienda_id: az, cliente_id: cl };
    if (!ordineId) {
      return {
        ...patchAbbinamento,
        stato: "da_rivedere",
        esito: candidati.length ? `Conferma d'ordine: ${candidati.length === 1 ? "1 ordine possibile" : `${candidati.length} ordini possibili`}, scegli quello giusto.` : "Conferma d'ordine: nessun ordine corrispondente nell'app.",
        dati_extra: { conferma: { allegato_id: doc.id, candidati, totale_documento: Number(estratto.imponibile_totale) || null } },
      };
    }
    const v = await verificaSuOrdine(ctx, ordineId, doc, pdf);
    return {
      ...patchAbbinamento,
      ordine_id: ordineId,
      conferma_id: v.conferma_id,
      stato: v.perfetta ? "fatta" : "da_rivedere",
      esito: testoEsito(v),
      urgente: !v.perfetta,
      motivo_urgenza: v.perfetta ? null : `La conferma di ${v.codice} non torna: ${testoEsito(v).split(": ").slice(1).join(": ")}`,
      dati_extra: { conferma: { allegato_id: doc.id, delta_totale: v.cfr.delta_totale, totale_crm: v.cfr.totale_crm, totale_pdf: v.cfr.totale_pdf } },
    };
  }
  return { stato: "da_rivedere", esito: "Gli allegati non sembrano una conferma d'ordine leggibile: controlla tu." };
}

// ---------- elaborazione di un'email ----------

async function avvisa(ctx: Ctx, postaId: string, row: { oggetto: string | null; mittente: string | null; motivo: string | null; riepilogo: string | null; ordine_id?: string | null; cliente_id?: string | null; azienda_id?: string | null }) {
  const t = testoAvviso(row);
  const { error } = await ctx.admin.rpc("enqueue_notifica", {
    p_event_key: `posta:${postaId}`, p_categoria: "posta", p_recipients: [ctx.userId],
    p_titolo: t.titolo, p_testo: t.testo, p_link: `/posta?email=${postaId}`,
    p_ordine_id: row.ordine_id ?? null, p_cliente_id: row.cliente_id ?? null, p_azienda_id: row.azienda_id ?? null,
    p_cliente_nome: null, p_azienda_nome: null, p_importo: null, p_metadata: { tipo: "email_urgente" }, p_push_mode: "push",
  });
  if (error) console.error("Avviso posta:", error.message);
}

async function analizza(ctx: Ctx, postaId: string, m: MessaggioLetto, allegati: AllegatoSalvato[]) {
  const c = await classifica(ctx, m, allegati);
  const aziendaMittente = await aziendaDaMittente(ctx, m.mittenteEmail);
  const azienda = aziendaMittente ?? (c.azienda ? (await resolveAzienda(ctx.admin, ctx.ownerId, c.azienda)).azienda_id : null);
  const clienteMittente = aziendaMittente ? null : await clienteDaMittente(ctx, m.mittenteEmail);
  const cliente = clienteMittente ?? (c.cliente ? (await resolveCliente(ctx.admin, ctx.ownerId, c.cliente, azienda, false)).cliente_id : null);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let patch: Record<string, any> = {
    categoria: c.categoria, riepilogo: c.riepilogo, azienda_id: azienda, cliente_id: cliente,
    urgente: c.urgente, motivo_urgenza: c.motivo_urgenza, stato: c.categoria === "non_lavoro" ? "ignorata" : "da_rivedere",
    esito: c.categoria === "non_lavoro" ? "Non sembra di lavoro" : null, errore: null,
  };
  let datiExtra: Record<string, unknown> = {};
  if (c.categoria === "conferma_ordine") {
    const { dati_extra, ...resto } = await gestisciConferma(ctx, m, c, allegati, azienda, cliente) as Record<string, unknown> & { dati_extra?: Record<string, unknown> };
    patch = { ...patch, ...resto, urgente: Boolean(resto.urgente ?? c.urgente), motivo_urgenza: (resto.motivo_urgenza as string | null) ?? c.motivo_urgenza };
    datiExtra = dati_extra ?? {};
  }
  patch.dati = { classificazione: c, ...datiExtra };
  const { error } = await ctx.admin.from("posta_lavoro").update(patch).eq("id", postaId);
  if (error) throw error;
  if (patch.urgente) {
    await avvisa(ctx, postaId, { oggetto: m.oggetto, mittente: m.mittenteNome ?? m.mittenteEmail, motivo: patch.motivo_urgenza, riepilogo: c.riepilogo, ordine_id: patch.ordine_id, cliente_id: patch.cliente_id, azienda_id: patch.azienda_id });
  }
}

async function elaboraNuova(ctx: Ctx, gmailId: string): Promise<"elaborata" | "saltata" | "errore"> {
  const msg = await gmailGet<GmailMessage>(ctx, `/users/me/messages/${gmailId}?format=full`);
  const m = leggiMessaggio(msg);
  const propria = m.mittenteEmail === ctx.casella;
  const { data: row, error } = await ctx.admin.from("posta_lavoro").insert({
    user_id: ctx.userId, casella: ctx.casella, gmail_id: m.gmailId, thread_id: m.threadId, message_id: m.messageId,
    mittente_email: m.mittenteEmail, mittente_nome: m.mittenteNome, destinatari: m.destinatari, oggetto: m.oggetto,
    anteprima: m.anteprima, corpo: propria ? null : m.testo.slice(0, 20000), ricevuta_at: m.ricevutaAt,
    categoria: propria ? "non_lavoro" : "da_classificare", stato: propria ? "ignorata" : "da_rivedere",
    esito: propria ? "Inviata da te" : null,
  }).select("id").single();
  if (error) {
    if ((error as { code?: string }).code === "23505") return "saltata"; // già letta (giro parallelo)
    throw error;
  }
  if (propria) return "saltata";
  const postaId = row.id as string;
  try {
    const allegati = await salvaAllegati(ctx, postaId, m);
    await analizza(ctx, postaId, m, allegati);
    return "elaborata";
  } catch (e) {
    const errore = e instanceof Error ? e.message : String(e);
    await ctx.admin.from("posta_lavoro").update({ stato: "errore", errore }).eq("id", postaId);
    if (e instanceof ErroreGmail) throw e;
    return "errore";
  }
}

async function rielabora(ctx: Ctx, postaId: string) {
  const { data: row } = await ctx.admin.from("posta_lavoro").select("id, gmail_id").eq("id", postaId).eq("user_id", ctx.userId).single();
  if (!row) throw new Error("Email non trovata");
  const msg = await gmailGet<GmailMessage>(ctx, `/users/me/messages/${row.gmail_id}?format=full`);
  const m = leggiMessaggio(msg);
  let allegati = await allegatiDaArchivio(ctx, postaId);
  if (!allegati.length && m.allegati.length) {
    await ctx.admin.from("posta_lavoro_allegati").delete().eq("posta_id", postaId);
    allegati = await salvaAllegati(ctx, postaId, m);
  }
  await ctx.admin.from("posta_lavoro").update({ corpo: m.testo.slice(0, 20000), stato: "da_rivedere", errore: null }).eq("id", postaId);
  try {
    await analizza(ctx, postaId, m, allegati);
  } catch (e) {
    const errore = e instanceof Error ? e.message : String(e);
    await ctx.admin.from("posta_lavoro").update({ stato: "errore", errore }).eq("id", postaId);
    throw e;
  }
}

/** L'agente ha scelto l'ordine: confronto automatico con l'allegato già salvato. */
async function verificaConfermaScelta(ctx: Ctx, postaId: string, ordineId: string) {
  const { data: row } = await ctx.admin.from("posta_lavoro").select("id, dati, urgente").eq("id", postaId).eq("user_id", ctx.userId).single();
  if (!row) throw new Error("Email non trovata");
  const allegati = (await allegatiDaArchivio(ctx, postaId)).filter((a) => isPdf(a) || isFoglio(a));
  const preferito = (row.dati as { conferma?: { allegato_id?: string } })?.conferma?.allegato_id;
  allegati.sort((a, b) => (a.id === preferito ? -1 : b.id === preferito ? 1 : 0));
  for (const doc of allegati) {
    const estratto = await leggiOrdineDaDocumento(ctx, doc);
    if (!estratto) continue;
    const v = await verificaSuOrdine(ctx, ordineId, doc, righePDF(estratto));
    const patch = {
      ordine_id: ordineId, conferma_id: v.conferma_id, stato: v.perfetta ? "fatta" : "da_rivedere", esito: testoEsito(v),
      dati: { ...(row.dati as Record<string, unknown>), conferma: { allegato_id: doc.id, delta_totale: v.cfr.delta_totale, totale_crm: v.cfr.totale_crm, totale_pdf: v.cfr.totale_pdf } },
    };
    await ctx.admin.from("posta_lavoro").update(patch).eq("id", postaId);
    return { esito: patch.esito, perfetta: v.perfetta, conferma_id: v.conferma_id };
  }
  throw new Error("Nessun allegato leggibile come conferma d'ordine.");
}

// ---------- giro di controllo ----------

async function controlla(ctx: Ctx, inizio: number) {
  const { data: stato } = await ctx.admin.from("posta_lavoro_stato").select("*").eq("user_id", ctx.userId).maybeSingle();
  const dopo = stato?.ultimo_controllo
    ? new Date(new Date(stato.ultimo_controllo as string).getTime() - MARGINE_GIORNI * 86400000)
    : new Date(Date.now() - PRIMO_CONTROLLO_GIORNI * 86400000);
  const ids: string[] = [];
  let pageToken = "";
  for (let pagina = 0; pagina < 3; pagina++) {
    const q = new URLSearchParams({ q: queryPosta(dopo), maxResults: "50" });
    if (pageToken) q.set("pageToken", pageToken);
    const res = await gmailGet<{ messages?: { id: string }[]; nextPageToken?: string }>(ctx, `/users/me/messages?${q}`);
    ids.push(...(res.messages ?? []).map((x) => x.id));
    if (!res.nextPageToken) break;
    pageToken = res.nextPageToken;
  }
  const note = new Set<string>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await ctx.admin.from("posta_lavoro").select("gmail_id").eq("user_id", ctx.userId).in("gmail_id", ids.slice(i, i + 100));
    for (const r of data ?? []) note.add(r.gmail_id as string);
  }
  // Gmail elenca dalla più recente: si elaborano prima le più vecchie.
  const nuove = ids.filter((id) => !note.has(id)).reverse();
  let elaborate = 0, errori = 0, fatte = 0;
  for (const id of nuove) {
    if (fatte >= MAX_PER_GIRO || Date.now() - inizio > TEMPO_MAX_MS) break;
    fatte++;
    const r = await elaboraNuova(ctx, id);
    if (r === "elaborata") elaborate++;
    if (r === "errore") errori++;
  }
  const restanti = nuove.length - fatte;
  const ora = new Date().toISOString();
  const { data: ultima } = await ctx.admin.from("posta_lavoro").select("ricevuta_at").eq("user_id", ctx.userId).order("ricevuta_at", { ascending: false }).limit(1).maybeSingle();
  await ctx.admin.from("posta_lavoro_stato").upsert({
    user_id: ctx.userId, casella: ctx.casella,
    // Il punto di partenza avanza solo quando non resta nulla da leggere.
    ultimo_controllo: restanti > 0 ? stato?.ultimo_controllo ?? null : ora,
    ultima_ricevuta: ultima?.ricevuta_at ?? null,
    ultimo_esito: `${elaborate} nuove${errori ? `, ${errori} con errore` : ""}${restanti ? `, ${restanti} ancora da leggere` : ""}`,
    ultimo_errore: null, updated_at: ora,
  });
  return { nuove: elaborate, errori, restanti };
}

async function riepilogoGiornaliero(ctx: Ctx) {
  if (oraRoma() < RIEPILOGO_DALLE_ORE) return 0;
  const oggi = oggiRoma();
  const { data: stato } = await ctx.admin.from("posta_lavoro_stato").select("riepilogo_inviato_il").eq("user_id", ctx.userId).maybeSingle();
  if (stato?.riepilogo_inviato_il === oggi) return 0;
  const { count } = await ctx.admin.from("posta_lavoro").select("id", { count: "exact", head: true })
    .eq("user_id", ctx.userId).eq("stato", "da_rivedere").neq("categoria", "non_lavoro");
  await ctx.admin.from("posta_lavoro_stato").update({ riepilogo_inviato_il: oggi }).eq("user_id", ctx.userId);
  if (!count) return 0;
  const { error } = await ctx.admin.rpc("enqueue_notifica", {
    p_event_key: `posta_riepilogo:${ctx.userId}:${oggi}`, p_categoria: "posta", p_recipients: [ctx.userId],
    p_titolo: "Posta di lavoro", p_testo: count === 1 ? "1 email da sistemare" : `${count} email da sistemare`, p_link: "/posta",
    p_ordine_id: null, p_cliente_id: null, p_azienda_id: null, p_cliente_nome: null, p_azienda_nome: null, p_importo: null,
    p_metadata: { tipo: "riepilogo_giornaliero", da_sistemare: count }, p_push_mode: "push",
  });
  if (error) console.error("Riepilogo posta:", error.message);
  return 1;
}

async function registraErrore(admin: SupabaseClient, profilo: { userId: string; casella: string }, errore: string) {
  await admin.from("posta_lavoro_stato").upsert({ user_id: profilo.userId, casella: profilo.casella, ultimo_errore: errore, updated_at: new Date().toISOString() });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Metodo non consentito" }, 405);
  // Dismessa: la posta è gestita dall'Agente email (Railway) e la pagina non esiste più.
  // Si ferma qui anche se una chiamata programmata la richiama ancora, così non legge Gmail
  // e non consuma crediti AI. Tabelle e storico restano intatti. Per riattivarla senza
  // modificare il codice: variabile POSTA_LAVORO_ATTIVA=1 sulla funzione.
  if (Deno.env.get("POSTA_LAVORO_ATTIVA") !== "1") {
    return json({ ok: true, dismessa: true, messaggio: "Posta di lavoro dismessa: la posta è gestita dall'Agente email." });
  }
  const inizio = Date.now();
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const admin = createClient(url, serviceKey);

  // Chiamata programmata (segreto cron) oppure utente con casella personale.
  const programmata = authenticateCronRequest(req) === null;
  let profilo: { userId: string; casella: string } | null = null;
  if (programmata) {
    profilo = await profiloPosta(admin);
    if (!profilo) return json({ ok: true, nota: "Nessun profilo con posta di lavoro" });
  } else {
    const auth = req.headers.get("Authorization");
    if (!auth) return json({ error: "Accesso richiesto." }, 401);
    const client = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") ?? "", { global: { headers: { Authorization: auth } } });
    const { data: { user } } = await client.auth.getUser();
    if (!user) return json({ error: "Sessione scaduta. Accedi di nuovo." }, 401);
    profilo = await profiloPosta(admin, user.id);
    if (!profilo) return json({ error: "La posta di lavoro è disponibile solo per il profilo autorizzato." }, 403);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let body: any = {};
  try { body = await req.json(); } catch { body = {}; }
  const action = programmata ? "controlla" : String(body?.action ?? "controlla");

  try {
    const ctx = await preparaCtx(admin, url, serviceKey, profilo);
    if (action === "controlla") {
      const r = await controlla(ctx, inizio);
      const riepilogo = programmata ? await riepilogoGiornaliero(ctx) : 0;
      await dispatchPending(admin, 50).catch((e) => console.error("Invio notifiche:", e));
      return json({ ok: true, ...r, riepilogo });
    }
    if (action === "rielabora") {
      if (typeof body.id !== "string") return json({ error: "Email mancante" }, 400);
      await rielabora(ctx, body.id);
      await dispatchPending(admin, 50).catch(() => undefined);
      return json({ ok: true });
    }
    if (action === "verifica_conferma") {
      if (typeof body.id !== "string" || typeof body.ordine_id !== "string") return json({ error: "Email o ordine mancante" }, 400);
      return json({ ok: true, ...(await verificaConfermaScelta(ctx, body.id, body.ordine_id)) });
    }
    return json({ error: "Azione non riconosciuta" }, 400);
  } catch (e) {
    const errore = e instanceof Error ? e.message : String(e);
    console.error("posta-lavoro:", errore);
    if (e instanceof ErroreGmail) await registraErrore(admin, profilo, errore);
    return json({ error: errore }, e instanceof ErroreGmail ? (e.status === 412 ? 412 : 502) : 500);
  }
});
