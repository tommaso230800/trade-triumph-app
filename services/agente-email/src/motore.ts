// Il ciclo dell'agente:
//   1. acquisisci: per ogni casella (una alla volta, lock su database) legge i
//      messaggi nuovi e li salva; il cursore avanza nella STESSA transazione in
//      cui il messaggio è salvato, quindi un riavvio riprende dal punto giusto.
//   2. elabora: prende un messaggio alla volta con lease (FOR UPDATE SKIP
//      LOCKED), lo analizza e registra le azioni (outbox); un errore rimanda
//      solo quel messaggio, con attese crescenti, senza fermare gli altri.
//   3. applica: ogni azione va al CRM con una chiave univoca; se il worker si
//      ferma a metà, la ripetizione restituisce ciò che esiste già.

import { createHash } from "node:crypto";
import { config, type ConfigCasella } from "./config.ts";
import { interprete } from "./ai.ts";
import { Crm } from "./crm.ts";
import { impostazioni, salvaFile, sql, leggiFile, type Impostazioni } from "./db.ts";
import { rifiutiOrdine } from "./analisi/rifiuto.ts";
import { leggiMessaggio } from "./analisi/mime.ts";
import { datiRicerca } from "./assistente-regole.ts";
import { idDa, ordineDaVerificare, pianifica, type Analisi, type Correzioni, type CrmLettura, type Filo } from "./analisi/piano.ts";
import { stessoFilo } from "./analisi/testo.ts";
import { NON_PRODOTTO } from "./analisi/catalogo.ts";
import { aggiungiGiorni } from "./analisi/date.ts";
import { descriviErroreImap, leggiNuovi } from "./sorgenti/imap.ts";
import type { Contesto, Messaggio } from "./tipi.ts";

const ATTESE_MINUTI = [1, 5, 15, 60, 180, 720];

/** Solo per il collaudo del riavvio (caso 9): il processo si ferma dopo aver scritto nel CRM e prima di segnarlo. */
export const guasti = { fermaDopoApplica: false };

function log(...a: unknown[]) {
  console.log(new Date().toISOString(), ...a);
}

function messageIdDaGrezzo(raw: Buffer): string {
  const testa = raw.subarray(0, Math.min(raw.length, 64 * 1024)).toString("latin1").split(/\r?\n\r?\n/)[0];
  const m = /^message-id:\s*(<[^>\r\n]+>|[^\s\r\n]+)/im.exec(testa.replace(/\r?\n[ \t]+/g, " "));
  return m ? m[1].trim() : `<sha-${createHash("sha256").update(raw).digest("hex").slice(0, 32)}@senza-id>`;
}

/** Salva un messaggio grezzo (o solo l'avanzamento del cursore) in una transazione. */
export async function registra(casella: string, uidvalidity: bigint, uid: number, ricevuta: Date, raw: Buffer, lotto: string | null = null): Promise<"nuovo" | "duplicato" | "gia" | "saltato"> {
  return sql.begin(async (tx) => {
    let esito: "nuovo" | "duplicato" | "gia" | "saltato" = "saltato";
    if (raw.length) {
      const sha = createHash("sha256").update(raw).digest("hex");
      const mid = messageIdDaGrezzo(raw);
      await salvaFile(tx, sha, "message/rfc822", raw);
      // Stessa mail già ricevuta (altra casella, inoltro identico, seconda lettura).
      const [prima] = await tx<{ id: bigint }[]>`select id from agente.messaggi where message_id = ${mid} and stato <> 'duplicato' and (casella, uidvalidity, uid) <> (${casella}, ${uidvalidity}, ${uid}) order by id limit 1`;
      const r = await tx`
        insert into agente.messaggi (casella, uidvalidity, uid, message_id, ricevuta, raw_sha, stato, duplicato_di, lotto)
        values (${casella}, ${uidvalidity}, ${uid}, ${mid}, ${ricevuta}, ${sha}, ${prima ? "duplicato" : "in_coda"}, ${prima?.id ?? null}, ${lotto})
        on conflict (casella, uidvalidity, uid) do nothing returning id`;
      esito = r.length === 0 ? "gia" : prima ? "duplicato" : "nuovo";
    }
    if (casella !== "prova") {
      await tx`update agente.caselle set uidvalidity = ${uidvalidity},
        ultimo_uid = case when uidvalidity is distinct from ${uidvalidity} then ${uid} else greatest(ultimo_uid, ${uid}) end,
        aggiornato_at = now() where indirizzo = ${casella}`;
    }
    return esito;
  });
}

/** Lettura di una casella, con lock: due esecuzioni sovrapposte non leggono due volte. */
export async function acquisisci(c: ConfigCasella): Promise<{ nuovi: number; saltata?: string }> {
  const [stato] = await sql<{ attiva: boolean; uidvalidity: bigint | null; ultimo_uid: bigint; lettura_dal: Date | null }[]>`select attiva, uidvalidity, ultimo_uid, lettura_dal from agente.caselle where indirizzo = ${c.indirizzo}`;
  if (!c.password) {
    await sql`update agente.caselle set stato = 'non_collegata', prossima_esecuzione = null where indirizzo = ${c.indirizzo}`;
    return { nuovi: 0, saltata: "password per le app mancante" };
  }
  if (!stato?.attiva) {
    await sql`update agente.caselle set stato = 'pronta', prossima_esecuzione = null where indirizzo = ${c.indirizzo}`;
    return { nuovi: 0, saltata: "casella non attivata" };
  }
  const riservata = await sql.reserve();
  const [{ ok }] = await riservata<{ ok: boolean }[]>`select pg_try_advisory_lock(hashtext(${"agente-email:casella:" + c.indirizzo})) as ok`;
  if (!ok) {
    riservata.release();
    return { nuovi: 0, saltata: "lettura già in corso" };
  }
  const [es] = await sql<{ id: bigint }[]>`insert into agente.esecuzioni (casella) values (${c.indirizzo}) returning id`;
  try {
    const dal = stato.lettura_dal ?? new Date();
    if (!stato.lettura_dal) await sql`update agente.caselle set lettura_dal = ${dal} where indirizzo = ${c.indirizzo}`;
    let nuovi = 0;
    await leggiNuovi(c, { uidvalidity: stato.uidvalidity, ultimoUid: stato.ultimo_uid, dal }, async (m, uv) => {
      if ((await registra(c.indirizzo, uv, m.uid, m.ricevuta, m.raw)) === "nuovo") nuovi++;
    });
    await sql`update agente.caselle set stato = 'attiva', ultimo_ok = now(), prossima_esecuzione = now() + ${config.intervalloMinuti + " minutes"}::interval where indirizzo = ${c.indirizzo}`;
    await sql`update agente.esecuzioni set finita = now(), nuovi = ${nuovi} where id = ${es.id}`;
    return { nuovi };
  } catch (e) {
    const msg = descriviErroreImap(e as Error);
    await sql`update agente.caselle set stato = 'errore', ultimo_errore = ${msg}, ultimo_errore_at = now(), prossima_esecuzione = now() + ${config.intervalloMinuti + " minutes"}::interval where indirizzo = ${c.indirizzo}`;
    await sql`update agente.esecuzioni set finita = now(), errore = ${msg} where id = ${es.id}`;
    log("lettura", c.indirizzo, msg);
    return { nuovi: 0 };
  } finally {
    await riservata`select pg_advisory_unlock(hashtext(${"agente-email:casella:" + c.indirizzo}))`;
    riservata.release();
  }
}

// ── Elaborazione ─────────────────────────────────────────────────────────────

type RigaMessaggio = { id: bigint; casella: string; raw_sha: string | null; ricevuta: Date; correzioni: Correzioni; lotto: string | null; tentativi: number };

async function prendiMessaggio(soloProva: boolean): Promise<RigaMessaggio | null> {
  const [m] = await sql<RigaMessaggio[]>`
    update agente.messaggi m set stato = 'in_lavoro', lease_fino = now() + ${config.leaseSecondi + " seconds"}::interval,
      tentativi = m.tentativi + 1, aggiornato_at = now()
    where m.id = (
      select id from agente.messaggi
      where ((stato in ('in_coda','errore') and prossimo_tentativo <= now() and tentativi < ${config.maxTentativi})
         or (stato = 'in_lavoro' and lease_fino < now()))
      ${soloProva ? sql`and lotto is not null` : sql``}
      order by ricevuta, id
      for update skip locked
      limit 1)
    returning m.id, m.casella, m.raw_sha, m.ricevuta, m.correzioni, m.lotto, m.tentativi`;
  return m ?? null;
}

export type Ambiente = { imp: Impostazioni; crm: Crm; ctx: Contesto };

export async function ambiente(): Promise<Ambiente | null> {
  const imp = await impostazioni();
  if (!imp.crm_token || !imp.titolare_id) return null;
  const crm = new Crm(imp.crm_token);
  const ctx = await crm.contesto();
  // Abbinamenti scelti a mano (memoria del bot): valgono per tutte le mail della stessa mandante.
  const abb = await sql<{ azienda_id: string; testo: string; prodotto_id: string | null }[]>`select azienda_id::text, testo, prodotto_id::text from agente.abbinamenti`;
  ctx.abbinamenti = {};
  // prodotto_id vuoto = voce "non è un prodotto" scelta da Tommaso.
  for (const r of abb) (ctx.abbinamenti[r.azienda_id] ??= {})[r.testo] = r.prodotto_id ?? NON_PRODOTTO;
  // Riferimenti esterni già confermati (numero di conferma della mandante, rif. del cliente → ordine).
  ctx.riferimenti = await sql<NonNullable<Contesto["riferimenti"]>>`select azienda_id::text, tipo, valore, ordine_id::text from agente.riferimenti`;
  return { imp, crm, ctx };
}

/** Ordini e bozze che il bot ha già creato (non in prova), da mail della stessa conversazione. */
async function filiLocali(oggetto: string): Promise<Filo[]> {
  const righe = await sql<{ chiave: string; tipo: "ordine" | "bozza_ordine"; oggetto: string | null; ordine_id: string | null; bozza_id: string | null; azienda_id: string | null; cliente_id: string | null; data: string | null; ricevuta: Date }[]>`
    select a.chiave, a.tipo, m.oggetto,
      coalesce(a.risultato->>'ordine_id', a.payload->'ordine'->>'id') as ordine_id,
      coalesce(a.risultato->>'bozza_id', a.payload->'bozza'->>'id') as bozza_id,
      a.payload->>'azienda_id' as azienda_id, a.payload->>'cliente_id' as cliente_id,
      coalesce(a.payload->'ordine'->>'data_ordine', a.payload->'bozza'->'payload'->'formData'->>'data_ordine') as data, m.ricevuta
    from agente.azioni a join agente.messaggi m on m.id = a.messaggio_id
    where a.stato = 'applicata' and a.tipo in ('ordine','bozza_ordine') and a.lotto is null
      and m.ricevuta > now() - interval '180 days'
    order by m.ricevuta desc limit 500`;
  return righe
    .filter((r) => r.oggetto && stessoFilo(r.oggetto, oggetto))
    .map((r) => ({ chiave: r.chiave, tipo: r.tipo, oggetto: r.oggetto!, ordine_id: r.ordine_id, bozza_id: r.bozza_id, azienda_id: r.azienda_id, cliente_id: r.cliente_id, data: r.data ?? r.ricevuta.toISOString().slice(0, 10) }));
}

/** Letture per la pianificazione: CRM + memoria locale delle conversazioni. */
export function lettura(amb: Ambiente): CrmLettura {
  return { ordini: (f) => amb.crm.ordini(f), scadenze: (n) => amb.crm.scadenze(n), fili: filiLocali };
}

export async function analizzaGrezzo(raw: Buffer, ricevuta: Date, amb: Ambiente, lotto: string | null, correzioni: Correzioni = {}): Promise<{ msg: Messaggio; analisi: Analisi; rifiuti: ReturnType<typeof rifiutiOrdine> }> {
  const msg = await leggiMessaggio(raw, ricevuta);
  // Non classificare la proforma allegata a un rifiuto come un nuovo ordine.
  const rifiuti = rifiutiOrdine(msg.da.email, raw);
  if (rifiuti.length) {
    return { msg, rifiuti, analisi: {
      categoria: "informativa", motivi: ["Mancata consegna di un’email ordine"],
      mittente: msg.da.email, mittenteEffettivo: null, inoltratoDa: null,
      mandante: null, grossista: null, scadenza: null, segnali: [], documenti: [], azioni: [],
    } };
  }
  const analisi = await pianifica(msg, amb.ctx, lettura(amb), {
    caselle: config.caselle.map((c) => c.indirizzo),
    preferenze: { ora: amb.imp.ora_richiamo, anticipoGiorni: amb.imp.anticipo_giorni },
    lotto,
    correzioni,
    ai: interprete(),
  });
  return { msg, analisi, rifiuti };
}

/** Analisi da conservare: niente payload CRM (stanno nelle azioni). */
function analisiDaSalvare(a: Analisi) {
  return { ...a, azioni: a.azioni.map(({ crm: _crm, ...x }) => x) };
}

export async function elaboraUno(m: RigaMessaggio, amb: Ambiente): Promise<void> {
  try {
    const file = m.raw_sha ? await leggiFile(m.raw_sha) : null;
    if (!file) throw new Error("Messaggio originale non più disponibile");
    const { msg, analisi, rifiuti } = await analizzaGrezzo(file.contenuto, m.ricevuta, amb, m.lotto, m.correzioni);
    const simula = amb.imp.modalita_prova && !m.lotto;
    if (!simula && !m.lotto && !config.demo && config.caselle.some(c => c.indirizzo === m.casella)) {
      for (const r of rifiuti) {
        await amb.crm.registraRifiuto(m.casella, r.messageId, r.destinatario);
      }
    }
    await sostituzioni(m, msg, analisi, amb);
    const chiavi = analisi.azioni.map((a) => a.chiave);
    await sql.begin(async (tx) => {
      for (const az of analisi.azioni) {
        const all = az.allegato != null ? msg.allegati[az.allegato] : null;
        if (all) await salvaFile(tx, all.sha256, all.mime, all.contenuto);
        const stato = az.soloCoda || !az.crm ? "in_coda" : simula ? "simulata" : "da_applicare";
        await tx`
          insert into agente.azioni (chiave, messaggio_id, tipo, titolo, dove, stato, da_verificare, correggibile, candidati, abbinare, payload, allegato_sha, lotto)
          values (${az.chiave}, ${m.id}, ${az.tipo}, ${az.titolo}, ${az.dove}, ${stato}, ${az.daVerificare}, ${az.correggibile}, ${az.candidati ? sql.json(az.candidati) : null}, ${az.abbinare?.length ? sql.json(az.abbinare as never) : null}, ${az.crm ? sql.json(az.crm as never) : null}, ${all?.sha256 ?? null}, ${m.lotto})
          on conflict (chiave) do update set
            titolo = excluded.titolo, dove = excluded.dove, stato = excluded.stato, da_verificare = excluded.da_verificare,
            correggibile = excluded.correggibile, candidati = excluded.candidati, abbinare = excluded.abbinare, payload = excluded.payload,
            allegato_sha = excluded.allegato_sha, errore = null
          where agente.azioni.messaggio_id = excluded.messaggio_id and agente.azioni.stato in ('da_applicare','in_coda','simulata','errore')`;
        // Le righe da abbinare servono solo alla coda: si aggiornano anche sulle azioni già applicate.
        await tx`update agente.azioni set abbinare = ${az.abbinare?.length ? sql.json(az.abbinare as never) : null} where chiave = ${az.chiave} and messaggio_id = ${m.id}`;
        // Conferma già collegata all'ordine: rileggendo il PDF (es. lettore migliorato) si aggiornano le
        // differenze mostrate in coda. Nel CRM non cambia nulla.
        if (/^(conferma|conferma-manuale):/.test(az.chiave)) {
          await tx`update agente.azioni set titolo = ${az.titolo}, da_verificare = ${az.daVerificare}, candidati = ${az.candidati ? sql.json(az.candidati) : null}
            where chiave = ${az.chiave} and messaggio_id = ${m.id} and stato = 'applicata'`;
        }
      }
      // Dopo una correzione: le proposte precedenti non più valide escono dalla coda.
      await tx`delete from agente.azioni where messaggio_id = ${m.id} and stato in ('da_applicare','in_coda','simulata','errore') and not (chiave = any(${chiavi}))`;
      // Assistente AMG: testo cercabile, tipo e "da rispondere" (null per posta personale e pubblicità).
      const ric = datiRicerca(msg, analisi, config.caselle.map((c) => c.indirizzo));
      await tx`update agente.messaggi set analisi = ${sql.json(analisiDaSalvare(analisi) as never)}, categoria = ${analisi.categoria},
        mittente = ${analisi.mittenteEffettivo ?? analisi.mittente}, oggetto = ${msg.oggetto.slice(0, 300)},
        testo_ricerca = ${ric.testo}, etichette = ${ric.etichette}, da_rispondere = ${ric.daRispondere}, aggiornato_at = now() where id = ${m.id}`;
    });
    await applicaAzioni(amb.crm, m.id);
    const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from agente.azioni where messaggio_id = ${m.id} and stato = 'errore'`;
    if (n > 0) throw new Error(`${n} azion${n === 1 ? "e" : "i"} non applicat${n === 1 ? "a" : "e"} al CRM`);
    await sql`update agente.messaggi set stato = 'fatto', errore = null, lease_fino = null, aggiornato_at = now() where id = ${m.id}`;
    // Posta personale e pubblicità: non si conserva il contenuto.
    if (analisi.categoria === "personale" || analisi.categoria === "pubblicita") await scartaContenuto(m.id);
  } catch (e) {
    const attesa = ATTESE_MINUTI[Math.min(m.tentativi - 1, ATTESE_MINUTI.length - 1)];
    const msg = (e as Error).message.slice(0, 300);
    log("elaborazione", String(m.id), msg);
    await sql`update agente.messaggi set stato = 'errore', errore = ${msg}, lease_fino = null,
      prossimo_tentativo = now() + ${attesa + " minutes"}::interval, aggiornato_at = now() where id = ${m.id}`;
  }
}

const righeCanoniche = (righe: unknown) =>
  (Array.isArray(righe) ? righe : []).map((r: { prodotto_id?: string; quantita_cartoni?: number; quantita_pezzi?: number }) => `${r.prodotto_id}:${Number(r.quantita_cartoni) || 0}:${Number(r.quantita_pezzi) || 0}`).sort().join("|");

/**
 * Rielaborazione dopo un abbinamento a mano: la bozza già creata da questo documento non si
 * duplica. Se ora l'ordine è completo, nasce l'ordine e la bozza si chiude; se resta una bozza
 * con righe diverse, nasce una nuova versione che sostituisce la precedente.
 */
async function sostituzioni(m: RigaMessaggio, msg: Messaggio, analisi: Analisi, amb: Ambiente) {
  const precedenti = await sql<{ chiave: string; allegato_sha: string | null; bozza_id: string | null; righe: unknown }[]>`
    select chiave, allegato_sha, coalesce(risultato->>'bozza_id', payload->'bozza'->>'id') as bozza_id, payload->'bozza'->'payload'->'righe' as righe
    from agente.azioni where messaggio_id = ${m.id} and stato = 'applicata' and tipo = 'bozza_ordine'
      and lotto is not distinct from ${m.lotto} and coalesce(risultato->>'bozza_sostituita_da', '') = ''
    order by applicata_at desc nulls last`;
  if (!precedenti.length) return;
  for (const az of analisi.azioni) {
    if (!az.crm || (az.tipo !== "ordine" && az.tipo !== "bozza_ordine")) continue;
    const sha = az.allegato != null ? (msg.allegati[az.allegato]?.sha256 ?? null) : null;
    const vecchia = precedenti.find((p) => p.allegato_sha === sha && p.bozza_id);
    if (!vecchia) continue;
    // Bozza già salvata come ordine nell'app: niente di nuovo nel CRM, si corregge l'ordine.
    const data = String((az.crm.ordine as { data_ordine?: string } | undefined)?.data_ordine ?? (az.crm.bozza as { payload?: { formData?: { data_ordine?: string } } } | undefined)?.payload?.formData?.data_ordine ?? msg.ricevuta.toISOString().slice(0, 10));
    const salvata = (await amb.crm.ordini({ azienda: (az.crm.azienda_id as string | null) ?? null, cliente: (az.crm.cliente_id as string | null) ?? null, dal: aggiungiGiorni(data, -60), al: aggiungiGiorni(data, 60), codice: null }))
      .find((o) => o.fonti.includes(vecchia.chiave));
    if (salvata) {
      az.crm = null;
      az.soloCoda = true;
      az.titolo = `Bozza già salvata come ordine ${salvata.codice ?? ""}: correggi l'ordine`.replace(/\s+/g, " ");
      az.daVerificare = `La bozza di questa mail è già diventata l'ordine ${salvata.codice ?? ""}: le righe abbinate ora vanno corrette lì`.replace(/\s+/g, " ");
      continue;
    }
    if (az.tipo === "ordine") {
      if (!az.crm.chiudi_bozza) az.crm.chiudi_bozza = vecchia.bozza_id;
      continue;
    }
    const bozza = az.crm.bozza as { id: string; payload: { righe: unknown } };
    const nuove = righeCanoniche(bozza.payload.righe);
    if (nuove === righeCanoniche(vecchia.righe)) {
      // Nessun cambiamento: resta la bozza già creata (stessa chiave = già applicata).
      if (vecchia.chiave !== az.chiave) az.chiave = az.crm.chiave = vecchia.chiave;
      continue;
    }
    const base = az.chiave.replace(/:v[0-9a-f]{16}$/, "");
    const chiave = `${base}:v${createHash("sha256").update(nuove).digest("hex").slice(0, 16)}`;
    const id = idDa(chiave);
    az.chiave = chiave;
    az.crm.chiave = chiave;
    bozza.id = id;
    az.crm.sostituisce_bozza = vecchia.bozza_id;
    const n = az.crm.notifica as { evento?: string; link?: string } | undefined;
    if (n) Object.assign(n, { evento: `agente_email:verifica:${chiave}`, link: `/ordini?bozza=${id}` });
    az.titolo = `${az.titolo} (sostituisce la bozza precedente)`;
  }
}

async function scartaContenuto(id: bigint) {
  await sql.begin(async (tx) => {
    const [r] = await tx<{ raw_sha: string | null }[]>`select raw_sha from agente.messaggi where id = ${id} for update`;
    await tx`update agente.messaggi set raw_sha = null where id = ${id}`;
    if (r?.raw_sha) await tx`delete from agente.file f where f.sha256 = ${r.raw_sha} and not exists (select 1 from agente.messaggi where raw_sha = f.sha256) and not exists (select 1 from agente.azioni where allegato_sha = f.sha256)`;
  });
}

async function verifica(crm: Crm, ordine: string): Promise<string> {
  const esito = await crm.verificaOrdine(ordine).catch((e) => `errore: ${(e as Error).message.slice(0, 120)}`);
  if (esito !== "verificato" && esito !== "gia_verificato") log("verifica ordine", ordine, esito);
  return esito;
}

/** Azioni già applicate prima della verifica automatica (o con la 0047 non ancora attiva). */
let ultimaVerificaArretrati = 0;
export async function verificaArretrati(crm: Crm) {
  // Al massimo ogni 10 minuti: finché la 0047 manca, una sola chiamata a vuoto.
  if (Date.now() - ultimaVerificaArretrati < 10 * 60_000) return;
  ultimaVerificaArretrati = Date.now();
  const righe = await sql<{ chiave: string; payload: Record<string, unknown> }[]>`
    select chiave, payload from agente.azioni
    where stato = 'applicata' and tipo in ('conferma','ordine') and lotto is null and payload ? 'conferma'
      and (risultato->>'verificato' is null or risultato->>'verificato' = 'non_disponibile' or risultato->>'verificato' like 'errore%')`;
  for (const r of righe) {
    const ordine = ordineDaVerificare(r.payload);
    if (!ordine) continue;
    const esito = await verifica(crm, ordine);
    if (esito === "non_disponibile") return; // 0047 non ancora applicata: si riprova al prossimo giro
    if (esito.startsWith("errore")) continue;
    await sql`update agente.azioni set risultato = coalesce(risultato, '{}'::jsonb) || ${sql.json({ verificato: esito } as never)} where chiave = ${r.chiave}`;
  }
}

/** Dopo un collegamento conferma → ordine: riferimenti esterni ricordati, PDF sull'ordine, archivio "da abbinare" chiuso. */
async function dopoCollegamento(crm: Crm, a: { chiave: string; messaggio_id: bigint; allegato_sha: string | null; payload: Record<string, unknown> }, risultato: Record<string, unknown>) {
  const conf = a.payload.conferma as { ordine_id?: string } | undefined;
  const ordine = (typeof risultato.ordine_id === "string" ? risultato.ordine_id : null) ?? conf?.ordine_id ?? null;
  if (!ordine || !conf) return;
  const azienda = typeof a.payload.azienda_id === "string" ? a.payload.azienda_id : null;
  const rif = Array.isArray(a.payload.riferimenti_esterni) ? (a.payload.riferimenti_esterni as { tipo: string; valore: string }[]) : [];
  if (azienda && !a.payload.lotto) {
    for (const r of rif) {
      if (!["conferma_mandante", "rif_cliente"].includes(r.tipo) || !r.valore) continue;
      // Una scelta a mano non viene mai sovrascritta da un abbinamento automatico.
      await sql`insert into agente.riferimenti (azienda_id, tipo, valore, ordine_id, messaggio_id) values (${azienda}, ${r.tipo}, ${r.valore}, ${ordine}, ${a.messaggio_id})
        on conflict (azienda_id, tipo, valore) do update set ordine_id = excluded.ordine_id, messaggio_id = excluded.messaggio_id, creato_at = now()
        where not agente.riferimenti.manuale`;
    }
  }
  const doc = a.payload.documento as { entita?: string } | undefined;
  if (doc?.entita === "ordine" && typeof risultato.documento_id === "string") {
    risultato.documento_spostato = await crm.spostaDocumento(risultato.documento_id, ordine).catch((e) => `errore: ${(e as Error).message.slice(0, 120)}`);
  }
  // La conferma era "da abbinare": ora è collegata, l'archivio esce dalla coda.
  await sql`update agente.azioni set da_verificare = null, risultato = coalesce(risultato, '{}'::jsonb) || ${sql.json({ abbinata_con: a.chiave } as never)}
    where messaggio_id = ${a.messaggio_id} and chiave <> ${a.chiave}
      and (chiave like 'conferma-archivio:%' or chiave like 'illeggibile:%' or chiave like 'conferma-da-abbinare:%' or chiave like 'conferma-ambigua:%')
      and (${a.allegato_sha}::text is null or allegato_sha is null or allegato_sha = ${a.allegato_sha})`;
}

export async function applicaAzioni(crm: Crm, messaggioId?: bigint, soloProva = false) {
  const azioni = await sql<{ chiave: string; messaggio_id: bigint; allegato_sha: string | null; payload: Record<string, unknown> }[]>`
    select chiave, messaggio_id, allegato_sha, payload from agente.azioni
    where (stato = 'da_applicare' or (stato = 'errore' and tentativi < ${config.maxTentativi})) and payload is not null
      ${messaggioId != null ? sql`and messaggio_id = ${messaggioId}` : sql``}
      ${soloProva ? sql`and lotto is not null` : sql``}
    order by creato_at, chiave`;
  for (const a of azioni) {
    try {
      const risultato = await crm.applica(a.payload);
      // Ordine nato dalla conferma di una bozza da email: la bozza si chiude (se non l'hai modificata).
      const bozza = typeof a.payload.chiudi_bozza === "string" ? a.payload.chiudi_bozza : null;
      if (bozza && typeof risultato.ordine_id === "string") {
        risultato.bozza_chiusa = await crm.chiudiBozza(bozza, risultato.ordine_id).catch((e) => `errore: ${(e as Error).message.slice(0, 120)}`);
        if (risultato.bozza_chiusa !== "chiusa") log("bozza", bozza, risultato.bozza_chiusa);
      }
      // Bozza rifatta dopo un abbinamento a mano: la precedente si chiude (se non l'hai modificata).
      const sostituita = typeof a.payload.sostituisce_bozza === "string" ? a.payload.sostituisce_bozza : null;
      if (sostituita && typeof risultato.bozza_id === "string") {
        risultato.bozza_precedente = await crm.sostituisciBozza(sostituita, risultato.bozza_id).catch((e) => `errore: ${(e as Error).message.slice(0, 120)}`);
        if (risultato.bozza_precedente !== "chiusa") log("bozza", sostituita, risultato.bozza_precedente);
      }
      // Conferma o proforma della mandante abbinata all'ordine: l'ordine è verificato.
      const daVerificare = ordineDaVerificare(a.payload);
      if (daVerificare) risultato.verificato = await verifica(crm, daVerificare);
      if (a.payload.conferma) await dopoCollegamento(crm, a, risultato).catch((e) => log("dopo collegamento", a.chiave, (e as Error).message));
      // La bozza precedente esce dalla coda "Da verificare": ora vale la nuova (o l'ordine).
      const vecchia = sostituita ?? bozza;
      if (vecchia) {
        await sql`update agente.azioni set da_verificare = null, risultato = coalesce(risultato, '{}'::jsonb) || ${sql.json({ bozza_sostituita_da: a.chiave } as never)}
          where tipo = 'bozza_ordine' and stato = 'applicata' and chiave <> ${a.chiave} and coalesce(risultato->>'bozza_id', payload->'bozza'->>'id') = ${vecchia}`;
      }
      if (guasti.fermaDopoApplica) {
        log("riavvio simulato: arresto dopo la scrittura nel CRM e prima della registrazione locale", a.chiave);
        process.exit(75);
      }
      await sql`update agente.azioni set stato = 'applicata', risultato = ${sql.json(risultato as never)}, applicata_at = now(), errore = null where chiave = ${a.chiave}`;
    } catch (e) {
      await sql`update agente.azioni set stato = 'errore', tentativi = tentativi + 1, errore = ${(e as Error).message.slice(0, 300)} where chiave = ${a.chiave}`;
    }
  }
}

/**
 * Elabora subito UN messaggio (dopo una scelta di Tommaso dalla pagina Mail): lo stato
 * cambia prima della risposta. Se il giro lo sta già elaborando, si attende che finisca.
 */
export async function elaboraSubito(id: bigint, amb: Ambiente): Promise<void> {
  for (let i = 0; i < 60; i++) {
    const [m] = await sql<RigaMessaggio[]>`
      update agente.messaggi set stato = 'in_lavoro', lease_fino = now() + ${config.leaseSecondi + " seconds"}::interval, tentativi = tentativi + 1, aggiornato_at = now()
      where id = ${id} and (stato in ('in_coda','errore') or (stato = 'in_lavoro' and lease_fino < now()))
      returning id, casella, raw_sha, ricevuta, correzioni, lotto, tentativi`;
    if (m) return elaboraUno(m, amb);
    const [r] = await sql<{ stato: string }[]>`select stato from agente.messaggi where id = ${id}`;
    if (!r || !["in_coda", "in_lavoro"].includes(r.stato)) return;
    await new Promise((ok) => setTimeout(ok, 500));
  }
}

/**
 * Conferme rimaste "da abbinare": quando fra gli ordini compatibili (stessa mandante e,
 * se noto, stesso cliente) compare qualcosa di nuovo, la mail si rielabora e l'abbinamento
 * si ripropone (automatico solo con prove sufficienti). Le scelte a mano non si toccano.
 */
let ultimaRiproposta = 0;
export async function riproponiConferme(amb: Ambiente) {
  if (Date.now() - ultimaRiproposta < 5 * 60_000) return;
  ultimaRiproposta = Date.now();
  const sospese = await sql<{ id: bigint; azienda_id: string | null; cliente_id: string | null; ricevuta: Date; impronta_ordini: string | null }[]>`
    select m.id, coalesce(m.correzioni->>'mandante_id', m.analisi->'mandante'->>'id') as azienda_id,
      coalesce(m.correzioni->>'cliente_id', m.analisi->'grossista'->>'id') as cliente_id, m.ricevuta, m.impronta_ordini
    from agente.messaggi m
    where m.stato = 'fatto' and m.lotto is null and not (m.correzioni ? 'ordine_id') and m.ricevuta > now() - interval '120 days'
      and exists (select 1 from agente.azioni a where a.messaggio_id = m.id and a.stato in ('applicata','in_coda','simulata')
        and a.da_verificare is not null
        and (a.chiave like 'conferma-archivio:%' or a.chiave like 'illeggibile:%' or a.chiave like 'conferma-da-abbinare:%' or a.chiave like 'conferma-ambigua:%'))
    limit 50`;
  for (const m of sospese) {
    if (!m.azienda_id) continue;
    const dal = aggiungiGiorni(m.ricevuta.toISOString().slice(0, 10), -60);
    const ordini = await amb.crm.ordini({ azienda: m.azienda_id, cliente: m.cliente_id, dal, al: null, codice: null });
    const impronta = createHash("sha256").update(ordini.map((o) => `${o.id}:${o.totale}:${o.righe.length}`).sort().join("|")).digest("hex").slice(0, 32);
    if (impronta === m.impronta_ordini) continue;
    // Prima volta: si ripropone solo se ci sono già ordini compatibili (possono essere arrivati
    // fra l'elaborazione della mail e questo controllo); poi solo quando l'elenco cambia.
    const riproponi = m.impronta_ordini != null || ordini.length > 0;
    await sql`update agente.messaggi set impronta_ordini = ${impronta}, controllo_ordini_at = now(),
      stato = case when ${riproponi} then 'in_coda' else stato end, tentativi = case when ${riproponi} then 0 else tentativi end,
      prossimo_tentativo = now() where id = ${m.id}`;
    if (riproponi) log("conferma da abbinare: ordini compatibili cambiati, la ripropongo", String(m.id));
  }
}

let inCorso = false;

/** Un giro completo: letture dovute, poi la coda dei messaggi. */
export async function giro(opz: { forza?: boolean } = {}): Promise<void> {
  if (inCorso) return;
  inCorso = true;
  try {
    const imp = await impostazioni();
    if (!imp.in_pausa) {
      const dovute = await sql<{ indirizzo: string }[]>`select indirizzo from agente.caselle where ${opz.forza ?? false} or prossima_esecuzione is null or prossima_esecuzione <= now()`;
      for (const c of config.caselle) {
        if (dovute.some((d) => d.indirizzo === c.indirizzo)) await acquisisci(c);
      }
    }
    // Lotti di prova: si elaborano anche in pausa (non toccano Gmail).
    const amb = await ambiente().catch((e) => {
      log("contesto CRM non disponibile", (e as Error).message);
      return null;
    });
    if (!amb) return;
    for (let i = 0; i < 100; i++) {
      const m = await prendiMessaggio(imp.in_pausa);
      if (!m) break;
      await elaboraUno(m, amb);
    }
    await applicaAzioni(amb.crm, undefined, imp.in_pausa);
    if (!imp.in_pausa) await verificaArretrati(amb.crm).catch((e) => log("verifica arretrati", (e as Error).message));
    if (!imp.in_pausa) await riproponiConferme(amb).catch((e) => log("riproposta conferme", (e as Error).message));
  } finally {
    inCorso = false;
  }
}
