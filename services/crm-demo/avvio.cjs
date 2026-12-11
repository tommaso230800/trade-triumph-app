// Avvio del CRM dimostrativo:
//   1. crea (una volta) il database "amg_demo_crm" accanto a quello dell'agente;
//   2. applica lo schema REALE dell'app (supabase/migrations + drizzle/migrations)
//      e i dati dimostrativi; le migrazioni nuove si applicano ai riavvii successivi;
//   3. avvia l'API compatibile Supabase con un ruolo di login senza privilegi propri.
// Il database reale dell'app (Supabase) non viene mai contattato.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const postgres = require('postgres');
const { avviaServer } = require('./server.cjs');
const { seedBase } = require('./seed-base.cjs');

const ADMIN_URL = process.env.DATABASE_URL;
const DB = process.env.DEMO_DB || 'amg_demo_crm';
const RADICE = process.env.MIGRAZIONI_DIR || path.resolve(__dirname, '../..');
if (!ADMIN_URL) { console.error('DATABASE_URL mancante'); process.exit(1); }
if (!process.env.DEMO_PASSWORD) console.warn('DEMO_PASSWORD non impostata: nessuno potrà accedere al CRM dimostrativo');

const urlDb = (u, db, utente, pw) => {
  const x = new URL(u);
  x.pathname = '/' + db;
  if (utente) { x.username = utente; x.password = pw; }
  return x.toString();
};
const log = (...a) => console.log(new Date().toISOString(), ...a);

function migrazioni() {
  const elenco = [];
  for (const dir of ['supabase/migrations', 'drizzle/migrations']) {
    const d = path.join(RADICE, dir);
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d).filter((f) => f.endsWith('.sql')).sort()) elenco.push({ nome: `${dir}/${f}`, file: path.join(d, f) });
  }
  return elenco;
}

async function prepara() {
  const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  const [esiste] = await admin`select 1 from pg_database where datname = ${DB}`;
  if (!esiste) { log('creo il database', DB); await admin.unsafe(`create database ${DB}`); }
  // Database dell'agente email in modalità dimostrativa: separato da quello che userà
  // l'agente reale, così la prova non lascia cursori o messaggi nelle tabelle vere.
  const extra = process.env.DEMO_AGENTE_DB;
  if (extra && /^[a-z_][a-z0-9_]*$/.test(extra)) {
    const [c] = await admin`select 1 from pg_database where datname = ${extra}`;
    if (!c) { log('creo il database', extra); await admin.unsafe(`create database ${extra}`); }
  }
  await admin.end();

  const db = postgres(urlDb(ADMIN_URL, DB), { max: 1, onnotice: () => {} });
  try {
    await db.unsafe(`create table if not exists public.demo_migrazioni (nome text primary key, esito text not null, applicata_at timestamptz not null default now())`);
    const fatte = new Set((await db`select nome from public.demo_migrazioni`).map((r) => r.nome));
    const prima = fatte.size === 0;
    if (prima) {
      log('installo lo schema di base');
      await db.unsafe(fs.readFileSync(path.join(__dirname, 'stubs.sql'), 'utf8'));
    }
    let ok = 0, ko = 0;
    for (const m of migrazioni()) {
      if (fatte.has(m.nome)) continue;
      const testo = fs.readFileSync(m.file, 'utf8').replace(/CREATE EXTENSION IF NOT EXISTS (pg_cron|pg_net)[^;]*;/gi, '');
      try {
        await db.begin((tx) => tx.unsafe(testo));
        await db`insert into public.demo_migrazioni (nome, esito) values (${m.nome}, 'ok')`;
        ok++;
      } catch (e) {
        // Alcune migrazioni storiche dipendono da servizi Supabase non presenti qui (cron, rete): si registrano e si prosegue.
        await db`insert into public.demo_migrazioni (nome, esito) values (${m.nome}, ${'errore: ' + String(e.message).slice(0, 200)})`;
        ko++;
      }
    }
    if (ok || ko) log(`migrazioni applicate: ${ok}, non applicabili: ${ko}`);
    await db.unsafe(`
      create table if not exists public.demo_storage (bucket text not null, path text not null, content_type text not null, data bytea not null, created_at timestamptz not null default now(), primary key (bucket, path));
      revoke all on public.demo_storage from anon;
      grant select, insert, update, delete on public.demo_storage to authenticated;
      revoke all on public.demo_migrazioni from anon, authenticated;`);
    if (prima) {
      log('carico i dati dimostrativi');
      await db.begin((tx) => tx.unsafe(seedBase()));
    }
    const [polara] = await db`select 1 from public.aziende where id = 'a0000000-0000-4000-8000-0000000000a1'`;
    if (!polara) await db.begin((tx) => tx.unsafe(fs.readFileSync(path.join(__dirname, 'seed-agente.sql'), 'utf8')));

    // Ruolo dell'API: può solo "diventare" anon/authenticated (RLS dell'app), nient'altro.
    const pw = crypto.randomBytes(24).toString('base64url');
    await db.unsafe(`
      do $$ begin
        if not exists (select 1 from pg_roles where rolname = 'amg_demo_gateway') then
          create role amg_demo_gateway login noinherit;
        end if;
      end $$;
      grant anon, authenticated to amg_demo_gateway;
      grant connect on database ${DB} to amg_demo_gateway;
      grant usage on schema public, auth to amg_demo_gateway;
      create or replace function public.demo_trova_utente(p_chiave text)
      returns table (id uuid, email text, raw_user_meta_data jsonb) language sql stable security definer set search_path = public as $f$
        select u.id, u.email, u.raw_user_meta_data from auth.users u
        where lower(u.email) = lower(p_chiave) or u.id::text = p_chiave
           or u.id in (select m.user_id from public.agency_members m where m.active and m.username_norm = lower(p_chiave))
        limit 1 $f$;
      revoke all on function public.demo_trova_utente(text) from public, anon, authenticated;
      grant execute on function public.demo_trova_utente(text) to amg_demo_gateway;
      -- updateUser({ data }) dell'app: unisce i metadati del profilo (es. design scelto).
      create or replace function public.demo_aggiorna_metadati(p_id uuid, p_dati jsonb)
      returns void language sql security definer set search_path = public as $f$
        update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || coalesce(p_dati, '{}'::jsonb) where id = p_id $f$;
      revoke all on function public.demo_aggiorna_metadati(uuid, jsonb) from public, anon, authenticated;
      grant execute on function public.demo_aggiorna_metadati(uuid, jsonb) to amg_demo_gateway;`);
    await db.unsafe(`alter role amg_demo_gateway password '${pw}'`);
    return pw;
  } finally {
    await db.end();
  }
}

(async () => {
  const pw = await prepara();
  const conn = postgres(urlDb(ADMIN_URL, DB, 'amg_demo_gateway', pw), { max: 8, onnotice: () => {} });
  const segreto = process.env.DEMO_JWT_SECRET || crypto.randomBytes(32).toString('hex');
  await avviaServer(conn, segreto);
})().catch((e) => { console.error('avvio non riuscito', e); process.exit(1); });
