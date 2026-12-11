// CRM DIMOSTRATIVO compatibile con le API Supabase (PostgREST + auth minimi)
// sopra un Postgres con lo schema reale delle migrazioni AMG e soli dati di
// prova. Serve all'anteprima dell'app e al collaudo dell'agente email senza
// toccare il CRM reale. Solo collaudo: niente invii email, niente servizi esterni.
//
// Sicurezza (è raggiungibile da internet):
//   - si collega con un ruolo di login SENZA privilegi propri (NOINHERIT), che
//     agisce solo come anon/authenticated con le regole RLS dell'app;
//   - le query usano il protocollo esteso: una sola istruzione per richiesta;
//   - i token di sessione sono firmati (HS256) e verificati a ogni richiesta;
//   - l'accesso richiede la password dimostrativa (variabile DEMO_PASSWORD).
const http = require('http');
const crypto = require('crypto');
const postgres = require('postgres');
const PORT = Number(process.env.PORT || 54321);
const HOST = process.env.HOST || '0.0.0.0';
let sql = null;
let SEGRETO = null;

let META = null; // { cols: {table: [{name,type}]}, fks: [{name, child, ccols, parent, pcols}], pks: {table: [cols]}, procs: {name: {...}} }
async function loadMeta() {
  const cols = await sql`select c.relname t, a.attname n, format_type(a.atttypid, a.atttypmod) ty from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace s on s.oid=c.relnamespace where s.nspname='public' and c.relkind in ('r','v','m','p') and a.attnum>0 and not a.attisdropped order by a.attnum`;
  const fks = await sql`select con.conname, cc.relname child, pc.relname parent, (select array_agg(a.attname order by k.i) from unnest(con.conkey) with ordinality k(n,i) join pg_attribute a on a.attrelid=con.conrelid and a.attnum=k.n) ccols, (select array_agg(a.attname order by k.i) from unnest(con.confkey) with ordinality k(n,i) join pg_attribute a on a.attrelid=con.confrelid and a.attnum=k.n) pcols from pg_constraint con join pg_class cc on cc.oid=con.conrelid join pg_class pc on pc.oid=con.confrelid join pg_namespace s on s.oid=cc.relnamespace where con.contype='f' and s.nspname='public'`;
  const pks = await sql`select c.relname t, array_agg(a.attname) cols from pg_index i join pg_class c on c.oid=i.indrelid join pg_namespace s on s.oid=c.relnamespace join pg_attribute a on a.attrelid=c.oid and a.attnum = any(i.indkey) where i.indisprimary and s.nspname='public' group by c.relname`;
  const procs = await sql`select p.proname, p.proretset, t.typtype, format_type(p.prorettype,null) rettype, coalesce(p.proargnames,'{}') argnames, coalesce((select array_agg(format_type(x,null) order by o) from unnest(coalesce(p.proallargtypes, p.proargtypes::oid[])) with ordinality u(x,o)),'{}') argtypes, coalesce(p.proargmodes::text[],'{}') argmodes from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_type t on t.oid=p.prorettype where n.nspname='public'`;
  const m = { cols: {}, fks: fks.map(f => ({ ...f })), pks: {}, procs: {} };
  for (const c of cols) (m.cols[c.t] ||= []).push({ name: c.n, type: c.ty });
  for (const p of pks) m.pks[p.t] = p.cols;
  for (const p of procs) (m.procs[p.proname] ||= []).push(p);
  META = m;
}

const q = (id) => '"' + String(id).replace(/"/g, '""') + '"';
const lit = (v) => v === null || v === undefined ? 'NULL' : "'" + String(v).replace(/'/g, "''") + "'";
const unq = (s) => { s = s.trim(); return s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1).replace(/\\"/g, '"') : s; };

function splitTop(s, sep = ',') {
  const out = []; let depth = 0, cur = '', inq = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"' && s[i - 1] !== '\\') inq = !inq;
    if (!inq && ch === '(') depth++;
    if (!inq && ch === ')') depth--;
    if (!inq && depth === 0 && ch === sep) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim() !== '') out.push(cur);
  return out.map(x => x.trim()).filter(Boolean);
}

// select item parsing
function parseSelect(s) {
  if (!s) s = '*';
  s = s.replace(/\s+/g, ' ');
  return splitTop(s).map(item => {
    const m = /^(?:([\w]+):)?(\.\.\.)?([\w]+)((?:![\w]+)*)\s*\((.*)\)$/s.exec(item);
    if (m) {
      const hints = m[4].split('!').filter(Boolean);
      return { embed: true, alias: m[1] || m[3], name: m[3], inner: hints.includes('inner'), hint: hints.find(h => h !== 'inner' && h !== 'left'), select: m[5], spread: !!m[2] };
    }
    const c = /^(?:([\w]+):)?([\w*]+)((?:->>?[\w']+)*)(?:::([\w\[\] ]+))?$/.exec(item.trim());
    if (!c) throw new Error('select non supportato: ' + item);
    if (c[2] === 'count' && !c[3]) return { count: true, alias: c[1] || 'count' };
    const path = c[3] || '';
    const last = path ? path.split(/->>?/).pop().replace(/'/g, '') : null;
    return { col: c[2], alias: c[1] || last || c[2], path, cast: c[4] };
  });
}

function findRel(parent, name, hint) {
  const fks = META.fks;
  const isTable = !!META.cols[name];
  // name may be a column (fk column) of parent
  if (!isTable) {
    const fk = fks.find(f => f.child === parent && f.ccols.length === 1 && f.ccols[0] === name);
    if (fk) return { toOne: true, table: fk.parent, on: (a, b) => fk.ccols.map((c, i) => `${b}.${q(fk.pcols[i])} = ${a}.${q(c)}`).join(' and ') };
    throw new Error(`relazione non trovata ${parent}->${name}`);
  }
  let cands = fks.filter(f => f.child === parent && f.parent === name).map(f => ({ f, toOne: true }))
    .concat(fks.filter(f => f.parent === parent && f.child === name).map(f => ({ f, toOne: false })));
  if (hint) cands = cands.filter(c => c.f.conname === hint || c.f.ccols.includes(hint)) ;
  if (!cands.length) throw new Error(`relazione non trovata ${parent}->${name}`);
  const { f, toOne } = cands[0];
  if (toOne) return { toOne: true, table: name, on: (a, b) => f.ccols.map((c, i) => `${b}.${q(f.pcols[i])} = ${a}.${q(c)}`).join(' and ') };
  return { toOne: false, table: name, on: (a, b) => f.ccols.map((c, i) => `${b}.${q(c)} = ${a}.${q(f.pcols[i])}`).join(' and ') };
}

function colRef(alias, col) {
  const m = /^([\w]+)((?:->>?[\w']+)*)$/.exec(col);
  if (!m) throw new Error('colonna non valida ' + col);
  let r = `${alias}.${q(m[1])}`;
  if (m[2]) r += m[2].replace(/(->>?)([\w']+)/g, (_, op, k) => `${op}${/^\d+$/.test(k) ? k : lit(k.replace(/'/g, ''))}`);
  return r;
}

function pgArrayLiteral(inner) {
  return '{' + splitTop(inner).map(v => '"' + unq(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"').join(',') + '}';
}

function cond(alias, col, opval) {
  let neg = false;
  if (opval.startsWith('not.')) { neg = true; opval = opval.slice(4); }
  const dot = opval.indexOf('.');
  const op = opval.slice(0, dot), v = opval.slice(dot + 1);
  const c = colRef(alias, col);
  let e;
  switch (op) {
    case 'eq': e = `${c} = ${lit(v)}`; break;
    case 'neq': e = `${c} <> ${lit(v)}`; break;
    case 'gt': e = `${c} > ${lit(v)}`; break;
    case 'gte': e = `${c} >= ${lit(v)}`; break;
    case 'lt': e = `${c} < ${lit(v)}`; break;
    case 'lte': e = `${c} <= ${lit(v)}`; break;
    case 'like': e = `${c}::text like ${lit(v.replace(/\*/g, '%'))}`; break;
    case 'ilike': e = `${c}::text ilike ${lit(v.replace(/\*/g, '%'))}`; break;
    case 'is': e = `${c} is ${v === 'null' ? 'null' : v === 'true' ? 'true' : v === 'false' ? 'false' : 'unknown'}`; break;
    case 'in': { const inner = v.replace(/^\(/, '').replace(/\)$/, ''); const vals = splitTop(inner).map(unq); e = vals.length ? `${c} in (${vals.map(lit).join(',')})` : 'false'; break; }
    case 'cs': e = v.startsWith('{') ? `${c} @> ${lit(v)}` : `${c} @> ${lit(v)}`; break;
    case 'cd': e = `${c} <@ ${lit(v)}`; break;
    case 'ov': { const inner = v.replace(/^[({]/, '').replace(/[)}]$/, ''); e = `${c} && ${lit(pgArrayLiteral(inner))}`; break; }
    case 'fts': case 'plfts': case 'wfts': case 'phfts': e = `to_tsvector(${c}::text) @@ plainto_tsquery(${lit(v)})`; break;
    default: throw new Error('operatore non supportato ' + op);
  }
  return neg ? `not (${e})` : e;
}

function logicTree(alias, expr, joiner) {
  // expr like "(a.eq.1,b.ilike.*x*,and(c.eq.1,d.eq.2))"
  const inner = expr.replace(/^\(/, '').replace(/\)$/, '');
  const parts = splitTop(inner).map(p => {
    const m = /^(not\.)?(and|or)(\(.*\))$/s.exec(p);
    if (m) { const sub = logicTree(alias, m[3], m[2] === 'and' ? ' and ' : ' or '); return m[1] ? `not ${sub}` : sub; }
    const d = p.indexOf('.');
    return cond(alias, p.slice(0, d), p.slice(d + 1));
  });
  return '(' + (parts.length ? parts.join(joiner) : 'true') + ')';
}

function orderSql(alias, s) {
  return splitTop(s).map(t => {
    const parts = t.split('.');
    let col = parts[0]; let dir = 'asc', nulls = '';
    for (const p of parts.slice(1)) { if (p === 'desc' || p === 'asc') dir = p; if (p === 'nullsfirst') nulls = ' nulls first'; if (p === 'nullslast') nulls = ' nulls last'; }
    return `${colRef(alias, col)} ${dir}${nulls}`;
  }).join(', ');
}

// params grouped by embed path
function groupParams(params) {
  const g = { '': { filters: [], logic: [], order: null, limit: null, offset: null } };
  const get = (p) => (g[p] ||= { filters: [], logic: [], order: null, limit: null, offset: null });
  for (const [k, v] of params) {
    if (['select', 'columns', 'on_conflict'].includes(k)) continue;
    const parts = k.split('.');
    const last = parts.pop();
    const path = parts.join('.');
    const bucket = get(path);
    if (last === 'or' || last === 'and') bucket.logic.push([last, v]);
    else if (last === 'not' ) bucket.logic.push(['notor', v]);
    else if (last === 'order') bucket.order = v;
    else if (last === 'limit') bucket.limit = Number(v);
    else if (last === 'offset') bucket.offset = Number(v);
    else {
      // last might be part of a json path "data->>x" (contains no dots) – ok
      bucket.filters.push([last, v]);
    }
  }
  return g;
}

let aliasN = 0;
function whereFor(alias, bucket) {
  const w = [];
  for (const [c, v] of bucket.filters) w.push(cond(alias, c, v));
  for (const [kind, v] of bucket.logic) {
    if (kind === 'or') w.push(logicTree(alias, v, ' or '));
    else if (kind === 'and') w.push(logicTree(alias, v, ' and '));
    else if (kind === 'notor') { const m = /^(and|or)(\(.*\))$/s.exec(v); if (m) w.push('not ' + logicTree(alias, m[2], m[1] === 'and' ? ' and ' : ' or ')); }
  }
  return w;
}

// Builds a SQL expression producing the json object of each row at alias `a` of table `table`
function rowJson(table, a, items, groups, path) {
  const fields = [];
  const extraWhere = [];
  for (const it of items) {
    if (it.count) { fields.push(`${lit(it.alias)}, count(*) over ()`); continue; }
    if (it.embed) {
      const rel = findRel(table, it.name, it.hint);
      const b = 't' + (++aliasN);
      const sub = parseSelect(it.select);
      const p = path ? path + '.' + it.alias : it.alias;
      const bucket = groups[p] || groups[path ? path + '.' + it.name : it.name] || { filters: [], logic: [] };
      const inner = rowJson(rel.table, b, sub, groups, p);
      const w = [rel.on(a, b), ...whereFor(b, bucket), ...inner.where];
      if (rel.toOne) {
        const ex = `(select ${inner.expr} from ${q(rel.table)} ${b} where ${w.join(' and ')} limit 1)`;
        if (it.spread) { fields.push(`'__spread__${it.alias}', ${ex}`); }
        else fields.push(`${lit(it.alias)}, ${ex}`);
        if (it.inner) extraWhere.push(`exists (select 1 from ${q(rel.table)} ${b} where ${w.join(' and ')})`);
      } else {
        const ord = bucket.order ? ` order by ${orderSql(b, bucket.order)}` : '';
        const lim = bucket.limit ? ` limit ${bucket.limit}` : '';
        fields.push(`${lit(it.alias)}, coalesce((select jsonb_agg(x.j) from (select ${inner.expr} j from ${q(rel.table)} ${b} where ${w.join(' and ')}${ord}${lim}) x), '[]'::jsonb)`);
        if (it.inner) extraWhere.push(`exists (select 1 from ${q(rel.table)} ${b} where ${w.join(' and ')})`);
      }
      continue;
    }
    if (it.col === '*') { fields.push(`'__star__', to_jsonb(${a})`); continue; }
    let e = colRef(a, it.col + (it.path || ''));
    if (it.cast) e = `(${e})::${it.cast}`;
    fields.push(`${lit(it.alias)}, ${e}`);
  }
  // compose: star merged with others
  const star = fields.filter(f => f.startsWith("'__star__'"));
  const others = fields.filter(f => !f.startsWith("'__star__'") && !f.startsWith("'__spread__"));
  const spreads = fields.filter(f => f.startsWith("'__spread__")).map(f => f.replace(/^'__spread__[^']*', /, ''));
  let expr = star.length ? `to_jsonb(${a})` : `'{}'::jsonb`;
  // jsonb_build_object has an arg limit of 100 -> chunk
  for (let i = 0; i < others.length; i += 40) expr += ` || jsonb_build_object(${others.slice(i, i + 40).join(', ')})`;
  for (const s of spreads) expr += ` || coalesce(${s}, '{}'::jsonb)`;
  return { expr, where: extraWhere };
}

function buildSelect(table, from, params, rangeHdr, withCount) {
  aliasN = 0;
  const groups = groupParams(params);
  const items = parseSelect(params.get('select'));
  const a = 't0';
  const rj = rowJson(table, a, items, groups, '');
  const where = [...whereFor(a, groups['']), ...rj.where];
  const root = groups[''];
  const ord = root.order ? ` order by ${orderSql(a, root.order)}` : '';
  let limit = root.limit, offset = root.offset;
  if (rangeHdr) { const m = /(\d+)-(\d+)?/.exec(rangeHdr); if (m) { offset = Number(m[1]); if (m[2]) limit = Number(m[2]) - offset + 1; } }
  const w = where.length ? ` where ${where.join(' and ')}` : '';
  const body = `select ${rj.expr} j from ${from} ${a}${w}${ord}${limit != null ? ' limit ' + limit : ''}${offset ? ' offset ' + offset : ''}`;
  const count = withCount ? `select count(*)::int n from ${from} ${a}${w}` : null;
  return { body, count, offset: offset || 0 };
}

function firma(dati) { return crypto.createHmac('sha256', SEGRETO).update(dati).digest('base64url'); }
function jwt(payload) { const d = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64(payload); return d + '.' + firma(d); }
function verifica(tok) {
  const p = String(tok || '').split('.');
  if (p.length !== 3) return null;
  const atteso = Buffer.from(firma(p[0] + '.' + p[1]));
  const dato = Buffer.from(p[2]);
  if (atteso.length !== dato.length || !crypto.timingSafeEqual(atteso, dato)) return null;
  try {
    const c = JSON.parse(Buffer.from(p[1], 'base64url').toString());
    if (!c.exp || c.exp * 1000 < Date.now()) return null;
    return c;
  } catch { return null; }
}
function claims(req) {
  const c = verifica(String(req.headers['authorization'] || '').replace(/^Bearer /i, ''));
  if (c && c.sub && c.typ !== 'refresh' && /^[0-9a-f-]{36}$/.test(c.sub)) return { sub: c.sub, role: 'authenticated', email: c.email };
  return null;
}
function passwordOk(p) {
  const atteso = crypto.createHash('sha256').update(String(process.env.DEMO_PASSWORD || '')).digest();
  const dato = crypto.createHash('sha256').update(String(p || '')).digest();
  return !!process.env.DEMO_PASSWORD && crypto.timingSafeEqual(atteso, dato);
}

async function withCtx(req, fn) {
  const c = claims(req);
  return sql.begin(async (tx0) => {
    // Protocollo esteso: un'istruzione per chiamata, nessuna concatenazione di comandi.
    const tx = { unsafe: (q, a = [], o = {}) => tx0.unsafe(q, a, { ...o, simple: false, prepare: false }) };
    if (c) {
      await tx.unsafe(`select set_config('request.jwt.claims', ${lit(JSON.stringify(c))}, true), set_config('request.jwt.claim.sub', ${lit(c.sub)}, true)`);
      await tx.unsafe(`set local role authenticated`);
    } else await tx.unsafe(`set local role anon`);
    return fn(tx);
  });
}

function pgErr(e) {
  const code = e.code || 'PGRST000';
  const status = code === '23505' ? 409 : code === '42501' ? 403 : code === 'PGRST116' ? 406 : code === '42P01' ? 404 : 400;
  return { status, body: { code, message: e.message, details: e.detail || null, hint: e.hint || null } };
}

const USERS = {}; // filled from auth.users
function b64(o) { return Buffer.from(JSON.stringify(o)).toString('base64url'); }
function session(u) {
  const exp = Math.floor(Date.now() / 1000) + 3600 * 12;
  const at = jwt({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', exp });
  const rt = jwt({ sub: u.id, typ: 'refresh', exp: Math.floor(Date.now() / 1000) + 3600 * 24 * 30 });
  return { access_token: at, token_type: 'bearer', expires_in: 3600 * 12, expires_at: exp, refresh_token: rt, user: userObj(u) };
}
function userObj(u) { return { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: { provider: 'email' }, user_metadata: u.raw_user_meta_data || {}, created_at: '2026-01-01T00:00:00Z', email_confirmed_at: '2026-01-01T00:00:00Z' }; }
// Ricerca utente per email, nome utente o id (funzione dedicata: il ruolo dell'API non legge le tabelle).
async function findUser(chiave) { const r = await sql.unsafe(`select id, email, raw_user_meta_data from public.demo_trova_utente($1)`, [String(chiave || '')], { simple: false, prepare: false }); return r[0]; }

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...cors, ...headers });
  res.end(body === undefined ? '' : (typeof body === 'string' ? body : JSON.stringify(body)));
}
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE,HEAD,OPTIONS', 'Access-Control-Expose-Headers': 'Content-Range, Content-Profile, Preference-Applied' };

async function readBody(req) { const chunks = []; for await (const c of req) chunks.push(c); const s = Buffer.concat(chunks).toString(); try { return s ? JSON.parse(s) : null; } catch { return s; } }

async function handle(req, res) {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') return send(res, 204);
  const parts = u.pathname.split('/').filter(Boolean);
  // ---------------- AUTH
  if (parts[0] === 'auth') {
    const body = await readBody(req);
    const ep = parts.slice(2).join('/');
    if (ep === 'token') {
      const gt = u.searchParams.get('grant_type');
      let usr = null;
      if (gt === 'password' && passwordOk(body?.password)) usr = await findUser(body.email);
      if (gt === 'refresh_token') { const r = verifica(body?.refresh_token); if (r && r.typ === 'refresh') usr = await findUser(r.sub); }
      if (!usr) return send(res, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials', code: 'invalid_credentials', msg: 'Invalid login credentials' });
      return send(res, 200, session(usr));
    }
    if (ep === 'user') {
      const c = claims(req); if (!c) return send(res, 401, { msg: 'Sessione non valida' });
      // updateUser({ data }): come Supabase, unisce i metadati del profilo (es. design scelto).
      if (req.method === 'PUT' && body && typeof body.data === 'object' && body.data) {
        await sql.unsafe(`select public.demo_aggiorna_metadati($1::uuid, ($2::text)::jsonb)`, [c.sub, JSON.stringify(body.data)], { simple: false, prepare: false });
      }
      const usr = await findUser(c.sub); if (!usr) return send(res, 401, { msg: 'Utente inesistente' }); return send(res, 200, userObj(usr));
    }
    if (ep === 'logout') return send(res, 204);
    if (ep === 'recover') return send(res, 200, {});
    return send(res, 200, {});
  }
  // ---------------- FUNCTIONS
  if (parts[0] === 'functions') {
    const name = parts[2];
    const body = await readBody(req);
    if (name === 'agency-auth' && body?.action === 'login') {
      const un = String(body.username || '').trim().toLowerCase();
      if (!passwordOk(body.password)) return send(res, 401, { error: 'Nome utente o password non corretti.' });
      const usr = await findUser(un);
      if (!usr) return send(res, 401, { error: 'Nome utente o password non corretti.' });
      return send(res, 200, { session: session(usr) });
    }
    if (name === 'agency-auth' && body?.action === 'recover') return send(res, 200, { message: 'Se il nome utente esiste, riceverai le istruzioni per reimpostare la password.' });
    if (name === 'send-order-email' && body?.action === 'snapshot') {
      // Solo lettura, come la funzione vera: ordine completo + casella dimostrativa. Nessun invio possibile.
      const r = await withCtx(req, (tx) => tx.unsafe(`select to_jsonb(o) || jsonb_build_object('clienti', to_jsonb(c), 'aziende', to_jsonb(a), 'ordini_righe', coalesce((select jsonb_agg(to_jsonb(r) || jsonb_build_object('prodotti', to_jsonb(p) || jsonb_build_object('brands', (select jsonb_build_object('name', b.name) from public.brands b where b.id = p.brand_id)))) from public.ordini_righe r left join public.prodotti p on p.id = r.prodotto_id where r.ordine_id = o.id), '[]'::jsonb)) as j from public.ordini o left join public.clienti c on c.id = o.cliente_id left join public.aziende a on a.id = o.azienda_id where o.id = ${lit(body.orderId)}`));
      if (!r[0]) return send(res, 404, { error: 'Ordine non trovato o non autorizzato.' });
      const box = 'ordini@agenzia-demo.invalid';
      return send(res, 200, { order: r[0].j, version: 'demo-' + Date.now(), mailboxes: [{ kind: 'agenzia', email: box, available: true }], senderEmail: box, requiredSender: box, senderAuthorised: true });
    }
    if (name === 'send-order-email') return send(res, 503, { error: 'Invio email disattivato nell\'ambiente di prova.' });
    return send(res, 503, { error: `Servizio "${name}" non disponibile nell'ambiente di prova.` });
  }
  // ---------------- STORAGE (tabella demo_storage: il disco del servizio non è persistente)
  if (parts[0] === 'storage') {
    let rest = parts.slice(2).map(decodeURIComponent);
    if (rest[0] === 'object' && !parts.includes('list') && !parts.includes('sign')) {
      rest = rest.slice(1);
      if (rest[0] === 'authenticated' || rest[0] === 'public') rest = rest.slice(1);
      const bucket = rest[0];
      if (req.method === 'DELETE' && rest.length === 1) {
        const body = await readBody(req);
        await withCtx(req, (tx) => tx.unsafe(`delete from public.demo_storage where bucket = $1 and path = any($2::text[])`, [bucket, (body?.prefixes || []).map(String)]));
        return send(res, 200, []);
      }
      const percorso = rest.slice(1).join('/');
      if (!bucket || !percorso || percorso.includes('..')) return send(res, 400, { message: 'path' });
      if (req.method === 'POST' || req.method === 'PUT') {
        if (!claims(req)) return send(res, 401, { message: 'Accesso richiesto' });
        const chunks = []; for await (const c of req) chunks.push(c);
        let buf = Buffer.concat(chunks);
        const ct = String(req.headers['content-type'] || '');
        const m = /boundary=(.+)$/.exec(ct);
        if (m) { const b = Buffer.from('--' + m[1]); const start = buf.indexOf(Buffer.from('\r\n\r\n'), buf.indexOf(b)) + 4; const end = buf.indexOf(b, start) - 2; buf = buf.subarray(start, end); }
        if (buf.length > 25 * 1024 * 1024) return send(res, 413, { message: 'File troppo grande' });
        const upsert = req.method === 'PUT' || /true/.test(String(req.headers['x-upsert'] || ''));
        const r = await withCtx(req, (tx) => tx.unsafe(`insert into public.demo_storage (bucket, path, content_type, data) values ($1, $2, $3, $4) on conflict (bucket, path) do ${upsert ? 'update set content_type = excluded.content_type, data = excluded.data' : 'nothing'} returning path`, [bucket, percorso, /multipart/.test(ct) ? 'application/octet-stream' : (ct || 'application/octet-stream'), buf]));
        if (!r.length) return send(res, 409, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
        return send(res, 200, { Key: bucket + '/' + percorso, Id: bucket + '/' + percorso });
      }
      if (req.method === 'GET' || req.method === 'HEAD') {
        const r = await withCtx(req, (tx) => tx.unsafe(`select content_type, data from public.demo_storage where bucket = $1 and path = $2`, [bucket, percorso]));
        if (!r.length) return send(res, 404, { statusCode: '404', error: 'not_found', message: 'Object not found' });
        res.writeHead(200, { 'Content-Type': r[0].content_type, ...cors }); return res.end(req.method === 'HEAD' ? undefined : r[0].data);
      }
    }
    if (req.method === 'POST' && parts.includes('list')) return send(res, 200, []);
    if (parts.includes('sign')) {
      // URL firmato: stesso percorso, leggibile con un token breve nella query.
      const rest2 = parts.slice(parts.indexOf('sign') + 1).map(decodeURIComponent);
      if (req.method === 'GET') {
        const t = verifica(u.searchParams.get('token'));
        if (!t || t.typ === 'refresh') return send(res, 400, { message: 'Link scaduto' });
        const finto = { headers: { authorization: 'Bearer ' + u.searchParams.get('token') } };
        const r = await withCtx(finto, (tx) => tx.unsafe(`select content_type, data from public.demo_storage where bucket = $1 and path = $2`, [rest2[0], rest2.slice(1).join('/')]));
        if (!r.length) return send(res, 404, { message: 'Object not found' });
        res.writeHead(200, { 'Content-Type': r[0].content_type, ...cors }); return res.end(r[0].data);
      }
      const c = claims(req);
      if (!c) return send(res, 401, { message: 'Accesso richiesto' });
      const t = jwt({ sub: c.sub, email: c.email, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 600 });
      return send(res, 200, { signedURL: `/object/sign/${rest2.map(encodeURIComponent).join('/')}?token=${t}` });
    }
    return send(res, 404, { statusCode: '404', error: 'not_found', message: 'Oggetto non presente nell\'ambiente di prova' });
  }
  if (parts[0] !== 'rest') return send(res, 404, { message: 'not found' });
  // ---------------- REST
  const prefer = String(req.headers['prefer'] || '');
  const accept = String(req.headers['accept'] || '');
  const single = accept.includes('vnd.pgrst.object');
  const params = u.searchParams;
  const finish = (rows, count, offset) => {
    if (single) {
      if (rows.length !== 1) return send(res, 406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${rows.length} rows`, hint: null });
      return send(res, 200, rows[0]);
    }
    const hdr = {};
    const n = rows.length;
    hdr['Content-Range'] = (n ? `${offset}-${offset + n - 1}` : '*') + '/' + (count != null ? count : '*');
    if (req.method === 'HEAD') return send(res, 200, undefined, hdr);
    return send(res, (req.method === 'POST' && parts[2] !== 'rpc') ? 201 : 200, rows, hdr);
  };
  try {
    if (parts[2] === 'rpc') {
      const fname = parts[3];
      const args = req.method === 'GET' || req.method === 'HEAD' ? Object.fromEntries([...params].filter(([k]) => !['select', 'order', 'limit', 'offset'].includes(k))) : ((await readBody(req)) || {});
      const variants = META.procs[fname];
      if (!variants) throw Object.assign(new Error(`funzione ${fname} non trovata`), { code: 'PGRST202' });
      const keys = Object.keys(args);
      const pr = variants.find(v => keys.every(k => v.argnames.includes(k))) || variants[0];
      const a = keys.map(k => {
        const i = pr.argnames.indexOf(k); const ty = pr.argtypes[i] || 'text'; const v = args[k];
        if (v === null) return `${q(k)} => null::${ty}`;
        if (ty.endsWith('[]')) return `${q(k)} => (select coalesce(array_agg(x), '{}') from jsonb_array_elements_text(${lit(JSON.stringify(v))}::jsonb) x)::${ty}`;
        if (ty === 'jsonb' || ty === 'json') return `${q(k)} => ${lit(JSON.stringify(v))}::${ty}`;
        return `${q(k)} => ${lit(typeof v === 'object' ? JSON.stringify(v) : v)}::${ty}`;
      }).join(', ');
      const rows = await withCtx(req, async (tx) => {
        if (pr.proretset || pr.typtype === 'c') {
          const r = await tx.unsafe(`select to_jsonb(f) j from ${q(fname)}(${a}) f`);
          return r.map(x => x.j);
        }
        const r = await tx.unsafe(`select to_jsonb(${q(fname)}(${a})) j`);
        return r[0].j;
      });
      if (Array.isArray(rows)) {
        if (single) return send(res, rows.length === 1 ? 200 : 406, rows.length === 1 ? rows[0] : { code: 'PGRST116', message: 'no rows' });
        if (pr.typtype === 'c' && !pr.proretset) return send(res, 200, rows[0] ?? null);
        return send(res, 200, rows);
      }
      return send(res, 200, typeof rows === 'string' ? JSON.stringify(rows) : rows);
    }
    const table = parts[2];
    if (!META.cols[table]) throw Object.assign(new Error(`relation "public.${table}" does not exist`), { code: '42P01' });
    const withCount = /count=(exact|planned|estimated)/.test(prefer);
    if (req.method === 'GET' || req.method === 'HEAD') {
      const b = buildSelect(table, q(table), params, req.headers['range'], withCount);
      const out = await withCtx(req, async (tx) => {
        const rows = (await tx.unsafe(b.body)).map(r => r.j);
        const count = b.count ? (await tx.unsafe(b.count))[0].n : null;
        return { rows, count };
      });
      return finish(out.rows, out.count, b.offset);
    }
    const body = await readBody(req);
    const ret = /return=representation/.test(prefer);
    const pkCols = META.pks[table] || ['id'];
    const typed = (rowsJson, keys) => `select ${keys.map(q).join(', ')} from jsonb_populate_recordset(null::public.${q(table)}, ${lit(JSON.stringify(rowsJson))}::jsonb)`;
    let cte;
    if (req.method === 'POST') {
      const rows = Array.isArray(body) ? body : [body];
      const validCols = new Set(META.cols[table].map(c => c.name));
      const keys = [...new Set(rows.flatMap(r => Object.keys(r)))].filter(k => validCols.has(k));
      const bad = [...new Set(rows.flatMap(r => Object.keys(r)))].filter(k => !validCols.has(k));
      if (bad.length) throw Object.assign(new Error(`Could not find the '${bad[0]}' column of '${table}' in the schema cache`), { code: 'PGRST204' });
      let conflict = '';
      if (/resolution=merge-duplicates/.test(prefer) || /resolution=ignore-duplicates/.test(prefer)) {
        const oc = (params.get('on_conflict') || pkCols.join(',')).split(',').map(s => s.trim());
        if (/ignore-duplicates/.test(prefer)) conflict = ` on conflict (${oc.map(q).join(',')}) do nothing`;
        else { const upd = keys.filter(k => !oc.includes(k)); conflict = ` on conflict (${oc.map(q).join(',')}) do ${upd.length ? 'update set ' + upd.map(k => `${q(k)} = excluded.${q(k)}`).join(', ') : 'nothing'}`; }
      }
      // keep defaults for missing keys per row: insert row by row when keys differ
      const sameKeys = rows.every(r => Object.keys(r).filter(k => validCols.has(k)).length === keys.length);
      if (sameKeys) cte = `insert into public.${q(table)} as t0 (${keys.map(q).join(', ')}) ${typed(rows, keys)}${conflict} returning *`;
      else cte = null;
      if (!cte) {
        const out = await withCtx(req, async (tx) => {
          const all = [];
          for (const r of rows) {
            const k = Object.keys(r).filter(x => validCols.has(x));
            const ins = `insert into public.${q(table)} as t0 (${k.map(q).join(', ')}) ${typed([r], k)}${conflict} returning *`;
            const b = buildSelect(table, `(${'select * from w'})`, new URLSearchParams(ret ? [['select', params.get('select') || '*']] : [['select', '*']]), null, false);
            all.push(...(await tx.unsafe(`with w as (${ins}) ${b.body}`)).map(x => x.j));
          }
          return all;
        });
        return ret ? finish(out, null, 0) : send(res, 201, undefined);
      }
    } else if (req.method === 'PATCH') {
      const validCols = new Set(META.cols[table].map(c => c.name));
      const keys = Object.keys(body || {}).filter(k => validCols.has(k));
      const groups = groupParams(params);
      const where = whereFor('t0', groups['']);
      cte = `update public.${q(table)} as t0 set (${keys.map(q).join(', ')}) = (${typed([body], keys)})${where.length ? ' where ' + where.join(' and ') : ''} returning t0.*`;
      if (keys.length === 1) cte = `update public.${q(table)} as t0 set ${q(keys[0])} = (${typed([body], keys)})${where.length ? ' where ' + where.join(' and ') : ''} returning t0.*`;
    } else if (req.method === 'DELETE') {
      const groups = groupParams(params);
      const where = whereFor('t0', groups['']);
      cte = `delete from public.${q(table)} as t0${where.length ? ' where ' + where.join(' and ') : ''} returning t0.*`;
    } else return send(res, 405, { message: 'method' });
    const sel = new URLSearchParams([['select', ret ? (params.get('select') || '*') : '*']]);
    const b = buildSelect(table, 'w', sel, null, false);
    const out = await withCtx(req, async (tx) => (await tx.unsafe(`with w as (${cte}) ${b.body}`)).map(x => x.j));
    if (!ret) return send(res, req.method === 'POST' ? 201 : 204, undefined, withCount ? { 'Content-Range': `*/${out.length}` } : {});
    return finish(out, null, 0);
  } catch (e) {
    const { status, body } = pgErr(e);
    if (process.env.DEMO_DEBUG) console.error(req.method, req.url, e.message);
    return send(res, status, body);
  }
}

async function avviaServer(connessione, segreto) {
  sql = connessione;
  SEGRETO = segreto;
  await loadMeta();
  return new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      if (req.url === '/salute') return send(res, 200, { ok: true });
      handle(req, res).catch(e => { console.error(req.method, req.url && req.url.split('?')[0], e.message); send(res, 500, { message: 'Errore del CRM dimostrativo' }); });
    }).listen(PORT, HOST, () => { console.log('CRM dimostrativo in ascolto su', HOST + ':' + PORT); resolve(s); });
  });
}
module.exports = { avviaServer };
