// API HTTP per l'app AMG (iPhone, iPad, computer). Ogni chiamata porta il
// token di sessione dell'app: il worker chiede al CRM chi è e se è il profilo
// di Tommaso (controllo nel database). Nessuna API restituisce password,
// chiavi o il testo integrale delle email.

import { createHash, randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import http from "node:http";
import { config, formaPasswordApp } from "./config.ts";
import { Crm, ErroreCrm, abbina, eTitolare, leggiComeUtente, utenteDaJwt } from "./crm.ts";
import { impostazioni, leggiFile, sql } from "./db.ts";
import { ambiente, analizzaGrezzo, elaboraSubito, giro, guasti, registra } from "./motore.ts";
import { abbinaMail, allegatoMail, dettaglioMail, elencoMail, idDaRif, ignoraMail, vistoMail } from "./mail.ts";
import { cercaMail, intestazioniMail, riepilogoMail, segnaRisposta, testoAllegato } from "./assistente.ts";
import { descriviErroreImap, ultimi } from "./sorgenti/imap.ts";
import type { Analisi } from "./analisi/piano.ts";
import { NON_PRODOTTO } from "./analisi/catalogo.ts";
import { statoAi } from "./ai.ts";

class Errore extends Error {
  stato: number;
  constructor(stato: number, m: string) {
    super(m);
    this.stato = stato;
  }
}

const CAMPIONI = new URL("../campioni/", import.meta.url);
const elencoCampioni = () => readdirSync(CAMPIONI).filter((f) => f.endsWith(".eml")).map((f) => f.replace(/\.eml$/, "")).sort();

type Utente = { id: string; jwt: string; titolare: boolean };
const cache = new Map<string, { u: Utente; fino: number }>();

async function autentica(req: http.IncomingMessage): Promise<Utente> {
  const h = String(req.headers.authorization ?? "");
  const jwt = h.replace(/^Bearer\s+/i, "");
  if (!jwt || jwt === h) throw new Errore(401, "Accesso richiesto");
  const k = createHash("sha256").update(jwt).digest("hex");
  const c = cache.get(k);
  if (c && c.fino > Date.now()) return c.u;
  const utente = await utenteDaJwt(jwt);
  if (!utente) throw new Errore(401, "Sessione scaduta: accedi di nuovo");
  const u = { id: utente.id, jwt, titolare: await eTitolare(jwt, utente.id) };
  cache.set(k, { u, fino: Date.now() + 60_000 });
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return u;
}

async function soloTommaso(req: http.IncomingMessage): Promise<Utente> {
  const u = await autentica(req);
  if (!u.titolare) throw new Errore(403, "Agente email riservato al profilo di Tommaso Salti");
  const imp = await impostazioni();
  if (imp.titolare_id && imp.titolare_id !== u.id) throw new Errore(403, "Agente collegato a un altro profilo");
  return u;
}

async function corpo(req: http.IncomingMessage, max = 20 * 1024 * 1024): Promise<Record<string, unknown>> {
  const parti: Buffer[] = [];
  let n = 0;
  for await (const p of req) {
    n += (p as Buffer).length;
    if (n > max) throw new Errore(413, "Richiesta troppo grande");
    parti.push(p as Buffer);
  }
  const s = Buffer.concat(parti).toString("utf8");
  if (!s) return {};
  try {
    return JSON.parse(s) as Record<string, unknown>;
  } catch {
    throw new Errore(400, "JSON non valido");
  }
}

function soloDemo() {
  if (!config.demo) throw new Errore(403, "Disponibile solo nell'ambiente dimostrativo");
}

/** Analisi da mostrare: cosa ha capito e cosa creerebbe, senza i payload tecnici. */
function perAnteprima(a: Analisi) {
  return {
    categoria: a.categoria,
    motivi: a.motivi,
    mittente: a.mittente,
    mittenteEffettivo: a.mittenteEffettivo,
    inoltratoDa: a.inoltratoDa,
    mandante: a.mandante,
    grossista: a.grossista,
    documenti: a.documenti,
    scadenza: a.scadenza,
    azioni: a.azioni.map((x) => ({ chiave: x.chiave, tipo: x.tipo, titolo: x.titolo, dove: x.dove, daVerificare: x.daVerificare, soloCoda: x.soloCoda, candidati: x.candidati ?? null })),
  };
}

async function stato() {
  const imp = await impostazioni();
  const caselle = await sql`select indirizzo, attiva, stato, lettura_dal, ultimo_ok, ultimo_errore, ultimo_errore_at, prossima_esecuzione, ultimo_uid::text from agente.caselle order by indirizzo desc`;
  const [conteggi] = await sql`
    select
      (select count(*)::int from agente.messaggi where stato in ('in_coda','in_lavoro')) as in_attesa,
      (select count(*)::int from agente.messaggi where stato = 'errore') as errori,
      (select count(*)::int from agente.azioni where stato in ('in_coda','errore') or (stato in ('applicata','simulata') and da_verificare is not null)) as da_verificare,
      (select count(*)::int from agente.azioni where stato = 'applicata' and applicata_at > now() - interval '24 hours') as create_24h`;
  return {
    collegato: !!imp.crm_token,
    collegato_at: imp.collegato_at,
    in_pausa: imp.in_pausa,
    modalita_prova: imp.modalita_prova,
    ora_richiamo: imp.ora_richiamo,
    anticipo_giorni: imp.anticipo_giorni,
    intervallo_minuti: config.intervalloMinuti,
    demo: config.demo,
    caselle: caselle.map((c) => {
      const conf = config.caselle.find((x) => x.indirizzo === c.indirizzo);
      const pw = !!conf?.password;
      // Lo stato salvato cambia solo al giro di lettura: qui si allinea subito alla password presente o tolta.
      const st = !pw ? "non_collegata" : c.stato === "non_collegata" ? "pronta" : c.stato;
      return { ...c, stato: st, nome: conf?.nome ?? c.indirizzo, password_presente: pw, password_forma: formaPasswordApp(conf?.password ?? null) };
    }),
    conteggi,
    // AI facoltativa: mai la chiave, solo se è presente e come sta andando.
    ai: { attiva: !!config.ai.chiave, modello: config.ai.chiave ? config.ai.modello : null, chiamate_oggi: statoAi.chiamateOggi(), ultimo_errore: statoAi.ultimoErrore, ultimo_errore_at: statoAi.ultimoErroreAt },
  };
}

async function coda() {
  return sql`
    select a.chiave, a.tipo, a.titolo, a.dove, a.stato, a.da_verificare, a.correggibile, a.candidati, a.abbinare, a.errore, a.risultato, a.lotto, a.creato_at,
      m.id::text as messaggio_id, m.casella, m.mittente, m.oggetto, m.ricevuta, m.categoria,
      m.analisi->'mandante' as mandante, m.analisi->'grossista' as grossista, m.correzioni
    from agente.azioni a join agente.messaggi m on m.id = a.messaggio_id
    where a.stato in ('in_coda','errore') or (a.stato in ('applicata','simulata') and a.da_verificare is not null and a.creato_at > now() - interval '30 days')
    union all
    select null, 'messaggio', coalesce(m.oggetto, '(senza oggetto)'), null, 'errore', 'Elaborazione non riuscita: ' || coalesce(m.errore, ''), '{categoria}'::text[], null, null, m.errore, null, m.lotto, m.aggiornato_at,
      m.id::text, m.casella, m.mittente, m.oggetto, m.ricevuta, m.categoria, m.analisi->'mandante', m.analisi->'grossista', m.correzioni
    from agente.messaggi m where m.stato = 'errore'
    order by ricevuta desc limit 200`;
}

async function elementi(limite: number) {
  return sql`
    select a.chiave, a.tipo, a.titolo, a.dove, a.stato, a.da_verificare, a.risultato, a.lotto, a.applicata_at, a.creato_at,
      m.id::text as messaggio_id, m.casella, m.mittente, m.oggetto, m.ricevuta,
      m.analisi->'mandante' as mandante, m.analisi->'grossista' as grossista
    from agente.azioni a join agente.messaggi m on m.id = a.messaggio_id
    where a.stato in ('applicata','simulata')
    order by coalesce(a.applicata_at, a.creato_at) desc limit ${limite}`;
}

function cors(req: http.IncomingMessage): Record<string, string> {
  const o = String(req.headers.origin ?? "");
  // Voci "https://*.dominio" valgono per i sottodomini (es. app pubblicata su Lovable).
  const ammessa = (v: string) => v === o || (v.includes("://*.") && o.startsWith(v.split("*.")[0]) && o.endsWith("." + v.split("*.")[1]) && !o.slice(v.split("*.")[0].length).includes("/"));
  const ok = !config.origini.length || config.origini.some(ammessa) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
  return ok && o
    ? { "Access-Control-Allow-Origin": o, Vary: "Origin", "Access-Control-Allow-Headers": "authorization, content-type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Max-Age": "600" }
    : {};
}

function invia(res: http.ServerResponse, h: Record<string, string>, stato: number, dati: unknown) {
  res.writeHead(stato, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...h });
  res.end(JSON.stringify(dati, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
}

async function instrada(req: http.IncomingMessage, res: http.ServerResponse, h: Record<string, string>) {
  const url = new URL(req.url ?? "/", "http://x");
  const p = url.pathname.replace(/\/+$/, "") || "/";
  const metodo = req.method ?? "GET";

  if (p === "/salute") return invia(res, h, 200, { ok: true });

  // File di un documento creato dall'agente: chiunque possa vedere quel documento in AMG.
  const mf = /^\/file\/([0-9a-f]{64})$/.exec(p);
  if (mf && metodo === "GET") {
    const u = await autentica(req);
    const percorso = url.searchParams.get("path") ?? "";
    if (!percorso.includes(`/agente-email/${mf[1]}/`)) throw new Errore(400, "Percorso non valido");
    const visibili = await leggiComeUtente<{ id: string }[]>(u.jwt, `/rest/v1/documenti?select=id&storage_path=eq.${encodeURIComponent(percorso)}&limit=1`);
    if (!visibili.length) throw new Errore(404, "Documento non trovato o non autorizzato");
    const f = await leggiFile(mf[1]);
    if (!f) throw new Errore(404, "File non disponibile");
    res.writeHead(200, { "Content-Type": f.mime, "Content-Length": String(f.contenuto.length), "Cache-Control": "private, max-age=300", ...h });
    return res.end(f.contenuto);
  }

  const u = await soloTommaso(req);

  if (p === "/stato" && metodo === "GET") return invia(res, h, 200, await stato());

  if (p === "/collega" && metodo === "POST") {
    // La chiave nasce e resta qui; nel CRM va solo la sua impronta, registrata con la sessione di Tommaso.
    const token = randomBytes(32).toString("base64url");
    await abbina(u.jwt, createHash("sha256").update(token).digest("hex"));
    const ctx = await new Crm(token).contesto();
    if (ctx.titolare !== u.id) throw new Errore(403, "Collegamento non riuscito");
    await sql`update agente.impostazioni set titolare_id = ${u.id}, crm_token = ${token}, collegato_at = now(), aggiornato_at = now() where id = 1`;
    return invia(res, h, 200, await stato());
  }

  if (p === "/impostazioni" && metodo === "POST") {
    const b = await corpo(req);
    const imp = await impostazioni();
    const ora = typeof b.ora_richiamo === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(b.ora_richiamo) ? b.ora_richiamo : imp.ora_richiamo;
    const anticipo = typeof b.anticipo_giorni === "number" && b.anticipo_giorni >= 0 && b.anticipo_giorni <= 14 ? Math.round(b.anticipo_giorni) : imp.anticipo_giorni;
    const pausa = typeof b.in_pausa === "boolean" ? b.in_pausa : imp.in_pausa;
    const prova = typeof b.modalita_prova === "boolean" ? b.modalita_prova : imp.modalita_prova;
    await sql`update agente.impostazioni set in_pausa = ${pausa}, modalita_prova = ${prova}, ora_richiamo = ${ora}, anticipo_giorni = ${anticipo}, aggiornato_at = now() where id = 1`;
    if (!pausa) void giro({ forza: true });
    return invia(res, h, 200, await stato());
  }

  const mc = /^\/caselle\/([^/]+)$/.exec(p);
  if (mc && metodo === "POST") {
    const indirizzo = decodeURIComponent(mc[1]).toLowerCase();
    const conf = config.caselle.find((c) => c.indirizzo === indirizzo);
    if (!conf) throw new Errore(404, "Casella sconosciuta");
    const b = await corpo(req);
    if (b.attiva === true && !conf.password) throw new Errore(409, `Manca la password per le app di ${indirizzo} su Railway`);
    // L'istante di inizio lettura si fissa alla prima attivazione e non cambia più.
    await sql`update agente.caselle set attiva = ${b.attiva === true}, lettura_dal = coalesce(lettura_dal, case when ${b.attiva === true} then now() end), prossima_esecuzione = case when ${b.attiva === true} then now() else null end, aggiornato_at = now() where indirizzo = ${indirizzo}`;
    if (b.attiva === true) void giro();
    return invia(res, h, 200, await stato());
  }

  if (p === "/esegui" && metodo === "POST") {
    await giro({ forza: true });
    return invia(res, h, 200, await stato());
  }

  if (p === "/coda" && metodo === "GET") return invia(res, h, 200, await coda());
  if (p === "/elementi" && metodo === "GET") return invia(res, h, 200, await elementi(Math.min(200, Number(url.searchParams.get("limite") ?? 50) || 50)));

  const mcor = /^\/messaggi\/(\d+)\/(correggi|riprova)$/.exec(p);
  if (mcor && metodo === "POST") {
    const id = BigInt(mcor[1]);
    if (mcor[2] === "correggi") {
      const b = await corpo(req);
      const cor: Record<string, unknown> = {};
      if (["lavoro", "personale", "pubblicita", "informativa"].includes(String(b.categoria))) cor.categoria = b.categoria;
      for (const k of ["mandante_id", "cliente_id", "ordine_id"]) {
        if (b[k] === null || (typeof b[k] === "string" && /^[0-9a-f-]{36}$/i.test(b[k] as string))) cor[k] = b[k];
      }
      // Prodotti abbinati a mano: solo prodotti del catalogo della mandante della mail.
      if (b.prodotti && typeof b.prodotti === "object") {
        const [m] = await sql<{ mandante: string | null; correzioni: { mandante_id?: string | null; prodotti?: Record<string, string> } }[]>`
          select coalesce(correzioni->>'mandante_id', analisi->'mandante'->>'id') as mandante, correzioni from agente.messaggi where id = ${id}`;
        if (!m?.mandante) throw new Errore(409, "Prima indica la mandante di questa mail");
        const amb = await ambiente();
        if (!amb) throw new Errore(409, "Agente non collegato al CRM");
        const scelti: Record<string, string> = {};
        for (const [testo, prodotto] of Object.entries(b.prodotti as Record<string, unknown>)) {
          if (typeof prodotto !== "string" || !testo || testo.length > 300) continue;
          // "Non è un prodotto" (bancale, contrassegno…): la riga si salta, anche nelle prossime mail.
          if (prodotto !== NON_PRODOTTO && !amb.ctx.prodotti.some((x) => x.id === prodotto && x.azienda_id === m.mandante)) throw new Errore(400, "Prodotto non presente nel catalogo della mandante");
          scelti[testo] = prodotto;
        }
        const originali = (Array.isArray(b.originali) ? b.originali : []) as { testo?: string; originale?: string }[];
        for (const [testo, prodotto] of Object.entries(scelti)) {
          const originale = originali.find((o) => o.testo === testo)?.originale?.slice(0, 200) ?? null;
          // Memoria del bot: la stessa scritta della stessa mandante sarà abbinata da sola le prossime volte.
          await sql`insert into agente.abbinamenti (azienda_id, testo, prodotto_id, originale) values (${m.mandante}, ${testo}, ${prodotto === NON_PRODOTTO ? null : prodotto}, ${originale})
            on conflict (azienda_id, testo) do update set prodotto_id = excluded.prodotto_id, originale = coalesce(excluded.originale, agente.abbinamenti.originale), creato_at = now()`;
        }
        cor.prodotti = { ...(m.correzioni.prodotti ?? {}), ...scelti };
      }
      // Le correzioni restano sul messaggio: ogni rielaborazione successiva le rispetta.
      await sql`update agente.messaggi set correzioni = correzioni || ${sql.json(cor as never)}, stato = 'in_coda', tentativi = 0, prossimo_tentativo = now(), errore = null where id = ${id} and stato <> 'duplicato'`;
    } else {
      await sql`update agente.messaggi set stato = 'in_coda', tentativi = 0, prossimo_tentativo = now() where id = ${id} and stato = 'errore'`;
    }
    // Dalla pagina Mail: la mail si rielabora subito e torna il dettaglio aggiornato.
    if (url.searchParams.get("risposta") === "mail") {
      const amb = await ambiente();
      if (!amb) throw new Errore(409, "Agente non collegato al CRM");
      await elaboraSubito(id, amb);
      return invia(res, h, 200, await dettaglioMail(id, amb));
    }
    await giro();
    return invia(res, h, 200, await coda());
  }

  // ── Pagina Mail ──
  if (p === "/mail" && metodo === "GET") {
    const f = Object.fromEntries(["vista", "q", "mandante", "cliente", "categoria", "dal", "al"].map((k) => [k, url.searchParams.get(k) ?? undefined]));
    return invia(res, h, 200, await elencoMail(f, await ambiente()));
  }

  if (p === "/mail/rif" && metodo === "GET") {
    const rif = url.searchParams.get("rif") ?? "";
    const id = rif ? await idDaRif(rif) : null;
    if (!id) throw new Errore(404, "Mail non trovata");
    return invia(res, h, 200, { id });
  }

  const mm = /^\/mail\/(\d+)(?:\/(abbina|visto|ignora|allegati\/(\d+)))?$/.exec(p);
  if (mm) {
    const id = BigInt(mm[1]);
    if (!mm[2] && metodo === "GET") return invia(res, h, 200, await dettaglioMail(id, await ambiente()));
    if (mm[3] && metodo === "GET") {
      const a = await allegatoMail(id, Number(mm[3]));
      const nome = a.nome.replace(/[\r\n"]/g, "_");
      // In linea solo PDF e immagini; il resto si scarica (mai HTML eseguito dal dominio del worker).
      const sicuro = /^(application\/pdf|image\/(png|jpeg|gif|webp))$/i.test(a.mime);
      res.writeHead(200, {
        "Content-Type": sicuro ? a.mime : "application/octet-stream",
        "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'",
        "Content-Length": String(a.contenuto.length),
        "Content-Disposition": `${sicuro ? "inline" : "attachment"}; filename="${nome.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(a.nome)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=300",
        ...h,
      });
      return res.end(a.contenuto);
    }
    if (mm[2] === "abbina" && metodo === "POST") {
      const amb = await ambiente();
      if (!amb) throw new Errore(409, "Agente non collegato al CRM");
      return invia(res, h, 200, await abbinaMail(id, await corpo(req), amb));
    }
    if (mm[2] === "ignora" && metodo === "POST") {
      const b = await corpo(req);
      await ignoraMail(id, b.ignora !== false);
      return invia(res, h, 200, await dettaglioMail(id, await ambiente()));
    }
    if (mm[2] === "visto" && metodo === "POST") {
      await vistoMail(id);
      return invia(res, h, 200, await dettaglioMail(id, await ambiente()));
    }
  }

  const mrip = /^\/azioni\/(.+)\/ripristina$/.exec(p);
  if (mrip && metodo === "POST") {
    await sql`update agente.azioni set stato = 'da_applicare', tentativi = 0, errore = null where chiave = ${decodeURIComponent(mrip[1])} and stato = 'scartata' and payload is not null`;
    await giro();
    return invia(res, h, 200, await coda());
  }

  const msc = /^\/azioni\/(.+)\/scarta$/.exec(p);
  if (msc && metodo === "POST") {
    await sql`update agente.azioni set stato = 'scartata' where chiave = ${decodeURIComponent(msc[1])} and stato in ('in_coda','errore','simulata','da_applicare')`;
    return invia(res, h, 200, await coda());
  }

  // ── Assistente AMG (sola lettura, più la registrazione della risposta inviata) ──
  if (p === "/assistente/cerca" && metodo === "GET") {
    const g = (k: string) => url.searchParams.get(k) ?? undefined;
    return invia(res, h, 200, await cercaMail({ q: g("q"), mittente: g("mittente"), destinatario: g("destinatario"), dal: g("dal"), al: g("al"), cliente: g("cliente"), mandante: g("mandante"), etichetta: g("etichetta"), da_rispondere: g("da_rispondere") === "1", limite: Number(g("limite") ?? 15) || 15 }, await ambiente()));
  }
  if (p === "/assistente/riepilogo" && metodo === "GET") return invia(res, h, 200, await riepilogoMail(await ambiente()));
  const mas = /^\/assistente\/mail\/(\d+)\/(intestazioni|allegati\/(\d+)\/testo|risposta)$/.exec(p);
  if (mas) {
    const id = BigInt(mas[1]);
    if (mas[2] === "intestazioni" && metodo === "GET") {
      const r = await intestazioniMail(id);
      if (!r) throw new Errore(404, "Mail non trovata o contenuto non conservato");
      return invia(res, h, 200, r);
    }
    if (mas[3] && metodo === "GET") {
      const r = await testoAllegato(id, Number(mas[3]));
      if (!r) throw new Errore(404, "Allegato non trovato");
      return invia(res, h, 200, r);
    }
    if (mas[2] === "risposta" && metodo === "POST") {
      const b = await corpo(req, 64 * 1024);
      const pid = typeof b.provider_message_id === "string" ? b.provider_message_id.trim() : "";
      if (!pid || pid.length > 200) throw new Errore(400, "Identificativo Gmail mancante");
      return invia(res, h, 200, { ok: await segnaRisposta(id, pid) });
    }
  }

  if (p === "/campioni" && metodo === "GET") return invia(res, h, 200, elencoCampioni());

  // Anteprima senza salvare: nessun cursore, nessuna scrittura (né qui né nel CRM).
  if (p === "/anteprima" && metodo === "POST") {
    const b = await corpo(req);
    const amb = await ambiente();
    if (!amb) throw new Errore(409, "Collega prima l'agente al CRM");
    const sorgenti: { nome: string; raw: Buffer; ricevuta?: Date }[] = [];
    if (Array.isArray(b.campioni)) {
      const noti = new Set(elencoCampioni());
      for (const c of b.campioni.map(String).filter((c) => noti.has(c))) sorgenti.push({ nome: c, raw: readFileSync(new URL(`${c}.eml`, CAMPIONI)) });
    }
    if (typeof b.casella === "string") {
      const conf = config.caselle.find((c) => c.indirizzo === b.casella);
      if (!conf?.password) throw new Errore(409, `Manca la password per le app di ${String(b.casella)}`);
      let messaggi: Awaited<ReturnType<typeof ultimi>>;
      try {
        messaggi = await ultimi(conf, Math.min(20, Number(b.n ?? 10) || 10));
      } catch (e) {
        const forma = formaPasswordApp(conf.password);
        throw new Errore(502, descriviErroreImap(e) + (forma === "sospetta" ? ". La variabile su Railway non ha la forma di una password per le app (16 lettere): forse è la password dell'account" : ""));
      }
      for (const m of messaggi) sorgenti.push({ nome: `${conf.indirizzo} · UID ${m.uid}`, raw: m.raw, ricevuta: m.ricevuta });
    }
    const out = [];
    for (const s of sorgenti) {
      try {
        const { msg, analisi } = await analizzaGrezzo(s.raw, s.ricevuta ?? new Date(), amb, null);
        out.push({ nome: s.nome, oggetto: msg.oggetto, da: msg.da, ricevuta: msg.ricevuta, allegati: msg.allegati.map((a) => ({ nome: a.nome, leggibile: a.leggibile, motivo: a.motivoIlleggibile })), analisi: perAnteprima(analisi) });
      } catch (e) {
        out.push({ nome: s.nome, errore: (e as Error).message });
      }
    }
    return invia(res, h, 200, out);
  }

  // ── Prova con dati dimostrativi (solo ambiente demo) ──
  if (p === "/prova/avvia" && metodo === "POST") {
    soloDemo();
    const b = await corpo(req);
    const noti = elencoCampioni();
    const scelti = Array.isArray(b.campioni) ? b.campioni.map(String).filter((c) => noti.includes(c)) : noti;
    const lotto = `prova-${new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14)}`;
    const [{ base }] = await sql<{ base: number }[]>`select coalesce(max(uid), 0)::int as base from agente.messaggi where casella = 'prova'`;
    let i = 0;
    for (const c of scelti) {
      const raw = readFileSync(new URL(`${c}.eml`, CAMPIONI));
      const data = /^Date:\s*(.+)$/im.exec(raw.toString("latin1"))?.[1];
      await registra("prova", 0n, base + ++i, data ? new Date(data) : new Date(), raw, lotto);
    }
    await giro();
    return invia(res, h, 200, { lotto, messaggi: scelti.length });
  }

  if (p === "/prova/lotti" && metodo === "GET") {
    soloDemo();
    return invia(res, h, 200, await sql`
      select m.lotto, min(m.creato_at) as creato_at, count(distinct m.id)::int as messaggi,
        count(a.chiave) filter (where a.stato = 'applicata')::int as applicate,
        count(a.chiave) filter (where a.stato in ('in_coda','errore'))::int as da_verificare,
        count(distinct m.id) filter (where m.stato = 'duplicato')::int as duplicati
      from agente.messaggi m left join agente.azioni a on a.messaggio_id = m.id
      where m.lotto is not null group by m.lotto order by min(m.creato_at) desc`);
  }

  if (p === "/prova/annulla" && metodo === "POST") {
    soloDemo();
    const b = await corpo(req);
    const lotto = String(b.lotto ?? "");
    if (!/^prova-\d{14}$/.test(lotto)) throw new Errore(400, "Lotto non valido");
    const amb = await ambiente();
    if (!amb) throw new Errore(409, "Agente non collegato");
    const esito = await amb.crm.annullaLotto(lotto);
    await sql`delete from agente.messaggi where lotto = ${lotto}`;
    await sql`delete from agente.file f where not exists (select 1 from agente.messaggi where raw_sha = f.sha256) and not exists (select 1 from agente.azioni where allegato_sha = f.sha256)`;
    return invia(res, h, 200, esito);
  }

  if (p === "/prova/riavvio" && metodo === "POST") {
    soloDemo();
    guasti.fermaDopoApplica = true;
    return invia(res, h, 200, { armato: true, nota: "Il worker si fermerà subito dopo la prossima scrittura nel CRM, prima di registrarla." });
  }

  throw new Errore(404, "Percorso sconosciuto");
}

export function avviaApi() {
  const server = http.createServer((req, res) => {
    const h = cors(req);
    if (req.method === "OPTIONS") {
      res.writeHead(204, h);
      return res.end();
    }
    instrada(req, res, h).catch((e: Error & { stato?: number }) => {
      const stato = e instanceof Errore ? e.stato : (e.stato ?? 500);
      if (stato >= 500) console.error(new Date().toISOString(), req.method, req.url?.split("?")[0], e.message);
      // Errori del CRM: il messaggio è già in italiano o è quello del CRM, mai credenziali.
      const leggibile = e instanceof Errore || (e instanceof ErroreCrm && /migrazione 0040|CRM non configurato/.test(e.message));
      invia(res, h, stato, { errore: stato >= 500 && !leggibile ? "Errore interno del servizio agente email" : e.message });
    });
  });
  server.listen(config.porta, () => console.log(`agente email in ascolto su :${config.porta}`));
  return server;
}
