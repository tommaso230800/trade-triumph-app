// Automazioni di DOT sul worker VERO (src/assistente.ts, src/crm.ts) contro il CRM LOCALE.
// Uso: vedi README.md. Alla fine ripristina il token e le righe toccate.
import { createHash } from "node:crypto";
import postgres from "../../../services/agente-email/node_modules/postgres/src/index.js";

if (!/127\.0\.0\.1|localhost/.test(`${process.env.CRM_URL}`) || !/127\.0\.0\.1|localhost/.test(`${process.env.CRM_DB}`)) throw new Error("Solo ambienti locali");
const { eseguiAutomazioni } = await import("../../../services/agente-email/src/assistente.ts");
const { Crm } = await import("../../../services/agente-email/src/crm.ts");
const { sql: agente } = await import("../../../services/agente-email/src/db.ts");
const crm = postgres(process.env.CRM_DB!, { max: 2 });
const UID = "11111111-1111-4111-8111-111111111111", TOKEN = "p".repeat(48);
let ok = 0, ko = 0;
const prova = (n: string, v: boolean, x: unknown = "") => { v ? ok++ : ko++; console.log(`${v ? "✓" : "✗"} ${n}${v ? "" : ` → ${JSON.stringify(x)}`}`); };
// Il ciclo si limita a un giro al minuto: nelle prove si sposta l'orologio.
const vero = Date.now; let salto = 0; Date.now = () => vero() + salto;
const amb = () => ({ crm: new Crm(TOKEN), ctx: { clienti: [], aziende: [], prodotti: [] } }) as never;
const giro = async (a = amb()) => { salto += 61_000; return eseguiAutomazioni(a); };

const [prima] = await crm`select token_hash, revocato_at from agente_email_collegamento where user_id = ${UID}`;
const [imp] = await agente`select in_pausa, riepilogo_ultimo::text from agente.impostazioni where id = 1`;
const autom = await crm`select tipo, attiva, ora::text, giorni, opzioni from assistente_automazioni where user_id = ${UID}`;
const pulisci = async () => { await crm`delete from assistente_processi where user_id = ${UID} and tipo = 'automazione'`; await crm`delete from notifiche where recipient_id = ${UID} and categoria = 'assistente'`; await crm`delete from assistente_automazioni where user_id = ${UID}`; };
const ora = (await crm`select to_char((now() at time zone 'Europe/Rome') - interval '1 minute', 'HH24:MI') as o`)[0].o as string;
const imposta = (tipo: string, attiva = true, opzioni: object = {}) => crm`insert into assistente_automazioni (user_id, tipo, attiva, ora, opzioni) values (${UID}, ${tipo}, ${attiva}, ${ora}, ${crm.json(opzioni as never)}) on conflict (user_id, tipo) do update set attiva = excluded.attiva, ora = excluded.ora, opzioni = excluded.opzioni`;
const processi = () => crm`select * from assistente_processi where user_id = ${UID} and tipo = 'automazione' order by automazione`;
const notifiche = () => crm`select * from notifiche where recipient_id = ${UID} and categoria = 'assistente'`;
try {
  await crm`insert into agente_email_collegamento (user_id, token_hash) values (${UID}, ${createHash("sha256").update(TOKEN).digest("hex")}) on conflict (user_id) do update set token_hash = excluded.token_hash, revocato_at = null`;
  await agente`update agente.impostazioni set in_pausa = false, riepilogo_ultimo = null where id = 1`;
  await pulisci();
  await imposta("riepilogo"); await imposta("mail_senza_risposta"); await imposta("conferme", false);
  await Promise.all([giro(), giro()]);
  let p = await processi(), nt = await notifiche();
  prova("due cicli insieme: ogni automazione una volta sola", p.length === 2 && p.every((x) => x.stato === "completata" && x.tentativi === 1), p.map((x) => [x.automazione, x.stato, x.tentativi, x.errore]));
  prova("una notifica per automazione, con pagina collegata", nt.length === 2 && nt.every((x) => x.link === "/assistente?vista=attivita") && nt.every((x) => x.testo.length > 5), nt.map((x) => [x.titolo, x.testo, x.link]));
  console.log("   ", nt.map((x) => `${x.titolo}: ${x.testo}`).join(" | "));
  await giro(); prova("giri successivi nello stesso giorno: niente doppioni", (await processi()).length === 2 && (await notifiche()).length === 2);
  await pulisci(); await imposta("mail_senza_risposta"); await imposta("riepilogo", false);
  // Riavvio di Railway a metà lavoro: il lavoro preso resta appeso, poi il lease scade.
  await new Crm(TOKEN).prendiLavoro();
  await giro(); prova("riavvio: prima della scadenza nessuno lo tocca", (await processi())[0].stato === "in_esecuzione");
  await crm`select set_config('assistente.sistema','1',false)`; await crm.unsafe(`do $$ begin perform set_config('assistente.sistema','1',true); update assistente_processi set lease_fino = now() - interval '1 second' where tipo = 'automazione'; end $$`);
  await giro(); p = await processi(); prova("riavvio: dopo la scadenza riparte e si chiude (tentativo 2)", p[0].stato === "completata" && p[0].tentativi === 2, p[0]);
  await pulisci(); await imposta("mail_senza_risposta"); await imposta("riepilogo", false);
  const rotto = new Crm(TOKEN); const chiudi = rotto.chiudiLavoro.bind(rotto); let volte = 0;
  rotto.chiudiLavoro = async (l, r) => { if (r.ok && volte++ === 0) throw new Error("CRM 503"); return chiudi(l, r); };
  await giro({ crm: rotto, ctx: { clienti: [], aziende: [], prodotti: [] } } as never); p = await processi();
  prova("errore del CRM: nuovo tentativo programmato con attesa, errore registrato", p[0].stato === "in_attesa" && /503/.test(p[0].errore) && p[0].prossimo_tentativo > new Date(vero()), p[0]);
  await pulisci(); await imposta("riepilogo", true, { escludi: ["mail", "conferme", "ordini", "agenda", "scadenze", "clienti"] }); await agente`update agente.impostazioni set riepilogo_ultimo = null where id = 1`;
  await giro(); p = await processi(); prova("contenuti esclusi: niente da dire, nessuna notifica", p[0]?.stato === "completata" && p[0].esito.notifica === "niente_da_dire" && (await notifiche()).length === 0, p[0]);
  await pulisci(); await imposta("riepilogo"); // riepilogo_ultimo = oggi: come se il vecchio riepilogo fosse già partito
  await giro(); p = await processi(); prova("giorno del passaggio: il vecchio riepilogo già partito non si ripete", p[0]?.stato === "completata" && (await notifiche()).length === 0, p[0]);
  await pulisci(); await imposta("riepilogo", false); await imposta("mail_senza_risposta");
  await crm`insert into assistente_impostazioni (user_id, silenzio_dal, silenzio_al) values (${UID}, '00:00', '23:59') on conflict (user_id) do update set silenzio_dal = '00:00', silenzio_al = '23:59'`;
  await giro(); nt = await notifiche(); prova("ore silenziose: avviso nell'app senza push", nt.length === 1 && nt[0].push_mode === "silenzioso", nt);
} finally {
  await crm`update assistente_impostazioni set silenzio_dal = null, silenzio_al = null where user_id = ${UID}`;
  await pulisci();
  for (const a of autom) await crm`insert into assistente_automazioni ${crm({ user_id: UID, ...a } as never)}`;
  if (prima) await crm`update agente_email_collegamento set token_hash = ${prima.token_hash}, revocato_at = ${prima.revocato_at} where user_id = ${UID}`;
  await agente`update agente.impostazioni set in_pausa = ${imp.in_pausa}, riepilogo_ultimo = ${imp.riepilogo_ultimo} where id = 1`;
}
console.log(`\n${ok} superati, ${ko} falliti`);
await Promise.all([crm.end(), agente.end()]);
process.exit(ko ? 1 : 0);
