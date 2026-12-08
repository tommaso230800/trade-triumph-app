// Diagnosi in sola lettura, attiva solo se è impostata la variabile
// DIAGNOSI_CERCA (espressione, es. "polara|mastri"): all'avvio scrive nel log
// cosa il bot ha ricavato dalle mail degli ultimi giorni che corrispondono
// (analisi, azioni, testo letto dagli allegati) e cosa trova nel CRM.
// Non scrive nulla né nel database dell'agente né nel CRM.

import { sql, leggiFile } from "./db.ts";
import { leggiMessaggio } from "./analisi/mime.ts";
import { ambiente, lettura } from "./motore.ts";
import { config } from "./config.ts";
import { pianifica, type Correzioni } from "./analisi/piano.ts";

function log(titolo: string, dato: unknown) {
  console.log(`[diagnosi] ${titolo}: ${typeof dato === "string" ? dato : JSON.stringify(dato)}`);
}

export async function diagnosi(cerca: string, giorni = 3) {
  const re = new RegExp(cerca, "i");
  const messaggi = await sql<{ id: bigint; ricevuta: Date; mittente: string | null; oggetto: string | null; stato: string; categoria: string | null; errore: string | null; analisi: unknown; raw_sha: string | null; correzioni: Correzioni | null }[]>`
    select id, ricevuta, mittente, oggetto, stato, categoria, errore, analisi, raw_sha, correzioni from agente.messaggi
    where ricevuta > now() - ${giorni + " days"}::interval and casella <> 'prova' order by ricevuta`;
  log("messaggi recenti", messaggi.map((m) => ({ id: String(m.id), ricevuta: m.ricevuta, mittente: m.mittente, oggetto: m.oggetto, stato: m.stato, categoria: m.categoria })));
  const amb = await ambiente().catch(() => null);
  if (amb) {
    log("aziende CRM", amb.ctx.aziende.map((a) => a.nome));
    log("aziende trovate", amb.ctx.aziende.filter((a) => re.test(JSON.stringify(a))));
    log("clienti trovati", amb.ctx.clienti.filter((c) => re.test(JSON.stringify(c))).slice(0, 10));
    const perAzienda = new Map<string, number>();
    for (const p of amb.ctx.prodotti) perAzienda.set(p.azienda_id, (perAzienda.get(p.azienda_id) ?? 0) + 1);
    log("prodotti per azienda", amb.ctx.aziende.map((a) => `${a.nome}: ${perAzienda.get(a.id) ?? 0}`));
    // Aziende cercate: catalogo con i codici e ordini degli ultimi 13 mesi (testata), per preparare import e confronti.
    for (const az of amb.ctx.aziende.filter((a) => re.test(a.nome)).slice(0, 3)) {
      log(`catalogo ${az.nome}`, amb.ctx.prodotti.filter((p) => p.azienda_id === az.id).map((p) => `${p.codice ?? "-"} | ${p.nome}${p.formato ? ` [${p.formato}]` : ""} · ${p.pezzi_per_cartone}pz · ${p.prezzo_vendita ?? p.prezzo_listino}`));
      const oggi = new Date();
      const nomeCliente = new Map(amb.ctx.clienti.map((c) => [c.id, c.nome]));
      for (let m = 12; m >= 0; m--) {
        const dal = new Date(Date.UTC(oggi.getUTCFullYear(), oggi.getUTCMonth() - m, 1)).toISOString().slice(0, 10);
        const al = new Date(Date.UTC(oggi.getUTCFullYear(), oggi.getUTCMonth() - m + 1, 0)).toISOString().slice(0, 10);
        const ordini = await amb.crm.ordini({ azienda: az.id, cliente: null, dal, al, codice: null }).catch(() => []);
        if (ordini.length) log(`ordini ${az.nome} ${dal.slice(0, 7)}`, ordini.map((o) => `${o.data_ordine} ${o.codice ?? "-"} ${o.status} ${o.totale} · ${nomeCliente.get(o.cliente_id ?? "") ?? o.cliente_id} · ${o.righe.length} righe${o.note ? ` · ${o.note.slice(0, 60)}` : ""}`));
      }
    }
  }
  for (const m of messaggi) {
    const file = m.raw_sha ? await leggiFile(m.raw_sha) : null;
    const msg = file ? await leggiMessaggio(file.contenuto, m.ricevuta) : null;
    const testoTutto = [m.mittente, m.oggetto, msg?.testo, ...(msg?.allegati.map((a) => `${a.nome} ${a.testo}`) ?? [])].join(" ");
    if (!re.test(testoTutto)) continue;
    log(`messaggio ${m.id}`, { ricevuta: m.ricevuta, mittente: m.mittente, oggetto: m.oggetto, stato: m.stato, categoria: m.categoria, errore: m.errore });
    log(`analisi ${m.id}`, m.analisi);
    const azioni = await sql`select chiave, tipo, titolo, stato, da_verificare, errore, candidati from agente.azioni where messaggio_id = ${m.id} order by creato_at`;
    log(`azioni ${m.id}`, azioni);
    if (!msg) continue;
    if (amb) {
      // Prova a secco con il codice attuale: nessuna scrittura, solo letture dal CRM.
      const prova = await pianifica(msg, amb.ctx, lettura(amb), { caselle: config.caselle.map((c) => c.indirizzo), preferenze: { ora: amb.imp.ora_richiamo, anticipoGiorni: amb.imp.anticipo_giorni }, lotto: null, correzioni: m.correzioni ?? undefined }).catch((e) => ({ errore: (e as Error).message }));
      if ("errore" in prova) log(`prova ${m.id}`, prova);
      else {
        log(`prova ${m.id}`, { categoria: prova.categoria, segnali: prova.segnali, mandante: prova.mandante, grossista: prova.grossista, mittenteEffettivo: prova.mittenteEffettivo });
        for (const az of prova.azioni) {
          const bozza = (az.crm?.bozza as { payload?: { righe?: { prodotto_nome: string; quantita_cartoni: number; prezzo_unitario: string }[] } } | undefined)?.payload?.righe;
          log(`prova ${m.id} azione`, { tipo: az.tipo, titolo: az.titolo, daVerificare: az.daVerificare, righe: bozza?.map((r) => `${r.quantita_cartoni} ct ${r.prodotto_nome} @ ${r.prezzo_unitario}`) });
        }
        if (prova.mandante) log(`catalogo ${prova.mandante.nome}`, amb.ctx.prodotti.filter((p) => p.azienda_id === prova.mandante!.id).map((p) => `${p.nome}${p.formato ? ` [${p.formato}]` : ""} · ${p.pezzi_per_cartone}pz · ${p.prezzo_vendita ?? p.prezzo_listino}`));
      }
    }
    log(`corpo ${m.id}`, msg.testo.slice(0, 3000));
    for (const a of msg.allegati) {
      log(`allegato ${m.id}`, { nome: a.nome, mime: a.mime, dimensione: a.dimensione, leggibile: a.leggibile, motivo: a.motivoIlleggibile, righe: a.righe.length });
      log(`allegato ${m.id} testo`, a.testo.slice(0, 6000));
      // Tutte le righe con la posizione delle celle (x-fine), per ricostruire le colonne della tabella.
      for (let i = 0; i < a.righe.length; i += 50) log(`allegato ${m.id} righe ${i}`, a.righe.slice(i, i + 50).map((r) => r.map((c) => `${Math.round(c.x)}-${Math.round(c.fine)}|${c.testo}`)));
    }
  }
  log("fine", "ok");
}

/**
 * Rielaborazione su richiesta (variabile DIAGNOSI_RIELABORA, es. "1,4"): rimette in coda
 * i messaggi indicati, come il pulsante "Riprova" dell'app. Le correzioni manuali restano;
 * le azioni già applicate o scartate non cambiano (stessa chiave).
 */
export async function rielabora(elenco: string) {
  const ids = elenco.split(",").map((x) => x.trim()).filter((x) => /^\d+$/.test(x));
  if (!ids.length) return;
  const r = await sql`update agente.messaggi set stato = 'in_coda', tentativi = 0, prossimo_tentativo = now(), errore = null
    where id = any(${ids}::bigint[]) and stato in ('fatto','errore') returning id`;
  log("rielaborazione", r.map((x) => String(x.id)));
}

/** Rimette da applicare azioni archiviate per errore (variabile RIPRISTINA_AZIONI = chiavi separate da virgola). */
export async function ripristina(elenco: string) {
  const chiavi = elenco.split(",").map((x) => x.trim()).filter(Boolean);
  if (!chiavi.length) return;
  const r = await sql`update agente.azioni set stato = 'da_applicare', tentativi = 0, errore = null
    where chiave = any(${chiavi}) and stato = 'scartata' and payload is not null returning chiave`;
  log("ripristino", r.map((x) => x.chiave));
}
