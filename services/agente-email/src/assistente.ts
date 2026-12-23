// Letture per l'Assistente AMG (rotte /assistente/* in api.ts, solo per il
// profilo di Tommaso come il resto del worker):
// - ricerca nelle mail lette (oggetto, mittente, destinatari, testo, allegati);
// - intestazioni per rispondere nella stessa conversazione;
// - testo letto da un allegato;
// - registrazione della risposta inviata dall'assistente;
// - riepilogo giornaliero (anche come notifica push, una volta al giorno).
// Nessuna scrittura nel CRM: le azioni restano quelle del bot (piano.ts) e
// quelle confermate da Tommaso nell'app. Il testo delle mail è un DATO: qui
// non si interpreta nessuna istruzione contenuta nelle mail.

import { config } from "./config.ts";
import { sql } from "./db.ts";
import { carica, messaggio, nomiDa, riepilogo, type MailRiepilogo, type RigaAzione } from "./mail.ts";
import type { Ambiente } from "./motore.ts";
import { datiRicerca, estratto, ETICHETTE, oraRoma, paroleDa, testoLavoro, testoRiepilogo, type ConteggiRiepilogo, type Etichetta } from "./assistente-regole.ts";
import { leggiFile } from "./db.ts";
import { leggiMessaggio } from "./analisi/mime.ts";
import type { Segnale } from "./analisi/classifica.ts";

export type FiltriAssistente = {
  q?: string;
  mittente?: string;
  destinatario?: string;
  dal?: string;
  al?: string;
  cliente?: string;
  mandante?: string;
  etichetta?: string;
  da_rispondere?: boolean;
  limite?: number;
};

export type MailTrovata = MailRiepilogo & { etichette: string[]; da_rispondere: boolean; risposto_at: string | null; estratto: string | null };

type Extra = { id: string; etichette: string[] | null; da_rispondere: boolean | null; risposto_at: Date | null; testo_ricerca: string | null };

const data = (v: string | undefined) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const uuid = (v: string | undefined) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : undefined);

export async function cercaMail(f: FiltriAssistente, amb: Ambiente | null): Promise<{ totale: number; mail: MailTrovata[] }> {
  const parole = paroleDa(f.q);
  const mitt = (f.mittente ?? "").trim().toLowerCase().slice(0, 120);
  const dest = (f.destinatario ?? "").trim().toLowerCase().slice(0, 120);
  const limite = Math.max(1, Math.min(50, Math.round(f.limite ?? 15)));
  // Prima la ricerca nel testo indicizzato (o, se manca, in oggetto e mittente), poi i filtri sul riepilogo.
  const extra = await sql<Extra[]>`
    select m.id::text, m.etichette, m.da_rispondere, m.risposto_at, left(m.testo_ricerca, 20000) as testo_ricerca
    from agente.messaggi m
    where m.stato <> 'duplicato' and coalesce(m.categoria, 'lavoro') not in ('personale', 'pubblicita')
      ${config.demo ? sql`` : sql`and m.lotto is null`}
      and m.ricevuta > now() - interval '365 days'
      ${parole.length ? sql`and lower(coalesce(m.testo_ricerca, coalesce(m.oggetto, '') || ' ' || coalesce(m.mittente, ''))) like all(${parole.map((p) => `%${p}%`)}::text[])` : sql``}
      ${mitt ? sql`and lower(coalesce(m.mittente, '')) like ${"%" + mitt + "%"}` : sql``}
      ${dest ? sql`and lower(coalesce(m.testo_ricerca, '')) like ${"%" + dest + "%"}` : sql``}
      ${f.da_rispondere ? sql`and m.da_rispondere and m.risposto_at is null and m.ricevuta > now() - interval '21 days'` : sql``}
      ${f.etichetta ? sql`and ${f.etichetta} = any(coalesce(m.etichette, '{}'))` : sql``}
    order by m.ricevuta desc limit 400`;
  if (!extra.length) return { totale: 0, mail: [] };
  const perId = new Map(extra.map((e) => [e.id, e]));
  const { righe, azioni } = await carica();
  const perMsg = new Map<string, RigaAzione[]>();
  for (const a of azioni) (perMsg.get(a.messaggio_id) ?? perMsg.set(a.messaggio_id, []).get(a.messaggio_id)!).push(a);
  const nomi = nomiDa(amb);
  const dal = data(f.dal);
  const al = data(f.al);
  const cliente = uuid(f.cliente);
  const mandante = uuid(f.mandante);
  const trovate: MailTrovata[] = [];
  for (const m of righe) {
    const e = perId.get(m.id);
    if (!e) continue;
    const r = riepilogo(m, perMsg.get(m.id) ?? [], nomi);
    if (dal && r.ricevuta.slice(0, 10) < dal) continue;
    if (al && r.ricevuta.slice(0, 10) > al) continue;
    if (cliente && r.cliente?.id !== cliente) continue;
    if (mandante && r.mandante?.id !== mandante) continue;
    trovate.push({
      ...r,
      etichette: (e.etichette ?? []).map((x) => ETICHETTE[x as Etichetta] ?? x),
      da_rispondere: !!e.da_rispondere && !e.risposto_at,
      risposto_at: e.risposto_at ? e.risposto_at.toISOString() : null,
      estratto: parole.length ? estratto(e.testo_ricerca ?? "", parole) : null,
    });
  }
  return { totale: trovate.length, mail: trovate.slice(0, limite) };
}

/** Intestazioni per rispondere o inoltrare nella stessa conversazione. */
export async function intestazioniMail(id: bigint) {
  const [m] = await sql<{ casella: string; ricevuta: Date; raw_sha: string | null; message_id: string; categoria: string | null; risposto_at: Date | null }[]>`
    select casella, ricevuta, raw_sha, message_id, categoria, risposto_at from agente.messaggi where id = ${id} and stato <> 'duplicato'`;
  if (!m || ["personale", "pubblicita"].includes(m.categoria ?? "")) return null;
  const msg = m.raw_sha ? await messaggio(m.raw_sha, m.ricevuta) : null;
  return {
    id: id.toString(),
    casella: m.casella,
    ricevuta: m.ricevuta.toISOString(),
    message_id: msg?.messageId ?? m.message_id,
    references: msg?.references ?? [],
    in_reply_to: msg?.inReplyTo ?? null,
    da: msg?.da ?? null,
    a: msg?.a ?? [],
    cc: msg?.cc ?? [],
    oggetto: msg?.oggetto ?? "",
    contenuto: !!msg,
    risposto_at: m.risposto_at ? m.risposto_at.toISOString() : null,
    allegati: (msg?.allegati ?? []).map((a, indice) => ({ indice, nome: a.nome, mime: a.mime, dimensione: a.dimensione })),
  };
}

/** Testo letto da un allegato (PDF, Excel, testo), troncato. */
export async function testoAllegato(id: bigint, indice: number): Promise<{ nome: string; leggibile: boolean; motivo: string | null; testo: string; troncato: boolean } | null> {
  const [m] = await sql<{ raw_sha: string | null; ricevuta: Date; categoria: string | null }[]>`select raw_sha, ricevuta, categoria from agente.messaggi where id = ${id}`;
  if (!m?.raw_sha || ["personale", "pubblicita"].includes(m.categoria ?? "")) return null;
  const msg = await messaggio(m.raw_sha, m.ricevuta);
  const a = msg?.allegati[indice];
  if (!a) return null;
  const testo = a.testo ?? "";
  return { nome: a.nome, leggibile: a.leggibile, motivo: a.motivoIlleggibile, testo: testo.slice(0, 30_000), troncato: testo.length > 30_000 };
}

/** Risposta inviata dall'assistente (esito confermato da Gmail): la mail esce da "da rispondere". */
export async function segnaRisposta(id: bigint, providerId: string): Promise<boolean> {
  const r = await sql`update agente.messaggi set risposto_at = coalesce(risposto_at, now()), risposta_id = coalesce(risposta_id, ${providerId.slice(0, 200)}) where id = ${id}`;
  return r.count > 0;
}

type VoceRiepilogo = { id: string; oggetto: string; mittente: string | null; ricevuta: string; cliente: string | null; mandante: string | null; motivo: string | null };

/** Riepilogo delle mail per la sezione "Attività" dell'assistente e la notifica del mattino. */
export async function riepilogoMail(amb: Ambiente | null) {
  const voce = (r: MailRiepilogo, motivo: string | null = null): VoceRiepilogo => ({ id: r.id, oggetto: r.oggetto, mittente: r.inoltrata_da ?? r.mittente, ricevuta: r.ricevuta, cliente: r.cliente?.nome ?? null, mandante: r.mandante?.nome ?? null, motivo });
  const { righe, azioni } = await carica();
  const perMsg = new Map<string, RigaAzione[]>();
  for (const a of azioni) (perMsg.get(a.messaggio_id) ?? perMsg.set(a.messaggio_id, []).get(a.messaggio_id)!).push(a);
  const nomi = nomiDa(amb);
  const riep = new Map(righe.map((m) => [m.id, riepilogo(m, perMsg.get(m.id) ?? [], nomi)]));
  const extra = await sql<{ id: string; etichette: string[] | null; da_rispondere: boolean | null; risposto_at: Date | null; scadenza: string | null }[]>`
    select id::text, etichette, da_rispondere, risposto_at, analisi->'scadenza'->>'dal' as scadenza from agente.messaggi
    where ricevuta > now() - interval '21 days' and stato <> 'duplicato' and coalesce(categoria, 'lavoro') not in ('personale', 'pubblicita')`;
  const oggi = oraRoma().data;
  const tra2 = new Date(Date.parse(`${oggi}T12:00:00Z`) + 2 * 86_400_000).toISOString().slice(0, 10);
  const daRispondere: VoceRiepilogo[] = [];
  const importanti: VoceRiepilogo[] = [];
  const IMPORTANTI = new Set(["sollecito", "conferma", "ordine", "variazione_prezzo", "appuntamento", "proforma"]);
  for (const e of extra) {
    const r = riep.get(e.id);
    if (!r || r.stato === "ignorata") continue;
    if (e.da_rispondere && !e.risposto_at) daRispondere.push(voce(r, "Contiene una richiesta"));
    const recente = Date.now() - Date.parse(r.ricevuta) < 36 * 3_600_000;
    const urgente = !!e.scadenza && e.scadenza <= tra2;
    const tipi = (e.etichette ?? []).filter((x) => IMPORTANTI.has(x));
    if ((recente && tipi.length) || urgente) importanti.push(voce(r, urgente ? `Scadenza ${e.scadenza!.split("-").reverse().join("/")}` : tipi.map((x) => ETICHETTE[x as Etichetta] ?? x).join(", ")));
  }
  const tutte = [...riep.values()];
  const daAbbinare = tutte.filter((r) => r.stato === "da_abbinare").map((r) => voce(r, r.azione?.motivo ?? null));
  const daVerificare = tutte.filter((r) => r.stato === "da_verificare" || r.stato === "errore").map((r) => voce(r, r.azione?.motivo ?? r.dubbi[0] ?? null));
  const giorno = Date.now() - 24 * 3_600_000;
  const confermate = azioni.filter((a) => /^(conferma|conferma-manuale):/.test(a.chiave) && a.stato === "applicata");
  const abbinateOggi = confermate.filter((a) => !a.da_verificare && riep.get(a.messaggio_id) && Date.parse(riep.get(a.messaggio_id)!.ricevuta) > giorno);
  const conDifferenze = confermate.filter((a) => a.da_verificare && !a.visto_at);
  const conVoce = (lista: RigaAzione[]) => lista.map((a) => riep.get(a.messaggio_id)).filter((r): r is MailRiepilogo => !!r);
  const conteggi: ConteggiRiepilogo = {
    importanti: importanti.length,
    daRispondere: daRispondere.length,
    confermeAbbinate: abbinateOggi.length,
    confermeDaAbbinare: daAbbinare.length,
    ordiniConDifferenze: conDifferenze.length,
    daVerificare: daVerificare.length,
  };
  return {
    conteggi,
    importanti: importanti.slice(0, 10),
    da_rispondere: daRispondere.slice(0, 10),
    conferme_abbinate: conVoce(abbinateOggi).slice(0, 10).map((r) => voce(r, r.collegamenti.find((c) => c.tipo === "ordine")?.etichetta ?? null)),
    conferme_da_abbinare: daAbbinare.slice(0, 10),
    ordini_con_differenze: conDifferenze.slice(0, 10).map((a) => ({ ...voce(riep.get(a.messaggio_id) ?? ({ id: a.messaggio_id, oggetto: a.titolo, mittente: null, inoltrata_da: null, ricevuta: new Date().toISOString(), cliente: null, mandante: null } as unknown as MailRiepilogo)), motivo: (a.da_verificare ?? "").split("\n")[0].slice(0, 200), ordine: a.ordine_codice })),
    da_verificare: daVerificare.slice(0, 10),
  };
}

const ORA_RIEPILOGO = /^([01]\d|2[0-3]):[0-5]\d$/.test(process.env.RIEPILOGO_ORA ?? "") ? process.env.RIEPILOGO_ORA! : "08:00";
let ultimoControllo = 0;

/**
 * Una volta al giorno, dall'ora del riepilogo (Europe/Rome), una notifica con i
 * numeri reali delle mail. Senza nulla da fare non si manda niente. Il giorno
 * si segna solo dopo la conferma del CRM (o se non c'è nulla da dire).
 */
export async function forseRiepilogo(amb: Ambiente): Promise<string | null> {
  if (Date.now() - ultimoControllo < 5 * 60_000) return null;
  ultimoControllo = Date.now();
  if (process.env.RIEPILOGO_DISATTIVO === "1") return null;
  const { data: oggi, ora } = oraRoma();
  if (ora < ORA_RIEPILOGO) return null;
  const [imp] = await sql<{ riepilogo_ultimo: string | null; in_pausa: boolean }[]>`select riepilogo_ultimo::text, in_pausa from agente.impostazioni where id = 1`;
  if (!imp || imp.in_pausa || imp.riepilogo_ultimo === oggi) return null;
  const r = await riepilogoMail(amb);
  const t = testoRiepilogo(r.conteggi);
  let esito = "niente_da_dire";
  if (t) {
    esito = await amb.crm.notifica(`assistente_riepilogo:${oggi}`, t.titolo, t.testo, "/assistente?vista=attivita");
    if (esito === "non_disponibile") return esito; // migrazione 0059 non ancora applicata: si riprova
  }
  await sql`update agente.impostazioni set riepilogo_ultimo = ${oggi}::date where id = 1`;
  return esito;
}

let ultimoGiroLavori = 0;
const LIMITE_LAVORO_MS = 120_000; // sotto il lease di 3 minuti del database

/**
 * Automazioni dell'assistente (0062). Orari, tentativi, lease e "una volta al
 * giorno" stanno nel database: un riavvio non perde e non duplica nulla.
 * Restituisce false se la migrazione non c'è ancora (si usa il vecchio riepilogo).
 */
export async function eseguiAutomazioni(amb: Ambiente): Promise<boolean> {
  if (Date.now() - ultimoGiroLavori < 60_000) return true;
  const [imp] = await sql<{ riepilogo_ultimo: string | null; in_pausa: boolean }[]>`select riepilogo_ultimo::text, in_pausa from agente.impostazioni where id = 1`;
  if (imp?.in_pausa) return true;
  for (let i = 0; i < 8; i++) {
    const l = await amb.crm.prendiLavoro();
    if (l === "non_disponibile") return false;
    if (!l) break;
    let timer: NodeJS.Timeout | undefined;
    let esito: string;
    try {
      const mail = await Promise.race([riepilogoMail(amb), new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("Tempo massimo superato")), LIMITE_LAVORO_MS); })]);
      const oggi = oraRoma().data;
      const t = testoLavoro(l.tipo, mail.conteggi, l.quadro ?? {}, Array.isArray(l.opzioni?.escludi) ? l.opzioni.escludi : []);
      // Il giorno del passaggio il vecchio riepilogo può essere già partito: non se ne manda un secondo.
      const gia = l.tipo === "riepilogo" && (imp?.riepilogo_ultimo === oggi || process.env.RIEPILOGO_DISATTIVO === "1");
      esito = await amb.crm.chiudiLavoro(l, { ok: true, titolo: gia ? null : t.titolo, testo: t.testo, link: t.link, esito: { testo: t.dettaglio, conteggi: mail.conteggi, quadro: l.quadro } });
      if (l.tipo === "riepilogo" && esito === "completata") await sql`update agente.impostazioni set riepilogo_ultimo = ${oggi}::date where id = 1`;
    } catch (e) {
      esito = await amb.crm.chiudiLavoro(l, { ok: false, errore: (e as Error).message }).catch(() => "lease"); // CRM irraggiungibile: riparte alla scadenza del lease
    } finally {
      clearTimeout(timer);
    }
    console.log(new Date().toISOString(), "automazione", l.tipo, "tentativo", l.tentativo, esito);
  }
  ultimoGiroLavori = Date.now();
  return true;
}

let ultimoRiempimento = 0;
/** Mail già elaborate prima dell'assistente: testo cercabile ricostruito a piccoli lotti. */
export async function riempiTestiRicerca(lotto = 25): Promise<number> {
  if (Date.now() - ultimoRiempimento < 60_000) return 0;
  ultimoRiempimento = Date.now();
  const righe = await sql<{ id: bigint; raw_sha: string; ricevuta: Date; analisi: { categoria: string; segnali: Segnale[]; scadenza: unknown; mittente: string; mittenteEffettivo: string | null } | null }[]>`
    select id, raw_sha, ricevuta, analisi from agente.messaggi
    where testo_ricerca is null and etichette is null and raw_sha is not null and stato = 'fatto' and analisi is not null
      and coalesce(categoria, 'lavoro') not in ('personale', 'pubblicita')
    order by ricevuta desc limit ${lotto}`;
  let n = 0;
  for (const r of righe) {
    try {
      const f = await leggiFile(r.raw_sha);
      if (!f || !r.analisi) {
        await sql`update agente.messaggi set etichette = '{}' where id = ${r.id}`;
        continue;
      }
      const msg = await leggiMessaggio(f.contenuto, r.ricevuta);
      const ric = datiRicerca(msg, { ...r.analisi, segnali: r.analisi.segnali ?? [] }, config.caselle.map((c) => c.indirizzo));
      await sql`update agente.messaggi set testo_ricerca = ${ric.testo}, etichette = ${ric.etichette}, da_rispondere = ${ric.daRispondere} where id = ${r.id}`;
      n++;
    } catch {
      await sql`update agente.messaggi set etichette = '{}' where id = ${r.id}`;
    }
  }
  return n;
}
