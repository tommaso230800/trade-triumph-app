// Diagnosi in sola lettura, attiva solo se è impostata la variabile
// DIAGNOSI_CERCA (espressione, es. "polara|mastri"): all'avvio scrive nel log
// cosa il bot ha ricavato dalle mail degli ultimi giorni che corrispondono
// (analisi, azioni, testo letto dagli allegati) e cosa trova nel CRM.
// Non scrive nulla né nel database dell'agente né nel CRM.

import { sql, leggiFile } from "./db.ts";
import { leggiMessaggio } from "./analisi/mime.ts";
import { ambiente } from "./motore.ts";

function log(titolo: string, dato: unknown) {
  console.log(`[diagnosi] ${titolo}: ${typeof dato === "string" ? dato : JSON.stringify(dato)}`);
}

export async function diagnosi(cerca: string, giorni = 3) {
  const re = new RegExp(cerca, "i");
  const messaggi = await sql<{ id: bigint; ricevuta: Date; mittente: string | null; oggetto: string | null; stato: string; categoria: string | null; errore: string | null; analisi: unknown; raw_sha: string | null }[]>`
    select id, ricevuta, mittente, oggetto, stato, categoria, errore, analisi, raw_sha from agente.messaggi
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
    log(`corpo ${m.id}`, msg.testo.slice(0, 3000));
    for (const a of msg.allegati) {
      log(`allegato ${m.id}`, { nome: a.nome, mime: a.mime, dimensione: a.dimensione, leggibile: a.leggibile, motivo: a.motivoIlleggibile, righe: a.righe.length });
      log(`allegato ${m.id} testo`, a.testo.slice(0, 6000));
      log(`allegato ${m.id} righe`, a.righe.slice(0, 60).map((r) => r.map((c) => c.testo)));
    }
  }
  log("fine", "ok");
}
