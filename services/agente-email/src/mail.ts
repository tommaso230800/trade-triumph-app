// Pagina "Mail" dell'app: per ogni mail di lavoro cosa ha capito il bot
// (mandante, cliente, categoria), a cosa l'ha collegata nel CRM e cosa serve
// ancora da Tommaso. Categoria e stato dell'abbinamento sono separati: una
// conferma riconosciuta è "Conferma d'ordine" e, finché manca l'ordine, anche
// "Da abbinare". Le scelte a mano restano nelle correzioni del messaggio e
// nessuna rielaborazione successiva le annulla.

import type { Ambiente } from "./motore.ts";
import { elaboraSubito } from "./motore.ts";
import { leggiFile, sql } from "./db.ts";
import { leggiMessaggio } from "./analisi/mime.ts";
import { dividiTesto } from "./analisi/testo.ts";
import { eAllegatoDiServizio } from "./analisi/allegati.ts";
import { normRif, type Analisi, type CandidatoOrdine, type Correzioni, type RigaDaAbbinare } from "./analisi/piano.ts";
import type { Messaggio } from "./tipi.ts";
import { config } from "./config.ts";

export class ErroreMail extends Error {
  stato: number;
  constructor(stato: number, m: string) {
    super(m);
    this.stato = stato;
  }
}

export type CategoriaMail = "conferma" | "ordine" | "sollecito" | "documento" | "promemoria" | "altro";
export type StatoMail = "in_elaborazione" | "errore" | "da_abbinare" | "da_verificare" | "collegata" | "simulata" | "nessuna_azione" | "ignorata";
export type CodiceAzione = "riprova" | "abbina_ordine" | "seleziona_cliente" | "seleziona_mandante" | "abbina_prodotti" | "completa_bozza" | "controlla" | "verifica";

export const ETICHETTA_CATEGORIA: Record<CategoriaMail, string> = {
  conferma: "Conferme d'ordine",
  ordine: "Ordini",
  sollecito: "Solleciti",
  documento: "Listini e proposte",
  promemoria: "Promemoria e richieste",
  altro: "Altro",
};

type AnalisiSalvata = Omit<Analisi, "azioni"> & { azioni?: unknown[] };

export type RigaMail = {
  id: string;
  casella: string;
  ricevuta: Date;
  mittente: string | null;
  oggetto: string | null;
  stato: string;
  categoria: string | null;
  errore: string | null;
  analisi: AnalisiSalvata | null;
  correzioni: Correzioni | null;
  contenuto: boolean;
  lotto: string | null;
};

export type RigaAzione = {
  chiave: string;
  messaggio_id: string;
  tipo: string;
  titolo: string;
  dove: string | null;
  stato: string;
  da_verificare: string | null;
  correggibile: string[];
  candidati: CandidatoOrdine[] | null;
  abbinare: RigaDaAbbinare[] | null;
  risultato: Record<string, unknown> | null;
  allegato_sha: string | null;
  visto_at: Date | null;
  errore: string | null;
  azienda_id: string | null;
  cliente_id: string | null;
  crm_tipo: string | null;
  doc_tipo: string | null;
  ordine_codice: string | null;
  sc_tipo: string | null;
  sc_frase: string | null;
  sc_dal: string | null;
  sc_al: string | null;
};

export type Collegamento = { tipo: "ordine" | "bozza" | "promemoria" | "documento" | "canvass"; id: string; etichetta: string; link: string; nota?: string };
export type Nomi = { aziende: Map<string, string>; clienti: Map<string, string> };

export type MailRiepilogo = {
  id: string;
  casella: string;
  ricevuta: string;
  mittente: string | null;
  inoltrata_da: string | null;
  oggetto: string;
  mandante: { id: string; nome: string } | null;
  cliente: { id: string; nome: string } | null;
  categoria: CategoriaMail;
  categorie: CategoriaMail[];
  stato: StatoMail;
  azione: { codice: CodiceAzione; etichetta: string; motivo: string | null; link?: string } | null;
  dubbi: string[];
  collegamenti: Collegamento[];
  allegati: number;
  prova: boolean;
};

const ARCHIVIO = /^(conferma-archivio|illeggibile|conferma-da-abbinare|conferma-ambigua):/;
const LINK_CONFERMA = /^(conferma|conferma-manuale|ordine-da-conferma):/;
const ORDINE_CATEGORIE: CategoriaMail[] = ["conferma", "ordine", "sollecito", "documento", "promemoria", "altro"];
const dataIt = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

function categoriaAzione(a: RigaAzione): CategoriaMail | null {
  if (a.chiave.startsWith("ordine-da-conferma:") || a.tipo === "conferma") return "conferma";
  if (a.tipo === "documento" && a.doc_tipo === "conferma_ordine") return "conferma";
  if (a.tipo === "ordine" || a.tipo === "bozza_ordine") return "ordine";
  if (a.tipo === "sollecito" || a.crm_tipo === "sollecito") return "sollecito";
  if (a.tipo === "documento" || a.tipo === "canvass" || a.tipo === "proposta") return "documento";
  if (a.tipo === "promemoria" || a.tipo === "attivita") return "promemoria";
  return null;
}

/** Riepilogo di una mail: funzione pura (testata), usata per elenco, contatori e dettaglio. */
export function riepilogo(m: RigaMail, tutte: RigaAzione[], nomi: Nomi): MailRiepilogo {
  const azioni = tutte.filter((a) => a.stato !== "scartata");
  const an = m.analisi;
  const cor = m.correzioni ?? {};
  const nomeAz = (id: string | null | undefined) => (id ? (nomi.aziende.get(id) ?? null) : null);
  const nomeCl = (id: string | null | undefined) => (id ? (nomi.clienti.get(id) ?? null) : null);

  // Mandante e cliente: correzione a mano, poi il riconoscimento, poi l'ordine collegato.
  const linkApplicato = azioni.find((a) => LINK_CONFERMA.test(a.chiave) && a.stato === "applicata");
  const mandanteId = (typeof cor.mandante_id === "string" ? cor.mandante_id : null) ?? an?.mandante?.id ?? linkApplicato?.azienda_id ?? azioni.find((a) => a.azienda_id)?.azienda_id ?? null;
  const clienteId = (typeof cor.cliente_id === "string" ? cor.cliente_id : null) ?? an?.grossista?.id ?? linkApplicato?.cliente_id ?? azioni.find((a) => a.cliente_id)?.cliente_id ?? null;
  const mandante = mandanteId ? { id: mandanteId, nome: nomeAz(mandanteId) ?? (an?.mandante?.id === mandanteId ? an.mandante.nome : "Mandante") } : null;
  const cliente = clienteId ? { id: clienteId, nome: nomeCl(clienteId) ?? (an?.grossista?.id === clienteId ? an.grossista.nome : "Cliente") } : null;

  // Categorie (una mail può averne più d'una: conferma + promemoria).
  const set = new Set<CategoriaMail>();
  for (const a of azioni) {
    const c = categoriaAzione(a);
    if (c) set.add(c);
  }
  if (!set.size) {
    const tipi = (an?.documenti ?? []).map((d) => d.tipo);
    if (tipi.some((t) => t === "conferma" || t === "proforma")) set.add("conferma");
    else if (tipi.includes("ordine")) set.add("ordine");
    else set.add("altro");
  }
  const categorie = ORDINE_CATEGORIE.filter((c) => set.has(c));

  // Stato dell'abbinamento.
  const collegataSha = (sha: string | null) => azioni.some((l) => LINK_CONFERMA.test(l.chiave) && ["applicata", "da_applicare", "simulata"].includes(l.stato) && (!sha || !l.allegato_sha || l.allegato_sha === sha));
  // Da abbinare finché non c'è un collegamento vivo per lo stesso PDF (anche se un tempo c'era).
  const archivi = azioni.filter((a) => ARCHIVIO.test(a.chiave) && !collegataSha(a.allegato_sha) && (a.da_verificare || (a.risultato && "abbinata_con" in a.risultato)));
  const errore = m.stato === "errore" || azioni.some((a) => a.stato === "errore");
  const inElab = ["in_coda", "in_lavoro"].includes(m.stato);
  // Bozza (o PDF "per la bozza") nata da una lettura precedente: superata se è stata chiusa o
  // sostituita, o se ora lo stesso PDF è collegato a un ordine. Non si propone più di completarla.
  const bozzaSuperata = (a: RigaAzione) => {
    const r = a.risultato ?? {};
    if (a.tipo === "bozza_ordine" && (r.bozza_sostituita_da || r.bozza_chiusa === "chiusa")) return true;
    return (a.tipo === "bozza_ordine" || a.chiave.startsWith("conferma-bozza:")) && collegataSha(a.allegato_sha);
  };
  const pendenti = azioni.filter((a) => !ARCHIVIO.test(a.chiave) && !a.visto_at && a.da_verificare && ["in_coda", "applicata", "simulata", "da_applicare"].includes(a.stato) && !bozzaSuperata(a));
  const conflitto = an?.conflittoCliente && cor.cliente_id === undefined ? an.conflittoCliente : null;
  const manca = (categorie.includes("conferma") || categorie.includes("ordine")) && !archivi.length
    ? !mandante ? "mandante" : !cliente ? "cliente" : null
    : null;

  let stato: StatoMail;
  if (cor.ignorata && !inElab) stato = "ignorata";
  else if (inElab && !azioni.length) stato = "in_elaborazione";
  else if (errore) stato = "errore";
  else if (archivi.length) stato = "da_abbinare";
  else if (pendenti.length || conflitto || manca) stato = "da_verificare";
  else if (azioni.some((a) => a.stato === "applicata")) stato = "collegata";
  else if (azioni.some((a) => a.stato === "simulata")) stato = "simulata";
  else stato = "nessuna_azione";

  // Azione richiesta: un pulsante preciso.
  let azione: MailRiepilogo["azione"] = null;
  if (stato === "ignorata") {
    azione = null;
  } else if (stato === "errore") {
    azione = { codice: "riprova", etichetta: "Riprova", motivo: m.errore ?? azioni.find((a) => a.errore)?.errore ?? "Elaborazione non riuscita" };
  } else if (stato === "da_abbinare") {
    azione = { codice: "abbina_ordine", etichetta: "Abbina a un ordine", motivo: archivi[0].da_verificare ?? "Abbinamento tolto: scegli l'ordine giusto o lascia da abbinare" };
  } else if (conflitto) {
    azione = { codice: "seleziona_cliente", etichetta: "Scegli il cliente", motivo: `Il testo indica ${conflitto.testo.nome}, il documento ${conflitto.documento.nome}` };
  } else if (pendenti.length) {
    const p = pendenti[0];
    const motivo = p.da_verificare;
    const r = p.risultato ?? {};
    if (p.abbinare?.length) azione = { codice: "abbina_prodotti", etichetta: `Abbina ${p.abbinare.length} prodott${p.abbinare.length === 1 ? "o" : "i"}`, motivo };
    else if (/mandante/i.test(motivo ?? "") && !mandante) azione = { codice: "seleziona_mandante", etichetta: "Seleziona mandante", motivo };
    else if (/(cliente|grossista)/i.test(motivo ?? "") && !cliente) azione = { codice: "seleziona_cliente", etichetta: "Seleziona cliente", motivo };
    else if (p.tipo === "bozza_ordine" && typeof r.bozza_id === "string") azione = { codice: "completa_bozza", etichetta: "Completa bozza", motivo, link: `/ordini?bozza=${r.bozza_id}` };
    else if (LINK_CONFERMA.test(p.chiave)) azione = { codice: "controlla", etichetta: "Controlla differenze", motivo };
    else azione = { codice: "verifica", etichetta: "Verifica", motivo };
  } else if (manca === "mandante") {
    azione = { codice: "seleziona_mandante", etichetta: "Seleziona mandante", motivo: "Mandante non riconosciuta" };
  } else if (manca === "cliente") {
    azione = { codice: "seleziona_cliente", etichetta: "Seleziona cliente", motivo: "Cliente non riconosciuto" };
  }

  // Collegamenti ai record del CRM.
  const collegamenti: Collegamento[] = [];
  const aggiungi = (c: Collegamento) => {
    if (!collegamenti.some((x) => x.tipo === c.tipo && x.id === c.id)) collegamenti.push(c);
  };
  for (const a of azioni.filter((x) => x.stato === "applicata")) {
    const r = a.risultato ?? {};
    const s = (k: string) => (typeof r[k] === "string" ? (r[k] as string) : null);
    if (s("ordine_id")) aggiungi({ tipo: "ordine", id: s("ordine_id")!, etichetta: `Ordine ${s("codice") ?? a.ordine_codice ?? ""}`.trim(), link: `/ordini?ordine=${s("ordine_id")}` });
    if (s("bozza_id") && !s("bozza_chiusa") && !bozzaSuperata(a)) aggiungi({ tipo: "bozza", id: s("bozza_id")!, etichetta: "Bozza d'ordine", link: `/ordini?bozza=${s("bozza_id")}` });
    if (s("promemoria_id")) {
      const settimana = a.sc_tipo === "settimana" && a.sc_dal && a.sc_al;
      aggiungi({
        tipo: "promemoria",
        id: s("promemoria_id")!,
        etichetta: a.tipo === "attivita" ? "Attività in agenda" : "Promemoria in agenda",
        link: `/promemoria?id=${s("promemoria_id")}`,
        nota: settimana ? `Data indicativa${a.sc_frase ? ` («${a.sc_frase.slice(0, 60)}»)` : ""}: settimana dal ${dataIt(a.sc_dal!)} al ${dataIt(a.sc_al!)}. Scegli il giorno nel promemoria.` : undefined,
      });
    }
    if (s("documento_id")) {
      // Conferma archiviata e poi abbinata: il PDF ora sta sull'ordine collegato.
      const superata = ARCHIVIO.test(a.chiave) && ("abbinata_con" in r || collegataSha(a.allegato_sha));
      const ordineLink = superata ? (azioni.find((l) => LINK_CONFERMA.test(l.chiave) && l.stato === "applicata" && typeof l.risultato?.ordine_id === "string")?.risultato?.ordine_id as string | undefined) : undefined;
      const sullOrdine = s("ordine_id") ?? ordineLink ?? null;
      aggiungi({ tipo: "documento", id: s("documento_id")!, etichetta: sullOrdine ? "PDF sull'ordine" : a.doc_tipo === "conferma_ordine" ? `Conferma archiviata${a.azienda_id && nomi.aziende.get(a.azienda_id) ? ` in ${nomi.aziende.get(a.azienda_id)}` : ""} · Conferme d'ordine` : "Documento archiviato", link: sullOrdine ? `/ordini?ordine=${sullOrdine}` : a.azienda_id ? `/aziende/${a.azienda_id}` : a.cliente_id ? `/clienti/${a.cliente_id}` : "/aziende" });
    }
    if (s("canvass_id")) aggiungi({ tipo: "canvass", id: s("canvass_id")!, etichetta: "Canvass (non attivo)", link: "/canvass" });
  }

  const dubbi = [...new Set([
    ...(an?.dubbi ?? []),
    ...(stato === "simulata" ? ["Modalità prova: niente è stato scritto nel CRM."] : []),
    ...pendenti.map((p) => p.da_verificare!).filter((d) => d !== azione?.motivo),
    ...(an?.documenti ?? []).filter((d) => !d.leggibile).map((d) => `${d.nome}: ${d.nota ?? "non leggibile"}`),
  ])].slice(0, 8);

  return {
    id: m.id,
    casella: m.casella,
    ricevuta: m.ricevuta.toISOString(),
    mittente: an?.mittenteEffettivo ?? an?.mittente ?? m.mittente,
    inoltrata_da: an?.inoltratoDa ?? null,
    oggetto: m.oggetto || "(senza oggetto)",
    mandante,
    cliente,
    categoria: categorie[0],
    categorie,
    stato,
    azione,
    dubbi,
    collegamenti,
    allegati: (an?.documenti ?? []).length,
    prova: !!m.lotto,
  };
}

// ── Lettura dal database ─────────────────────────────────────────────────────

const SELECT_AZIONI = sql`
  a.chiave, a.messaggio_id::text, a.tipo, a.titolo, a.dove, a.stato, a.da_verificare, a.correggibile, a.candidati, a.abbinare,
  a.risultato, a.allegato_sha, a.visto_at, a.errore,
  a.payload->>'azienda_id' as azienda_id, a.payload->>'cliente_id' as cliente_id, a.payload->>'tipo' as crm_tipo,
  a.payload->'documento'->>'tipo' as doc_tipo, a.payload->'motivo'->'ordine'->>'codice' as ordine_codice,
  a.payload->'motivo'->'scadenza'->>'tipo' as sc_tipo, a.payload->'motivo'->'scadenza'->>'frase' as sc_frase,
  a.payload->'promemoria'->>'scadenza_dal' as sc_dal, a.payload->'promemoria'->>'scadenza_al' as sc_al`;

export function nomiDa(amb: Ambiente | null): Nomi {
  return {
    aziende: new Map((amb?.ctx.aziende ?? []).map((a) => [a.id, a.nome])),
    clienti: new Map((amb?.ctx.clienti ?? []).map((c) => [c.id, c.nome])),
  };
}

export async function carica(filtro: { id?: bigint; rif?: string } = {}): Promise<{ righe: RigaMail[]; azioni: RigaAzione[] }> {
  const righe = await sql<RigaMail[]>`
    select m.id::text, m.casella, m.ricevuta, m.mittente, m.oggetto, m.stato, m.categoria, m.errore, m.analisi, m.correzioni,
      (m.raw_sha is not null) as contenuto, m.lotto
    from agente.messaggi m
    where m.stato <> 'duplicato'
      and coalesce(m.categoria, 'lavoro') not in ('personale', 'pubblicita')
      ${config.demo ? sql`` : sql`and m.lotto is null`}
      ${filtro.id != null ? sql`and m.id = ${filtro.id}` : sql`and m.ricevuta > now() - interval '365 days'`}
      ${filtro.rif ? sql`and m.message_id = ${filtro.rif}` : sql``}
    order by m.ricevuta desc, m.id desc
    limit 1000`;
  if (!righe.length) return { righe, azioni: [] };
  const ids = righe.map((r) => r.id);
  const azioni = await sql<RigaAzione[]>`select ${SELECT_AZIONI} from agente.azioni a where a.messaggio_id = any(${ids}::bigint[]) order by a.creato_at, a.chiave`;
  return { righe, azioni };
}

export type Filtri = { vista?: string; q?: string; mandante?: string; cliente?: string; categoria?: string; dal?: string; al?: string };

export async function elencoMail(f: Filtri, amb: Ambiente | null) {
  const { righe, azioni } = await carica();
  const perMsg = new Map<string, RigaAzione[]>();
  for (const a of azioni) (perMsg.get(a.messaggio_id) ?? perMsg.set(a.messaggio_id, []).get(a.messaggio_id)!).push(a);
  const nomi = nomiDa(amb);
  const tutteConIgnorate = righe.map((m) => riepilogo(m, perMsg.get(m.id) ?? [], nomi));
  // Le mail ignorate escono da ogni vista e contatore, tranne la vista "Ignorate".
  const ignorate = tutteConIgnorate.filter((x) => x.stato === "ignorata");
  const tutte = tutteConIgnorate.filter((x) => x.stato !== "ignorata");
  const intervento = tutte.filter((x) => ["errore", "da_abbinare", "da_verificare"].includes(x.stato));
  const motivi = new Map<string, { codice: string; etichetta: string; n: number }>();
  for (const x of intervento) {
    if (!x.azione) continue;
    const k = x.azione.codice;
    const v = motivi.get(k) ?? { codice: k, etichetta: x.azione.etichetta.replace(/^Abbina \d+ prodott[oi]$/, "Abbina prodotti"), n: 0 };
    v.n++;
    motivi.set(k, v);
  }
  const conteggi = {
    tutte: tutte.length,
    intervento: intervento.length,
    da_verificare: tutte.filter((x) => x.stato === "da_verificare" || x.stato === "errore").length,
    da_abbinare: tutte.filter((x) => x.stato === "da_abbinare").length,
    collegate: tutte.filter((x) => x.stato === "collegata").length,
    ignorate: ignorate.length,
    motivi: [...motivi.values()].sort((a, b) => b.n - a.n),
  };
  const q = (f.q ?? "").trim().toLowerCase();
  const filtrate = (f.vista === "ignorate" ? ignorate : tutte).filter((x) => {
    if (f.vista === "da_verificare" && !(x.stato === "da_verificare" || x.stato === "errore")) return false;
    if (f.vista === "da_abbinare" && x.stato !== "da_abbinare") return false;
    if (f.vista === "collegate" && x.stato !== "collegata") return false;
    if (f.mandante && x.mandante?.id !== f.mandante) return false;
    if (f.cliente && x.cliente?.id !== f.cliente) return false;
    if (f.categoria && !x.categorie.includes(f.categoria as CategoriaMail)) return false;
    if (f.dal && x.ricevuta.slice(0, 10) < f.dal) return false;
    if (f.al && x.ricevuta.slice(0, 10) > f.al) return false;
    if (q && ![x.oggetto, x.mittente, x.inoltrata_da, x.mandante?.nome, x.cliente?.nome].some((v) => (v ?? "").toLowerCase().includes(q))) return false;
    return true;
  });
  return { conteggi, mail: filtrate.slice(0, 300) };
}

// Messaggi letti di recente: il dettaglio e gli allegati non rileggono ogni volta il PDF.
const cacheMsg = new Map<string, Promise<Messaggio>>();
export async function messaggio(sha: string, ricevuta: Date): Promise<Messaggio | null> {
  let p = cacheMsg.get(sha);
  if (!p) {
    p = (async () => {
      const f = await leggiFile(sha);
      if (!f) throw new ErroreMail(410, "Contenuto della mail non più disponibile");
      return leggiMessaggio(f.contenuto, ricevuta);
    })();
    cacheMsg.set(sha, p);
    if (cacheMsg.size > 20) cacheMsg.delete(cacheMsg.keys().next().value!);
    p.catch(() => cacheMsg.delete(sha));
  }
  return p.catch(() => null);
}

export async function idDaRif(rif: string): Promise<string | null> {
  const [r] = await sql<{ id: string }[]>`select id::text from agente.messaggi where message_id = ${rif} and stato <> 'duplicato' order by id limit 1`;
  return r?.id ?? null;
}

export async function dettaglioMail(id: bigint, amb: Ambiente | null) {
  const { righe, azioni } = await carica({ id });
  const m = righe[0];
  if (!m) throw new ErroreMail(404, "Mail non trovata");
  const [{ raw_sha }] = await sql<{ raw_sha: string | null }[]>`select raw_sha from agente.messaggi where id = ${id}`;
  const msg = raw_sha ? await messaggio(raw_sha, m.ricevuta) : null;
  const diviso = msg ? dividiTesto(msg.testo, msg.oggetto) : null;
  const an = m.analisi;
  const docInfo = new Map((an?.documenti ?? []).map((d) => [d.indice, d]));
  return {
    ...riepilogo(m, azioni, nomiDa(amb)),
    destinatari: msg ? { a: msg.a, cc: msg.cc } : null,
    testo: diviso
      ? {
          nuovo: diviso.nuovo.slice(0, 20_000),
          inoltro: diviso.inoltro ? { mittente: [diviso.inoltro.mittente, diviso.inoltro.email ? `<${diviso.inoltro.email}>` : null].filter(Boolean).join(" ") || null, data: diviso.inoltro.data, oggetto: diviso.inoltro.oggetto, testo: diviso.inoltro.testo.slice(0, 20_000) } : null,
          citato: diviso.citato.slice(0, 10_000),
        }
      : null,
    allegati: msg
      ? msg.allegati
          .map((a, indice) => ({ a, indice }))
          .filter(({ a }) => !eAllegatoDiServizio(a.nome, a.mime, a.dimensione))
          .map(({ a, indice }) => {
            const d = docInfo.get(indice);
            return { indice, nome: a.nome, mime: a.mime, dimensione: a.dimensione, leggibile: a.leggibile, motivo: a.motivoIlleggibile, tipo: d?.tipo ?? null, numero: d?.numero ?? null, data: d?.data ?? null, righe: d?.righe ?? 0, riferimentoAmg: d?.riferimentoAmg ?? null, riferimentoOrdine: d?.riferimentoOrdine ?? null, destinazione: d?.destinazione ?? null, imponibile: d?.imponibile ?? null };
          })
      : [],
    analisi: an
      ? { motivi: an.motivi, segnali: an.segnali, mandante: an.mandante, grossista: an.grossista, ruoli: an.ruoli ?? null, scadenza: an.scadenza, conflitto: an.conflittoCliente ?? null, ai: an.ai ? { mandante: an.ai.mandante ?? null, cliente: an.ai.cliente ?? null, scadenza: an.ai.scadenza ?? null } : null }
      : null,
    correzioni: m.correzioni ?? {},
    contenuto: m.contenuto,
    azioni: azioni
      .filter((a) => a.stato !== "scartata")
      .map((a) => ({ chiave: a.chiave, tipo: a.tipo, titolo: a.titolo, dove: a.dove, stato: a.stato, da_verificare: a.da_verificare, visto: !!a.visto_at, candidati: a.candidati ?? [], abbinare: a.abbinare ?? [], risultato: a.risultato, errore: a.errore, correggibile: a.correggibile })),
  };
}

export async function allegatoMail(id: bigint, indice: number): Promise<{ nome: string; mime: string; contenuto: Buffer }> {
  const [m] = await sql<{ raw_sha: string | null; ricevuta: Date }[]>`select raw_sha, ricevuta from agente.messaggi where id = ${id}`;
  if (!m?.raw_sha) throw new ErroreMail(404, "Contenuto della mail non disponibile");
  const msg = await messaggio(m.raw_sha, m.ricevuta);
  const a = msg?.allegati[indice];
  if (!a) throw new ErroreMail(404, "Allegato non trovato");
  return { nome: a.nome, mime: a.mime, contenuto: a.contenuto };
}

/**
 * "Conferma abbinamento" dalla pagina Mail. Con un ordine: la conferma si collega a QUELL'ordine
 * (anche se il bot l'aveva collegata a un altro: il vecchio collegamento si toglie). Senza ordine
 * ("Lascia da abbinare"): nessun abbinamento automatico finché non scegli tu.
 */
export async function abbinaMail(id: bigint, b: { ordine_id?: unknown; mandante_id?: unknown; cliente_id?: unknown }, amb: Ambiente) {
  const uuid = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v) ? v : null);
  const ordineId = uuid(b.ordine_id);
  if (b.ordine_id != null && !ordineId) throw new ErroreMail(400, "Ordine non valido");
  const [m] = await sql<{ id: bigint; analisi: AnalisiSalvata | null; lotto: string | null; stato: string }[]>`select id, analisi, lotto, stato from agente.messaggi where id = ${id}`;
  if (!m || m.stato === "duplicato") throw new ErroreMail(404, "Mail non trovata");
  const ordine = ordineId ? (await amb.crm.ordini({ azienda: null, cliente: null, dal: null, al: null, codice: null, id: ordineId })).find((o) => o.id === ordineId) : null;
  if (ordineId && !ordine) throw new ErroreMail(404, "Ordine non trovato o non accessibile");

  // Collegamenti già fatti a un altro ordine: si tolgono (la conferma esce dal vecchio ordine).
  const fatti = await sql<{ chiave: string; ordine: string | null }[]>`
    select chiave, coalesce(risultato->>'ordine_id', payload->'conferma'->>'ordine_id') as ordine from agente.azioni
    where messaggio_id = ${id} and stato = 'applicata' and (chiave like 'conferma:%' or chiave like 'conferma-manuale:%' or chiave like 'ordine-da-conferma:%')`;
  for (const f of fatti) {
    if (f.ordine === ordineId) continue;
    if (f.chiave.startsWith("ordine-da-conferma:")) throw new ErroreMail(409, "Da questa conferma è nato un ordine: correggilo o annullalo da Ordini");
    const esito = await amb.crm.scollegaConferma(f.chiave);
    if (esito === "non_disponibile") throw new ErroreMail(409, "Per spostare una conferma già collegata serve la migrazione 0049: falla applicare da Lovable, poi riprova");
    await sql`update agente.azioni set stato = 'scartata', risultato = coalesce(risultato, '{}'::jsonb) || ${sql.json({ scollegata_at: new Date().toISOString(), esito_scollega: esito } as never)} where chiave = ${f.chiave}`;
  }
  // Collegamenti tolti: la loro chiave si libera (come la fonte nel CRM), così se Tommaso torna
  // allo stesso ordine la conferma si ricollega davvero invece di restare scartata.
  await sql`update agente.azioni set chiave = chiave || ':scollegata:' || extract(epoch from now())::bigint
    where messaggio_id = ${id} and stato = 'scartata' and risultato ? 'scollegata_at' and chiave not like '%:scollegata:%'`;
  if (fatti.some((f) => f.ordine !== ordineId)) {
    // L'archivio torna "da abbinare" (e quindi riproponibile) finché non si collega il nuovo ordine.
    await sql`update agente.azioni set risultato = risultato - 'abbinata_con',
        da_verificare = coalesce(da_verificare, 'Abbinamento tolto: scegli l''ordine giusto o lascia da abbinare')
      where messaggio_id = ${id} and (chiave like 'conferma-archivio:%' or chiave like 'illeggibile:%' or chiave like 'conferma-da-abbinare:%' or chiave like 'conferma-ambigua:%')`;
  }

  const cor: Record<string, unknown> = ordine
    ? { ordine_id: ordine.id, mandante_id: ordine.azienda_id, cliente_id: ordine.cliente_id }
    : { sospesa: true, ...(uuid(b.mandante_id) ? { mandante_id: uuid(b.mandante_id) } : {}), ...(uuid(b.cliente_id) ? { cliente_id: uuid(b.cliente_id) } : {}) };
  await sql`update agente.messaggi set correzioni = (correzioni - 'ordine_id' - 'sospesa') || ${sql.json(cor as never)},
    stato = 'in_coda', tentativi = 0, prossimo_tentativo = now(), errore = null where id = ${id}`;

  // Riferimenti esterni scelti a mano: valgono per le comunicazioni successive.
  if (ordine?.azienda_id && !m.lotto) {
    for (const d of (m.analisi?.documenti ?? []).filter((x) => ["conferma", "proforma"].includes(x.tipo ?? ""))) {
      for (const [tipo, v] of [["conferma_mandante", normRif(d.numero)], ["rif_cliente", normRif(d.riferimentoOrdine)]] as const) {
        if (!v) continue;
        await sql`insert into agente.riferimenti (azienda_id, tipo, valore, ordine_id, messaggio_id, manuale) values (${ordine.azienda_id}, ${tipo}, ${v}, ${ordine.id}, ${id}, true)
          on conflict (azienda_id, tipo, valore) do update set ordine_id = excluded.ordine_id, messaggio_id = excluded.messaggio_id, manuale = true, creato_at = now()`;
      }
    }
  }
  await elaboraSubito(id, amb);
  return dettaglioMail(id, amb);
}

/** "Ignora" (o "Ripristina"): la mail esce dalle code senza abbinarla a niente. Nulla si cancella. */
export async function ignoraMail(id: bigint, ignora: boolean) {
  const r = ignora
    ? await sql`update agente.messaggi set correzioni = coalesce(correzioni, '{}'::jsonb) || '{"ignorata": true}'::jsonb where id = ${id} and stato <> 'duplicato'`
    : await sql`update agente.messaggi set correzioni = coalesce(correzioni, '{}'::jsonb) - 'ignorata' where id = ${id}`;
  if (!r.count) throw new ErroreMail(404, "Mail non trovata");
}

/** Differenze o avvisi visti: la mail esce da "Da verificare" (l'archivio da abbinare no). */
export async function vistoMail(id: bigint) {
  await sql`update agente.azioni set visto_at = now() where messaggio_id = ${id} and da_verificare is not null and visto_at is null
    and not (chiave like 'conferma-archivio:%' or chiave like 'illeggibile:%' or chiave like 'conferma-da-abbinare:%' or chiave like 'conferma-ambigua:%')`;
}
