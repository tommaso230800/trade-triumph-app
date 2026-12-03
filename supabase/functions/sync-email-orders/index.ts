import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { ImapFlow } from "npm:imapflow@1";
import { simpleParser } from "npm:mailparser@3";
import { createHash } from "node:crypto";
import { corsHeaders } from "../_shared/cors.ts";
import { requireUser } from "../_shared/requireUser.ts";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { resolveDataOwner } from "../_shared/agency.ts";
import { resolveAzienda } from "../_shared/resolveAzienda.ts";
import { resolveCliente } from "../_shared/resolveCliente.ts";
import { extract, type Attachment } from "./extract.ts";
import { orderDetails } from "./order.ts";
import type { Item } from "./classification.ts";

const mailboxes = [
  { address: "tommasosalti@gmail.com", secret: "GMAIL_APP_PASSWORD_1" },
  { address: "agenziamazzigroup@gmail.com", secret: "GMAIL_APP_PASSWORD_2" },
];
const digest = (input: string | Uint8Array) =>
  createHash("sha256").update(input).digest("hex");
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
const isOrder = (type: string) =>
  ["conferma", "proforma", "ordine"].includes(type);

async function prepare(
  db: SupabaseClient,
  user: string,
  owner: string,
  item: Item,
  file: Attachment | undefined,
  text: string,
  received: string,
  dry: boolean,
) {
  const company = await resolveAzienda(db, owner, item.mandante);
  const customer = await resolveCliente(
    db,
    owner,
    item.grossista,
    company.azienda_id,
    false,
  );
  const customerId =
    customer.candidati.length > 1 &&
    customer.candidati[0].score - customer.candidati[1].score < 0.1
      ? null
      : customer.cliente_id;
  const order = isOrder(item.tipo)
    ? await orderDetails(
        db,
        owner,
        company.azienda_id,
        customerId,
        item.riferimento,
        text,
        file,
        received,
      )
    : null;
  let attachment: string | null = null;
  if (file && !dry) {
    attachment = user + "/" + digest(file.content);
    const { error } = await db.storage
      .from("email-lavoro-private")
      .upload(attachment, file.content, {
        contentType: file.contentType,
        upsert: false,
      });
    if (
      error &&
      !["409", "Duplicate", "ResourceAlreadyExists"].includes(
        String("statusCode" in error ? error.statusCode : error.name),
      )
    )
      throw Error("Salvataggio allegato da riprovare");
  }
  const needsCompany = [
    "canvass",
    "proposta",
    "listino",
    "ordine",
    "conferma",
    "proforma",
    "sollecito",
  ].includes(item.tipo);
  return {
    ...item,
    azienda_id: company.azienda_id,
    cliente_id: customerId,
    ordine_id: order?.orderId ?? null,
    dettagli: [item.dettagli, order?.note].filter(Boolean).join("\n"),
    allegato: attachment,
    nome_file: file?.filename ?? null,
    verifica:
      item.verifica ||
      Boolean(
        order?.review ||
        ((item.mandante || needsCompany) && !company.azienda_id) ||
        (item.grossista && !customerId) ||
        (item.tipo === "sollecito" && !customerId),
      ),
  };
}

async function scan(
  db: SupabaseClient,
  user: string,
  owner: string,
  address: string,
  password: string,
  aiKey: string,
  dry: boolean,
) {
  const client = new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    auth: { user: address, pass: password },
    logger: false,
  });
  await client.connect();
  let examined = 0,
    items = 0;
  try {
    const lock = await client.getMailboxLock("INBOX");
    try {
      if (!client.mailbox) throw Error("Casella non disponibile");
      const epoch = String(client.mailbox.uidValidity);
      const table = "email_lavoro_cursori";
      const { data: cursor } = await db
        .from(table)
        .select("validita,ultimo_uid")
        .eq("user_id", user)
        .eq("casella", address)
        .maybeSingle()
        .throwOnError();
      let last = Number(cursor?.ultimo_uid ?? 0);
      if (!cursor || cursor.validita !== epoch) {
        // Start from today's arrivals. On an IMAP UID reset, replay recent messages using Message-ID deduplication.
        const first = await client.search(
          { since: new Date(Date.now() - (cursor ? 30 : 1) * 86400000) },
          { uid: true },
        );
        last =
          Array.isArray(first) && first.length
            ? first.reduce((min, uid) => Math.min(min, uid), first[0]) - 1
            : client.mailbox.uidNext - 1;
        if (!dry) {
          const values = { validita: epoch, ultimo_uid: last };
          if (cursor)
            await db
              .from(table)
              .update(values)
              .eq("user_id", user)
              .eq("casella", address)
              .eq("validita", cursor.validita)
              .throwOnError();
          else
            await db
              .from(table)
              .upsert(
                { user_id: user, casella: address, ...values },
                { onConflict: "user_id,casella", ignoreDuplicates: true },
              )
              .throwOnError();
        }
      }
      const found = await client.search(
        { uid: last + 1 + ":*" },
        { uid: true },
      );
      const ids = Array.isArray(found)
        ? found
            .filter((i) => i > last)
            .sort((a, b) => a - b)
            .slice(0, 8)
        : [];
      for (const uid of ids) {
        const msg = await client.fetchOne(
          String(uid),
          { source: true, envelope: true, internalDate: true },
          { uid: true },
        );
        const origin = digest(
          (msg && msg.envelope?.messageId) || address + "/" + epoch + "/" + uid,
        );
        const { data: already } = await db
          .from("email_lavoro_elementi")
          .select("id")
          .eq("user_id", user)
          .eq("origine", origin)
          .limit(1)
          .throwOnError();
        const results = [];
        if (msg && !already?.length) {
          if (!msg.source)
            throw Error("Testo del messaggio temporaneamente indisponibile");
          const parsed = await simpleParser(msg.source);
          const files: Attachment[] = (parsed.attachments ?? []).filter(
            (f) =>
              !f.related &&
              !/^message\//i.test(f.contentType) &&
              !/\.(?:eml|msg|mbox)$/i.test(f.filename ?? ""),
          );
          const received = new Date(
            msg.internalDate || parsed.date || Date.now(),
          ).toISOString();
          const text = parsed.text ?? "";
          const extracted = await extract(
            {
              from: parsed.from?.text ?? "",
              subject: parsed.subject ?? "",
              text,
              received,
              files,
            },
            aiKey,
          );
          for (const item of extracted)
            results.push(
              await prepare(
                db,
                user,
                owner,
                item,
                item.indice_file === null ? undefined : files[item.indice_file],
                text,
                received,
                dry,
              ),
            );
        }
        if (!dry)
          await db
            .rpc("registra_email_lavoro", {
              p_user: user,
              p_casella: address,
              p_validita: epoch,
              p_atteso: last,
              p_uid: uid,
              p_origine: origin,
              p_elementi: results,
            })
            .throwOnError();
        items += results.length;
        examined++;
        last = uid;
      }
    } finally {
      lock.release();
    }
  } finally {
    await client.logout();
  }
  return { esaminate: examined, elementi: items };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS")
    return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST")
    return json({ error: "Metodo non consentito" }, 405);
  const user = Deno.env.get("AGENTE_EMAIL_USER_ID");
  if (!user) return json({ error: "Profilo agente email da configurare" }, 503);
  if (authenticateCronRequest(req) !== null) {
    const auth = await requireUser(req, corsHeaders);
    if (auth instanceof Response) return auth;
    if (auth.userId !== user)
      return json({ error: "Profilo non abilitato" }, 403);
  }
  try {
    const db = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const { data: member } = await db
      .from("agency_members")
      .select("user_id")
      .eq("user_id", user)
      .eq("username_norm", "tommaso")
      .eq("active", true)
      .maybeSingle()
      .throwOnError();
    if (!member) return json({ error: "Profilo non abilitato" }, 403);
    const owner = await resolveDataOwner(db, user);
    const dry = (await req.json().catch(() => ({}))).dry_run === true;
    const aiKey = Deno.env.get("LOVABLE_API_KEY");
    if (!aiKey) return json({ error: "Classificatore da configurare" }, 503);
    const report = await Promise.all(
      mailboxes.map(async (box) => {
        const password = Deno.env.get(box.secret);
        if (!password)
          return {
            casella: box.address,
            errore: "Collegamento da configurare",
          };
        try {
          return {
            casella: box.address,
            ...(await scan(db, user, owner, box.address, password, aiKey, dry)),
          };
        } catch {
          return {
            casella: box.address,
            errore:
              "Lettura interrotta. Il prossimo controllo riprende dal messaggio non completato.",
          };
        }
      }),
    );
    return json({
      ok: report.every((r) => !("errore" in r)),
      dry_run: dry,
      report,
    });
  } catch {
    return json({ error: "Sincronizzazione non disponibile" }, 503);
  }
});
