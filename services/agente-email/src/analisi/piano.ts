// Dal contenuto di una mail alle azioni nel CRM. Funzione pura rispetto al
// CRM: legge le anagrafiche (contesto) e gli ordini esistenti tramite
// l'interfaccia `CrmLettura`, non scrive nulla. La stessa funzione serve
// all'anteprima senza salvare e all'elaborazione vera.

import { createHash } from "node:crypto";
import type { Allegato, Contesto, Messaggio, OrdineCrm, Prodotto } from "../tipi.ts";
import { confrontaOrdine, type CRMRiga, type PDFRiga, type ConfrontoEsito } from "../vendor/orderMatchEngine.ts";
import { clientiPlausibili, mandantiElenco, type EsitoAi, type RichiestaAi } from "./ai.ts";
import { eAllegatoDiServizio } from "./allegati.ts";
import { improntaRighe, NON_PRODOTTO, rigaAmg, sembraNonProdotto, testoRiga, totaleRighe, type EsitoRiga, type RigaAmg } from "./catalogo.ts";
import { classifica, type Categoria, type Segnale } from "./classifica.ts";
import { aggiungiGiorni, etichettaScadenza, leggiData, leggiScadenza, momentoRichiamo, senzaAccenti, ymdRoma, type PreferenzeRichiamo, type Scadenza } from "./date.ts";
import { leggiDocumento, leggiRighe, numero, righeDaElenco, treSconti, type DocCommerciale, type RigaDoc } from "./documento.ts";
import { eCollega, trovaGrossisti, trovaMandanti, unico, type Candidato } from "./ruoli.ts";
import { dividiTesto, normalizza, stessoFilo } from "./testo.ts";
import type { Azienda, Cliente } from "../tipi.ts";

export type TipoAzione = "ordine" | "bozza_ordine" | "conferma" | "promemoria" | "attivita" | "documento" | "canvass" | "proposta" | "sollecito";

export type Azione = {
  chiave: string;
  tipo: TipoAzione;
  /** Cosa farebbe/ha fatto, in una riga. */
  titolo: string;
  /** Dove lo trovi nell'app. */
  dove: string;
  daVerificare: string | null;
  /** Correzioni possibili dalla coda "Da verificare". */
  correggibile: ("mandante" | "cliente" | "ordine" | "categoria")[];
  /** Ordini candidati (conferme da abbinare), con i motivi concreti del suggerimento. */
  candidati?: CandidatoOrdine[];
  /** Righe del documento senza prodotto: le abbina Tommaso dalla coda (la scelta resta per le mail successive). */
  abbinare?: RigaDaAbbinare[];
  /** Se true l'azione resta solo nella coda: nessuna scrittura nel CRM finché non la correggi. */
  soloCoda: boolean;
  allegato: number | null;
  /** Corpo per agente_email_applica (senza chiave del worker). */
  crm: Record<string, unknown> | null;
};

export type CandidatoOrdine = {
  id: string;
  codice: string | null;
  data: string;
  totale: number;
  punteggio: number;
  azienda_id?: string | null;
  cliente_id?: string | null;
  /** "stesso cliente e 3 prodotti coincidenti", "riferimento n. 4512"… */
  motivi?: string[];
  /** "quantità diversa: Tonica 10 ct ordinati, 8 confermati"… */
  differenze?: string[];
  /** Riepilogo prodotti dell'ordine: "5 ct Aranciata, 3 ct Chinotto". */
  prodotti?: string;
};

export type RigaDaAbbinare = { testo: string; originale: string; quantita: string; motivo: string; candidati: { id: string; nome: string }[]; importo?: string; non_prodotto_suggerito?: boolean };

export type Correzioni = {
  categoria?: Categoria; mandante_id?: string | null; cliente_id?: string | null; ordine_id?: string | null;
  /** Prodotti scelti a mano per questa mail: testo riga → prodotto_id. */
  prodotti?: Record<string, string>;
  /** "Lascia da abbinare": nessun abbinamento automatico per questa mail (scelta di Tommaso). */
  sospesa?: boolean;
  /** "Ignora": la mail non riguarda il lavoro o non va abbinata a niente. Esce dalle code, reversibile. */
  ignorata?: boolean;
};

export type Analisi = {
  categoria: Categoria;
  motivi: string[];
  segnali: Segnale[];
  mittente: string;
  mittenteEffettivo: string | null;
  inoltratoDa: string | null;
  mandante: { id: string; nome: string; motivi: string[] } | null;
  grossista: { id: string; nome: string; motivi: string[] } | null;
  documenti: {
    indice: number; nome: string; tipo: string | null; numero: string | null; data: string | null; righe: number; leggibile: boolean; nota: string | null;
    /** Tre numeri diversi: ordine CRM (ORD-…), riferimento del cliente, numero della mandante (numero). */
    riferimentoAmg?: string | null; riferimentoOrdine?: string | null; destinazione?: string | null; imponibile?: number | null;
  }[];
  scadenza: { etichetta: string; dal: string | null; al: string | null; tipo?: string; frase?: string | null } | null;
  /** Dubbi da mostrare (conflitti fra testo e allegato, dati mancanti). */
  dubbi?: string[];
  /** Chi scrive, chi inoltra, chi vende, chi acquista, dove va la merce. */
  ruoli?: { scrive: string; inoltra: string | null; vende: string | null; acquista: string | null; consegna: string | null };
  conflittoCliente?: { testo: { id: string; nome: string }; documento: { id: string; nome: string } } | null;
  /** Proposte dell'AI (facoltativa) sui punti che le regole non hanno deciso, con la citazione. */
  ai?: EsitoAi | null;
  azioni: Azione[];
};

/** Riferimento esterno confrontabile: maiuscolo, solo lettere e cifre. */
export const normRif = (v: string | null | undefined) => (v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "") || null;

/** Un ordine o una bozza che il bot ha già creato da una mail (memoria locale del worker). */
export type Filo = {
  chiave: string;
  tipo: "ordine" | "bozza_ordine";
  oggetto: string;
  ordine_id: string | null;
  bozza_id: string | null;
  azienda_id: string | null;
  cliente_id: string | null;
  /** Data dell'ordine o della bozza (YYYY-MM-DD). */
  data: string;
};

export interface CrmLettura {
  ordini(f: { azienda: string | null; cliente: string | null; dal: string | null; al: string | null; codice: string | null; id?: string | null }): Promise<OrdineCrm[]>;
  scadenze(numero: string): Promise<{ id: string; numero_fattura: string; cliente_id: string | null; importo: number; data_scadenza: string; stato: string }[]>;
  /** Ordini e bozze creati dal bot da mail della stessa conversazione (stesso oggetto). */
  fili?(oggetto: string): Promise<Filo[]>;
}

export type Opzioni = {
  caselle: string[]; preferenze: PreferenzeRichiamo; lotto: string | null; correzioni?: Correzioni;
  /** AI facoltativa: chiamata solo per i punti che le regole lasciano aperti. */
  ai?: ((r: RichiestaAi) => Promise<EsitoAi | null>) | null;
};

export function idDa(chiave: string): string {
  const h = createHash("sha256").update(chiave).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const breve = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);
const euro = (n: number) => n.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const dec = (n: number) => String(Number(n.toFixed(4))).replace(".", ",");

function frasiRichiesta(testo: string): string[] {
  return testo
    .split(/(?<=[.!?])\s+|\n+/)
    .map((f) => f.trim())
    .filter((f) => f.length > 8 && /\b(fammi|fatemi|sapere|riscontro|risposta|senti|chiama|contatta|rispond|manda|invia|conferm|aggiorn|ricorda|entro|organizz|campion|ritir|prezzo|disponibil|quotazion|preventiv|puoi|potresti|potete|devi|verific|passa|scadut|sollecit|pagament)/i.test(senzaAccenti(f)))
    .slice(0, 3);
}

function tipoDaNome(nome: string): "ordine" | "conferma" | "proforma" | "listino" | "catalogo" | "canvass" | "proposta" | "fattura" | null {
  const n = senzaAccenti(nome.toLowerCase());
  if (/conferm/.test(n)) return "conferma";
  if (/pro-?\s?forma/.test(n)) return "proforma";
  if (/listino|price ?list/.test(n)) return "listino";
  if (/catalog|brochure|portafoglio/.test(n)) return "catalogo";
  if (/canvas|promo/.test(n)) return "canvass";
  if (/propost|offerta/.test(n)) return "proposta";
  if (/fattura|invoice|ft\s?\d/.test(n)) return "fattura";
  if (/ordine|order|\bodv\b|\boda\b/.test(n)) return "ordine";
  return null;
}

function pdfRighe(esiti: EsitoRiga[]): PDFRiga[] {
  return esiti.map((e) => {
    const ppc = e.riga?.pezzi_per_cartone ?? e.doc.pezziPerCartone ?? 1;
    const q = e.doc.quantita ?? 0;
    const cartoni = e.doc.unita === "pezzi" ? q / ppc : q;
    const prezzoCartone = e.riga && !e.problemi.some((p) => /al pezzo o al cartone/.test(p)) ? e.riga.prezzo_unitario * ppc : (e.doc.prezzo ?? 0);
    const [sc1, sc2, sc3] = treSconti(e.doc.sconti);
    return {
      codice_prodotto: e.riga?.prodotto_codice ?? e.doc.codice,
      nome_prodotto: e.riga?.prodotto_nome ?? e.doc.descrizione,
      quantita_cartoni: cartoni,
      pezzi_per_cartone: ppc,
      prezzo_per_cartone: prezzoCartone,
      sc1,
      sc2,
      sc3,
      is_omaggio: e.doc.omaggio,
      importo_riga: e.doc.importo ?? undefined,
    };
  });
}

function crmRighe(o: OrdineCrm): CRMRiga[] {
  return o.righe.map((r) => ({
    id: r.id,
    prodotto_id: r.prodotto_id,
    prodotto_nome: r.prodotto_nome,
    prodotto_codice: r.prodotto_codice,
    quantita_cartoni: Number(r.quantita_cartoni),
    quantita_pezzi: Number(r.quantita_pezzi),
    pezzi_per_cartone: Number(r.pezzi_per_cartone) || 1,
    prezzo_unitario: Number(r.prezzo_unitario),
    sc1: Number(r.sc1),
    sc2: Number(r.sc2),
    sc3: Number(r.sc3),
    is_omaggio: !!r.is_omaggio,
  }));
}

/**
 * Il motore condiviso raggruppa per codice tutte le righe della conferma: una
 * riga omaggio dello stesso articolo finirebbe sommata alla merce pagata.
 * Merce e omaggi si confrontano quindi separatamente e gli esiti si uniscono.
 */
export function confronta(crm: CRMRiga[], pdf: PDFRiga[]): ConfrontoEsito {
  const merce = confrontaOrdine(crm.filter((r) => !r.is_omaggio), pdf.filter((r) => !r.is_omaggio));
  const crmOm = crm.filter((r) => r.is_omaggio);
  const pdfOm = pdf.filter((r) => r.is_omaggio);
  if (!crmOm.length && !pdfOm.length) return merce;
  const om = confrontaOrdine(crmOm, pdfOm);
  return {
    ...merce,
    righe: [...merce.righe, ...om.righe],
    score: Math.min(merce.score, om.score),
    righe_ok: merce.righe_ok + om.righe_ok,
    righe_diff: merce.righe_diff + om.righe_diff,
    righe_mancanti: merce.righe_mancanti + om.righe_mancanti,
    righe_extra: merce.righe_extra + om.righe_extra,
    righe_alias_suggerito: merce.righe_alias_suggerito + om.righe_alias_suggerito,
    possibile_errore_matching: merce.possibile_errore_matching || om.possibile_errore_matching,
  };
}

/** "Ordinati 12 cartoni, confermati 10, residuo da chiarire: 2" e le altre differenze, una riga per prodotto. */
export function scostamenti(esito: ConfrontoEsito): string[] {
  const out: string[] = [];
  for (const r of esito.righe) {
    if (r.stato === "ok") continue;
    const nome = r.crm?.prodotto_nome ?? r.pdf?.nome_prodotto ?? "Riga";
    if (r.stato === "mancante_in_conferma" && r.crm) {
      out.push(`${nome}: ordinati ${r.crm.quantita_cartoni} cartoni, non presenti in conferma`);
      continue;
    }
    if (r.stato === "extra_in_conferma" && r.pdf) {
      out.push(`${nome}: in conferma ${r.pdf.quantita_cartoni} cartoni non ordinati`);
      continue;
    }
    if (r.crm && r.stato === "qta_diff") {
      const conf = (r.pdfRighe ?? (r.pdf ? [r.pdf] : [])).reduce((s, p) => s + Number(p.quantita_cartoni || 0), 0);
      const ord = r.crm.quantita_cartoni + r.crm.quantita_pezzi / (r.crm.pezzi_per_cartone || 1);
      const res = Math.round((ord - conf) * 100) / 100;
      out.push(`${nome}: ordinati ${ord} cartoni, confermati ${conf}, ${res > 0 ? `residuo da chiarire: ${res}` : `in più: ${-res}`}`);
      continue;
    }
    out.push(`${nome}: ${r.differenze.join(", ") || r.stato.replace(/_/g, " ")}`);
  }
  return out;
}

function payloadBozza(m: { mandante: string | null; cliente: string | null; data: string; consegna: string | null; note: string; righe: RigaAmg[] }) {
  return {
    v: 1,
    formData: {
      cliente_id: m.cliente ?? "",
      azienda_id: m.mandante ?? "",
      note: m.note,
      sconto: "0",
      sconto_merce: "0",
      tipo_pagamento: "Come precedente ordine",
      data_ordine: m.data,
      condizioni_commerciali: "",
      data_consegna_prevista: m.consegna ?? "",
      destinazione_consegna: "",
      note_consegna: "",
    },
    righe: m.righe.map((r) => ({
      prodotto_id: r.prodotto_id,
      prodotto_nome: r.prodotto_nome,
      prodotto_codice: r.prodotto_codice ?? undefined,
      prezzo_unitario: dec(r.prezzo_unitario),
      quantita_pezzi: r.quantita_pezzi,
      quantita_cartoni: r.quantita_cartoni,
      pezzi_per_cartone: r.pezzi_per_cartone,
      sc1: dec(r.sc1),
      sc2: dec(r.sc2),
      sc3: dec(r.sc3),
      is_omaggio: r.is_omaggio,
      strati: 0,
      cartoni_per_strato: 0,
      formato: null,
      prezzo_source: "document",
      prezzo_baseline: dec(r.prezzo_unitario),
    })),
    step: m.mandante && m.cliente ? 2 : 1,
    appliedPromos: [],
  };
}

function decorrenza(testo: string, rif: string): string | null {
  const m = /(?:decorrenza|in vigore dal|valid[oi] dal|a partire dal|dal giorno)\s*[:]?\s*(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}\s+[a-z]+(?:\s+\d{4})?)/i.exec(senzaAccenti(testo));
  return m ? leggiData(m[1], rif) : null;
}
function validoFino(testo: string, rif: string): string | null {
  const m = /(?:valid[oa] fino al|validita fino al|scadenza offerta|valida sino al|fino al)\s*[:]?\s*(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}\s+[a-z]+(?:\s+\d{4})?)/i.exec(senzaAccenti(testo));
  return m ? leggiData(m[1], rif) : null;
}
function periodo(testo: string, rif: string): { dal: string; al: string } | null {
  const m = /dal\s+(\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?|\d{1,2}\s+[a-z]+(?:\s+\d{4})?)\s+al\s+(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}\s+[a-z]+(?:\s+\d{4})?)/i.exec(senzaAccenti(testo));
  if (!m) return null;
  const al = leggiData(m[2], rif);
  const dal = leggiData(/\d{4}/.test(m[1]) || /[a-z]/i.test(m[1]) ? m[1] : `${m[1]}/${al?.slice(0, 4)}`, al ?? rif);
  return dal && al && al >= dal ? { dal, al } : null;
}

export async function pianifica(msg: Messaggio, ctx: Contesto, crm: CrmLettura, opz: Opzioni): Promise<Analisi> {
  const cor = opz.correzioni ?? {};
  const diviso = dividiTesto(msg.testo, msg.oggetto);
  const mittente = msg.da.email.toLowerCase();
  const daCollega = eCollega(ctx, mittente, opz.caselle);
  const inoltro = diviso.inoltro;
  const mittenteEffettivo = inoltro?.email && (daCollega || /^\s*(i|fw|fwd|inoltro|tr)\s*:/i.test(msg.oggetto)) ? inoltro.email : mittente;
  const testoAnalisi = [diviso.nuovo, inoltro?.testo ?? ""].filter(Boolean).join("\n\n");
  const oggi = ymdRoma(msg.ricevuta);
  const riferimento = inoltro?.data ? (leggiData(inoltro.data, oggi) ?? oggi) : oggi;

  // Allegati commerciali e documenti letti.
  const commerciali = msg.allegati
    .map((a, indice) => ({ a, indice }))
    .filter(({ a }) => !eAllegatoDiServizio(a.nome, a.mime, a.dimensione));
  const docs = commerciali.map(({ a, indice }) => ({ a, indice, doc: a.leggibile ? leggiDocumento(a.testo, a.righe, riferimento) : null, daNome: tipoDaNome(a.nome) }));
  const docPrincipale = docs.find((d) => d.doc?.righe.length)?.a.testo ?? docs.find((d) => d.a.leggibile)?.a.testo ?? null;

  // Ruoli.
  // Messaggio originale scritto dall'agente (es. ordine mandato alla mandante e poi inoltrato al bot):
  // la mandante si riconosce dai destinatari.
  const scrittoDaAgente = !!inoltro?.email && eCollega(ctx, inoltro.email, opz.caselle);
  const inoltratoDa = mittenteEffettivo !== mittente ? mittente : null;
  const indizi = { mittenteEmail: mittenteEffettivo, testi: [msg.oggetto, testoAnalisi, ...docs.map((d) => d.a.testo)], documento: docPrincipale, destinatari: scrittoDaAgente ? inoltro!.destinatari : [], inoltratoDa };
  const candMandanti = trovaMandanti(ctx, indizi);
  let mandante: Candidato<Azienda> | null = unico(candMandanti);
  if (cor.mandante_id !== undefined) {
    const a = ctx.aziende.find((x) => x.id === cor.mandante_id);
    mandante = a ? { voce: a, punteggio: 100, motivi: ["corretto a mano"] } : null;
  }
  const candGrossisti = trovaGrossisti(ctx, indizi, mandante?.voce.id ?? null);
  let grossista: Candidato<Cliente> | null = unico(candGrossisti);
  if (cor.cliente_id !== undefined) {
    const c = ctx.clienti.find((x) => x.id === cor.cliente_id);
    grossista = c ? { voce: c, punteggio: 100, motivi: ["corretto a mano"] } : null;
  }
  // Testo e allegato indicano clienti diversi: nessuna scelta, lo decide Tommaso.
  const dubbi: string[] = [];
  let conflittoCliente: Analisi["conflittoCliente"] = null;
  if (cor.cliente_id === undefined && docPrincipale) {
    const daTesto = unico(trovaGrossisti(ctx, { mittenteEmail: null, testi: [msg.oggetto, testoAnalisi], documento: null }, mandante?.voce.id ?? null), 30);
    const daDoc = unico(trovaGrossisti(ctx, { mittenteEmail: null, testi: [], documento: docPrincipale }, mandante?.voce.id ?? null), 40);
    if (daTesto && daDoc && daTesto.voce.id !== daDoc.voce.id) {
      conflittoCliente = { testo: { id: daTesto.voce.id, nome: daTesto.voce.nome }, documento: { id: daDoc.voce.id, nome: daDoc.voce.nome } };
      dubbi.push(`Clienti diversi: il testo della mail indica ${daTesto.voce.nome}, il documento allegato ${daDoc.voce.nome}. Scegli il cliente giusto.`);
      grossista = null;
    }
  }
  // Risposta della mandante a un ordine mandato per email (conferma, proforma): la conversazione
  // porta all'ordine o alla bozza che il bot ha già creato. Prima di tutto: mandante e cliente.
  // Documento con righe valide ma titolo illeggibile (modulo prestampato, font non estraibile):
  // se lo manda un contatto della mandante è la sua conferma d'ordine.
  const daMandanteMitt = !!mandante && !scrittoDaAgente && mandante.motivi.some((m) => /mittente|dominio/.test(m));
  for (const d of docs) if (d.doc && !d.doc.tipo && !d.daNome && d.doc.righe.length && daMandanteMitt) d.doc.tipo = "conferma";
  const forseConferma =
    docs.some((d) => ["conferma", "proforma"].includes(d.doc?.tipo ?? d.daNome ?? "")) ||
    /conferm|pro-?\s?forma/i.test(`${msg.oggetto}\n${testoAnalisi}`);
  const fili = forseConferma && crm.fili && cor.ordine_id === undefined
    ? (await crm.fili(msg.oggetto)).filter((f) => stessoFilo(f.oggetto, msg.oggetto) && (!mandante || !f.azienda_id || f.azienda_id === mandante.voce.id))
    : [];
  if (fili.length && cor.mandante_id === undefined && !mandante) {
    const az = ctx.aziende.find((a) => a.id === fili[0].azienda_id);
    if (az && fili.every((f) => f.azienda_id === az.id)) mandante = { voce: az, punteggio: 90, motivi: ["stessa conversazione dell'ordine mandato"] };
  }
  if (fili.length && cor.cliente_id === undefined && !grossista && !conflittoCliente) {
    const cl = ctx.clienti.find((c) => c.id === fili[0].cliente_id);
    if (cl && fili.every((f) => f.cliente_id === cl.id)) grossista = { voce: cl, punteggio: 90, motivi: ["stessa conversazione dell'ordine mandato"] };
  }
  const mittenteNoto =
    fili.length > 0 ||
    daCollega ||
    candMandanti.some((c) => c.motivi.some((m) => /mittente|dominio/.test(m))) ||
    candGrossisti.some((c) => c.motivi.includes("mittente è il cliente"));

  const cls = classifica({
    oggetto: msg.oggetto,
    testo: testoAnalisi,
    allegati: docs.map((d) => ({ nome: d.a.nome, testo: d.a.testo, commerciale: true })),
    intestazioni: msg.intestazioni,
    mittenteNoto,
    entitaNote: candMandanti.length > 0 || candGrossisti.length > 0,
  });
  const categoria = cor.categoria ?? cls.categoria;
  const segnali = categoria === "lavoro" ? (cls.segnali.length ? cls.segnali : cor.categoria === "lavoro" ? (["richiesta"] as Segnale[]) : []) : [];

  const analisi: Analisi = {
    categoria,
    motivi: cor.categoria ? ["classificazione corretta a mano"] : cls.motivi,
    segnali,
    mittente,
    mittenteEffettivo: mittenteEffettivo !== mittente ? mittenteEffettivo : null,
    inoltratoDa,
    mandante: mandante ? { id: mandante.voce.id, nome: mandante.voce.nome, motivi: mandante.motivi } : null,
    grossista: grossista ? { id: grossista.voce.id, nome: grossista.voce.nome, motivi: grossista.motivi } : null,
    documenti: docs.map((d) => ({
      indice: d.indice,
      nome: d.a.nome,
      tipo: d.doc?.tipo ?? d.daNome,
      numero: d.doc?.numero ?? null,
      data: d.doc?.data ?? null,
      righe: d.doc?.righe.length ?? 0,
      leggibile: d.a.leggibile,
      nota: d.a.motivoIlleggibile,
      riferimentoAmg: d.doc?.riferimentoAmg ?? null,
      riferimentoOrdine: d.doc?.riferimentoOrdine ?? null,
      destinazione: d.doc?.destinazione ?? null,
      imponibile: d.doc?.imponibile ?? null,
    })),
    scadenza: null,
    dubbi,
    ruoli: {
      scrive: mittenteEffettivo,
      inoltra: inoltratoDa,
      vende: mandante?.voce.nome ?? null,
      acquista: grossista?.voce.nome ?? null,
      consegna: docs.find((d) => d.doc?.destinazione)?.doc?.destinazione ?? null,
    },
    conflittoCliente,
    azioni: [],
  };
  if (categoria !== "lavoro") return analisi;

  // ── AI facoltativa: solo dove le regole non hanno deciso ────────────────────
  // Mandante o cliente restano NON scelti: l'AI li propone con la citazione e
  // Tommaso conferma con un tocco. La frase con la scadenza, se citata davvero,
  // passa per lo stesso lettore di date delle regole.
  if (opz.ai) {
    const fraseRich = segnali.some((s) => ["richiesta", "sollecito", "campionatura", "ritiro", "prezzo_disponibilita"].includes(s)) ? frasiRichiesta(testoAnalisi) : [];
    const serveScadenza = fraseRich.length > 0 && leggiScadenza(fraseRich.join("\n"), msg.ricevuta).tipo === "nessuna";
    const commerciale = forseConferma || segnali.includes("ordine") || docs.some((d) => ["ordine", "conferma", "proforma"].includes(d.doc?.tipo ?? d.daNome ?? ""));
    const tuttoTesto = [msg.oggetto, testoAnalisi, ...docs.map((d) => d.a.testo)].join("\n");
    const mandanti = !mandante && cor.mandante_id === undefined && ctx.aziende.length ? mandantiElenco(ctx.aziende) : null;
    const plausibili = !grossista && cor.cliente_id === undefined && !conflittoCliente && commerciale ? clientiPlausibili(ctx.clienti, tuttoTesto) : [];
    if (mandanti || plausibili.length || serveScadenza) {
      analisi.ai = await opz.ai({
        oggetto: msg.oggetto,
        testo: testoAnalisi,
        allegati: docs.filter((d) => d.a.leggibile).map((d) => ({ indice: d.indice, nome: d.a.nome, testo: d.a.testo })),
        mandanti,
        clienti: plausibili.length ? plausibili : null,
        scadenza: serveScadenza,
      }).catch(() => null);
    }
  }

  const base = {
    messaggio_rif: msg.messageId,
    email_data: msg.ricevuta.toISOString(),
    email_mittente: mittenteEffettivo,
    email_oggetto: msg.oggetto,
    lotto: opz.lotto,
    azienda_id: mandante?.voce.id ?? null,
    cliente_id: grossista?.voce.id ?? null,
    motivo: {
      mandante: mandante?.motivi ?? null,
      grossista: grossista?.motivi ?? null,
      candidati_mandante: candMandanti.slice(0, 3).map((c) => ({ id: c.voce.id, nome: c.voce.nome, punteggio: c.punteggio })),
      candidati_grossista: candGrossisti.slice(0, 3).map((c) => ({ id: c.voce.id, nome: c.voce.nome, punteggio: c.punteggio })),
      inoltrata_da: analisi.inoltratoDa,
    } as Record<string, unknown>,
  };
  const nomeM = mandante?.voce.nome ?? "mandante da identificare";
  const nomeG = grossista?.voce.nome ?? null;
  const catalogo: Prodotto[] = mandante ? ctx.prodotti.filter((p) => p.azienda_id === mandante!.voce.id) : [];
  // Abbinamenti scelti a mano: quelli ricordati per la mandante, poi quelli di questa mail.
  const scelti = new Map<string, string>([...Object.entries(mandante ? (ctx.abbinamenti?.[mandante.voce.id] ?? {}) : {}), ...Object.entries(cor.prodotti ?? {})]);
  // Voci indicate da Tommaso come "non è un prodotto" (bancale, contrassegno…): escono dalle
  // righe del documento e il loro importo si toglie dall'imponibile per i controlli.
  const vociNonProdotto: string[] = [];
  for (const d of docs) {
    if (!d.doc?.righe.length) continue;
    const via = d.doc.righe.filter((r) => scelti.get(testoRiga(r)) === NON_PRODOTTO);
    if (!via.length) continue;
    d.doc.righe = d.doc.righe.filter((r) => scelti.get(testoRiga(r)) !== NON_PRODOTTO);
    const importo = via.reduce((t, r) => t + (r.importo ?? (r.prezzo != null && r.quantita != null ? r.prezzo * r.quantita : 0)), 0);
    if (d.doc.imponibile != null && importo > 0) d.doc.imponibile = Math.round((d.doc.imponibile - importo) * 100) / 100;
    for (const r of via) vociNonProdotto.push(`${r.descrizione}${r.importo != null ? ` ${r.importo.toLocaleString("it-IT", { minimumFractionDigits: 2 })} €` : ""}`);
  }
  if (vociNonProdotto.length) base.motivo.voci_non_prodotto = vociNonProdotto;
  const daAbbinare = (esiti: EsitoRiga[]): RigaDaAbbinare[] =>
    esiti.filter((e) => !e.riga).map((e) => ({
      testo: testoRiga(e.doc),
      originale: `${e.doc.codice ? `${e.doc.codice} · ` : ""}${e.doc.descrizione}`.slice(0, 200),
      quantita: e.doc.quantita != null ? `${e.doc.quantita.toLocaleString("it-IT")} ${e.doc.unita === "cartoni" ? "ct" : e.doc.unita === "pezzi" ? "pz" : ""}`.trim() : "",
      motivo: sembraNonProdotto(e.doc.descrizione) ? "Sembra una voce non prodotto (bancale, spese, contrassegno): se è così, segnala come «Non è un prodotto»" : (e.problemi[0] ?? "prodotto non riconosciuto"),
      candidati: e.candidati.map((c) => ({ id: c.id, nome: c.nome })),
      ...(e.doc.importo != null ? { importo: `${e.doc.importo.toLocaleString("it-IT", { minimumFractionDigits: 2 })} €` } : {}),
      ...(sembraNonProdotto(e.doc.descrizione) ? { non_prodotto_suggerito: true } : {}),
    }));
  const documentoCrm = (a: Allegato, extra: Record<string, unknown>) => ({
    id: idDa(`doc:${mandante?.voce.id ?? "-"}:${a.sha256}`),
    file_ref: a.sha256,
    nome_file: a.nome,
    mime: a.mime,
    dimensione: a.dimensione,
    sha256: a.sha256,
    ...extra,
  });
  const azioni: Azione[] = [];
  const usati = new Set<number>();

  // ── Ordini, conferme e proforma ───────────────────────────────────────────
  const trattaOrdine = async (d: (typeof docs)[number] | null, doc: DocCommerciale, a: Allegato | null) => {
    const esiti = doc.righe.map((r) => rigaAmg(r, catalogo, scelti));
    const righeOk = esiti.filter((e) => e.riga && e.problemi.length === 0).map((e) => e.riga!) ;
    const problemi: string[] = [];
    if (!mandante) problemi.push("Mandante non identificata");
    if (!grossista) problemi.push(candGrossisti.length > 1 ? `Grossista ambiguo: ${candGrossisti.slice(0, 2).map((c) => c.voce.nome).join(" o ")}` : "Grossista non identificato");
    if (!doc.righe.length) problemi.push("Righe d'ordine non leggibili nel documento");
    for (const e of esiti) problemi.push(...e.problemi);
    const totale = totaleRighe(righeOk);
    if (doc.imponibile != null && righeOk.length === doc.righe.length && Math.abs(totale - doc.imponibile) > Math.max(0.05, doc.imponibile * 0.005)) {
      problemi.push(`Totale documento ${euro(doc.imponibile)} diverso dalle righe (${euro(totale)})`);
    }
    const data = doc.data ?? riferimento;
    const numeroDoc = doc.numero ? normalizza(doc.numero).replace(/ /g, "") : null;
    const chiave = numeroDoc && mandante
      ? `ordine:${mandante.voce.id}:${numeroDoc}`
      : `ordine:${mandante?.voce.id ?? "-"}:${grossista?.voce.id ?? "-"}:${data}:${breve(a?.sha256 ?? improntaRighe(righeOk) + testoAnalisi)}`;
    const ordineId = idDa(chiave);

    // Anti-doppione commerciale: stesso ordine già in AMG (stesse righe, stesse parti, date vicine).
    if (mandante && grossista && righeOk.length) {
      const vicini = await crm.ordini({ azienda: mandante.voce.id, cliente: grossista.voce.id, dal: aggiungiGiorni(data, -10), al: aggiungiGiorni(data, 10), codice: null });
      const impronta = improntaRighe(righeOk);
      // L'ordine nato da QUESTA stessa email (rielaborazione, riavvio) non è un doppione:
      // si ripropone la stessa azione, che il CRM riconosce come già applicata.
      const uguale = vicini.find((o) => o.id !== ordineId && !o.fonti.includes(chiave) && improntaRighe(o.righe.map((r) => ({ ...r, prodotto_nome: "", prodotto_codice: null, pezzi_per_cartone: Number(r.pezzi_per_cartone) || 1 }))) === impronta);
      if (uguale) {
        azioni.push({
          chiave: `gia-presente:${chiave}`,
          tipo: "ordine",
          titolo: `Ordine già presente in AMG (${uguale.codice ?? uguale.id.slice(0, 8)}): nessun doppione`,
          dove: "Ordini",
          daVerificare: null,
          correggibile: [],
          soloCoda: true,
          allegato: d?.indice ?? null,
          crm: null,
        });
        return;
      }
    }
    const doc_ = a ? documentoCrm(a, { tipo: "ordine_originale", categoria: "Ordini e proforme", entita: "ordine", entita_id: ordineId, numero_documento: doc.numero, data_documento: doc.data, titolo: `Ordine ${doc.numero ?? ""} ${nomeM}`.trim() }) : null;
    if (!problemi.length && mandante && grossista) {
      azioni.push({
        chiave,
        tipo: "ordine",
        titolo: `Nuovo ordine ${nomeM} → ${nomeG}: ${righeOk.length} righe, ${euro(totale)}`,
        dove: "Ordini",
        daVerificare: null,
        correggibile: [],
        soloCoda: false,
        allegato: d?.indice ?? null,
        crm: {
          ...base,
          chiave,
          tipo: "ordine",
          motivo: { ...base.motivo, numero_documento: doc.numero },
          documento: doc_,
          ordine: {
            id: ordineId,
            data_ordine: data,
            data_consegna_prevista: doc.consegna,
            note: `Da email${doc.numero ? ` · ordine ${nomeM} n. ${doc.numero}` : ""}`,
            righe: righeOk.map((r, i) => ({ ...r, id: idDa(`${chiave}:riga:${i}`) })),
          },
          notifica: { titolo: `Ordine da email · ${nomeG} · ${nomeM}`, testo: `${righeOk.length} righe, ${euro(totale)}. Aperto in Ordini.` },
        },
      });
    } else {
      const bozzaChiave = `bozza:${chiave}`;
      const bozzaId = idDa(bozzaChiave);
      const motivo = problemi.join(" · ");
      azioni.push({
        chiave: bozzaChiave,
        tipo: "bozza_ordine",
        titolo: `Bozza d'ordine da verificare: ${nomeM}${nomeG ? ` → ${nomeG}` : ""}`,
        dove: "Ordini → Bozze",
        daVerificare: motivo,
        correggibile: ["mandante", "cliente", "categoria"],
        soloCoda: false,
        allegato: d?.indice ?? null,
        crm: {
          ...base,
          chiave: bozzaChiave,
          tipo: "bozza_ordine",
          da_verificare: motivo,
          motivo: { ...base.motivo, problemi, righe_documento: doc.righe.map((r) => `${r.codice ?? ""} ${r.descrizione} · ${r.quantita ?? "?"} ${r.unita ?? ""} · ${r.prezzo ?? "?"} €`.trim()) },
          documento: doc_ ? { ...doc_, entita: mandante ? "azienda" : "generico", entita_id: mandante?.voce.id ?? null, da_verificare: true } : null,
          bozza: {
            id: bozzaId,
            payload: payloadBozza({ mandante: mandante?.voce.id ?? null, cliente: grossista?.voce.id ?? null, data, consegna: doc.consegna, note: `Da email: ${msg.oggetto}`.slice(0, 200), righe: esiti.filter((e) => e.riga).map((e) => e.riga!) }),
            righe_count: esiti.filter((e) => e.riga).length,
            totale: Math.round(totaleRighe(esiti.filter((e) => e.riga).map((e) => e.riga!)) * 100) / 100,
          },
          notifica: { evento: `agente_email:verifica:${bozzaChiave}`, titolo: `Ordine da verificare · ${nomeM}`, testo: motivo.slice(0, 180), link: `/ordini?bozza=${bozzaId}` },
        },
      });
    }
  };

  const dataIt = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
  const prodottiOrdine = (o: OrdineCrm) => o.righe.slice(0, 4).map((r) => `${Number(r.quantita_cartoni) || 0} ct ${r.prodotto_nome ?? "prodotto"}`).join(", ") + (o.righe.length > 4 ? ` e altri ${o.righe.length - 4}` : "");
  /** Motivi concreti del suggerimento e differenze, come li legge Tommaso. */
  const spiega = (o: OrdineCrm, esito: ConfrontoEsito | null, extra: string[], dataDoc: string, imponibile: number | null): { motivi: string[]; differenze: string[] } => {
    const motivi = [...extra];
    const stessoCliente = !!grossista && o.cliente_id === grossista.voce.id;
    const ok = esito?.righe_ok ?? 0;
    if (stessoCliente && ok) motivi.push(`stesso cliente e ${ok} prodott${ok === 1 ? "o coincidente" : "i coincidenti"}`);
    else if (stessoCliente) motivi.push("stesso cliente");
    else if (ok) motivi.push(`${ok} prodott${ok === 1 ? "o coincidente" : "i coincidenti"}`);
    if (grossista && o.cliente_id && o.cliente_id !== grossista.voce.id) motivi.push("cliente diverso da quello della mail");
    const giorni = Math.round((Date.parse(dataDoc) - Date.parse(o.data_ordine)) / 86_400_000);
    motivi.push(giorni === 0 ? "ordine dello stesso giorno" : giorni > 0 ? `ordine del ${dataIt(o.data_ordine)}, ${giorni} giorn${giorni === 1 ? "o" : "i"} prima` : `ordine del ${dataIt(o.data_ordine)}, dopo il documento`);
    const differenze: string[] = [];
    if (esito) {
      if (esito.righe_diff) differenze.push(`quantità o prezzo divers${esito.righe_diff === 1 ? "o" : "i"} su ${esito.righe_diff} prodott${esito.righe_diff === 1 ? "o" : "i"}`);
      if (esito.righe_mancanti) differenze.push(`${esito.righe_mancanti} prodott${esito.righe_mancanti === 1 ? "o" : "i"} dell'ordine non in conferma (conferma parziale?)`);
      if (esito.righe_extra) differenze.push(`${esito.righe_extra} prodott${esito.righe_extra === 1 ? "o" : "i"} in conferma non nell'ordine`);
      differenze.push(...scostamenti(esito).slice(0, 3));
    }
    if (imponibile != null && Math.abs(Number(o.totale) - imponibile) >= 0.05) {
      differenze.push(`importo ordine ${euro(Number(o.totale))}, imponibile documento ${euro(imponibile)} (può includere trasporto o essere parziale)`);
    }
    return { motivi, differenze: [...new Set(differenze)] };
  };
  const rifNoto = (doc: DocCommerciale) => {
    if (!mandante) return null;
    const valori = [{ tipo: "conferma_mandante", v: normRif(doc.numero) }, { tipo: "rif_cliente", v: normRif(doc.riferimentoOrdine) }];
    for (const x of valori) {
      const r = x.v ? (ctx.riferimenti ?? []).find((y) => y.azienda_id === mandante!.voce.id && y.tipo === x.tipo && y.valore === x.v) : null;
      if (r) return { ...r, etichetta: x.tipo === "conferma_mandante" ? `numero di conferma ${doc.numero}` : `riferimento cliente ${doc.riferimentoOrdine}` };
    }
    return null;
  };
  const riferimentiEsterni = (doc: DocCommerciale) =>
    [{ tipo: "conferma_mandante", valore: normRif(doc.numero) }, { tipo: "rif_cliente", valore: normRif(doc.riferimentoOrdine) }].filter((x) => x.valore);

  /** Conferma riconosciuta ma senza ordine sicuro: archiviata sulla mandante (e sul cliente), "Da abbinare". */
  const archivia = (d: (typeof docs)[number], doc: DocCommerciale | null, a: Allegato, tipoDoc: string, motivo: string, cands: CandidatoOrdine[], chiaveFissa?: string) => {
    const chiave = chiaveFissa ?? `conferma-archivio:${mandante?.voce.id ?? "-"}:${a.sha256}`;
    const motivoPieno = mandante ? motivo : `${motivo} · mandante non riconosciuta: indicala nell'abbinamento`;
    azioni.push({
      chiave,
      tipo: "conferma",
      titolo: `${tipoDoc} ${doc?.numero ?? ""} ${nomeM}${nomeG ? ` · ${nomeG}` : ""}: da abbinare a un ordine`.replace(/\s+/g, " "),
      dove: "Mail → Da abbinare",
      daVerificare: motivoPieno,
      correggibile: ["ordine", "mandante", "cliente"],
      candidati: cands,
      soloCoda: !mandante,
      allegato: d.indice,
      crm: mandante
        ? {
            ...base,
            chiave,
            tipo: "documento",
            da_verificare: motivoPieno,
            motivo: { ...base.motivo, da_abbinare: true, candidati: cands.map((c) => c.id) },
            documento: documentoCrm(a, { tipo: "conferma_ordine", categoria: "Ordini e proforme", entita: "azienda", entita_id: null, customer_id: grossista?.voce.id ?? null, numero_documento: doc?.numero ?? null, data_documento: doc?.data ?? null, titolo: `${tipoDoc} ${doc?.numero ?? ""} ${nomeM}`.replace(/\s+/g, " ").trim(), riepilogo: motivoPieno.slice(0, 400) }),
            notifica: {
              evento: `agente_email:da-abbinare:${a.sha256}`,
              titolo: `${tipoDoc} da abbinare · ${nomeM}${nomeG ? ` · ${nomeG}` : ""}`,
              testo: motivoPieno.slice(0, 180),
              link: `/mail?rif=${encodeURIComponent(msg.messageId)}`,
            },
          }
        : null,
    });
  };

  /** Collegamento a un ordine scelto (a mano o con prove sufficienti). */
  const collega = (d: (typeof docs)[number], doc: DocCommerciale | null, a: Allegato, tipoDoc: string, o: OrdineCrm, esito: ConfrontoEsito, diff: string[], motiviScelta: string[], punteggio: number, chiave: string, nota: string | null) => {
    const confId = idDa(chiave);
    azioni.push({
      chiave,
      tipo: "conferma",
      titolo: `${tipoDoc} collegata a ${o.codice ?? "ordine"}${diff.length ? ` · ${diff.length} differenz${diff.length === 1 ? "a" : "e"}` : doc?.righe.length ? " · righe coincidenti" : ""}`,
      dove: `Ordini → ${o.codice ?? "ordine"} → Documenti azienda`,
      daVerificare: diff.length ? diff.join(" · ") : null,
      correggibile: ["ordine"],
      soloCoda: false,
      allegato: d.indice,
      crm: {
        ...base,
        chiave,
        tipo: "conferma",
        azienda_id: o.azienda_id,
        cliente_id: o.cliente_id,
        da_verificare: diff.length ? diff.join("\n") : null,
        motivo: { ...base.motivo, ordine: { id: o.id, codice: o.codice, punteggio, motivi: motiviScelta } },
        // Abbinata all'ordine: l'ordine si segna verificato, come caricando la conferma dall'app.
        verifica_ordine: o.id,
        riferimenti_esterni: doc ? riferimentiEsterni(doc) : [],
        documento: documentoCrm(a, { tipo: "conferma_ordine", categoria: "Ordini e proforme", entita: "ordine", entita_id: o.id, numero_documento: doc?.numero ?? null, data_documento: doc?.data ?? null, titolo: `${tipoDoc} ${doc?.numero ?? ""} ${nomeM}`.replace(/\s+/g, " ").trim(), riepilogo: nota ?? (diff.join("\n") || "Righe coincidenti con l'ordine") }),
        conferma: {
          id: confId,
          ordine_id: o.id,
          nome_sorgente: a.nome,
          esito,
          score: esito.score,
          righe_ok: esito.righe_ok,
          righe_diff: esito.righe_diff,
          righe_mancanti: esito.righe_mancanti,
          righe_extra: esito.righe_extra,
          note: nota ?? (diff.length ? diff.join("\n") : "Ricevuta da email: righe coincidenti."),
        },
        notifica: {
          evento: `agente_email:conferma:${o.id}:${a.sha256}`,
          titolo: `${tipoDoc} ricevuta · ${o.codice ?? nomeM}`,
          testo: nota ?? (diff.length ? diff.slice(0, 2).join(" · ") : "Righe, quantità e prezzi coincidono."),
          link: `/ordini?ordine=${o.id}&conferma=${confId}`,
        },
      },
    });
  };

  const trattaConferma = async (d: (typeof docs)[number], doc: DocCommerciale, a: Allegato) => {
    const esiti = doc.righe.map((r) => rigaAmg(r, catalogo, scelti));
    const dataDoc = doc.data ?? riferimento;
    const tipoDoc = doc.tipo === "proforma" ? "Proforma" : "Conferma";
    type Cand = { o: OrdineCrm; punteggio: number; motivi: string[]; copertura: number; certo: boolean };
    let candidati: Cand[] = [];
    let bozzaAperta: Filo | null = null;
    // Ordine già creato da QUESTA conferma (rielaborazione): niente seconda conferma sullo stesso ordine.
    const chiaveDaConferma = mandante ? `ordine-da-conferma:${mandante.voce.id}:${doc.numero ? normalizza(doc.numero).replace(/ /g, "") : a.sha256}` : null;
    const giaDaQuesta = chiaveDaConferma && !cor.ordine_id
      ? (await crm.ordini({ azienda: null, cliente: null, dal: null, al: null, codice: null, id: idDa(chiaveDaConferma) })).length > 0
      : false;
    const perId = async (id: string) => (await crm.ordini({ azienda: null, cliente: null, dal: null, al: null, codice: null, id })).find((x) => x.id === id) ?? null;
    if (giaDaQuesta) {
      // prosegue sotto come "ordine dalla conferma": stessa chiave, il CRM risponde "già applicata"
    } else if (cor.ordine_id) {
      const o = await perId(cor.ordine_id);
      if (o) candidati = [{ o, punteggio: 100, motivi: ["ordine scelto a mano"], copertura: 1, certo: true }];
      else dubbi.push("L'ordine scelto a mano non esiste più: scegline un altro.");
    } else if (doc.riferimentoAmg && !cor.sospesa) {
      candidati = (await crm.ordini({ azienda: null, cliente: null, dal: null, al: null, codice: doc.riferimentoAmg })).map((o) => ({ o, punteggio: 100, motivi: [`riferimento al numero d'ordine CRM ${doc.riferimentoAmg}`], copertura: 1, certo: true }));
    }
    // Riferimento esterno già confermato (numero di conferma della mandante o rif. del cliente).
    if (!giaDaQuesta && !candidati.length && cor.ordine_id === undefined && !cor.sospesa) {
      const r = rifNoto(doc);
      const o = r ? await perId(r.ordine_id) : null;
      if (r && o) candidati = [{ o, punteggio: 100, motivi: [`riferimento: ${r.etichetta}, già collegato a ${o.codice ?? "questo ordine"}`], copertura: 1, certo: true }];
    }
    // Stessa conversazione dell'ordine mandato: l'ordine creato dal bot, quello salvato dalla sua
    // bozza, oppure la bozza ancora aperta (l'ordine nasce dalla conferma e la sostituisce).
    if (!giaDaQuesta && !candidati.length && cor.ordine_id === undefined && !cor.sospesa) {
      for (const f of fili) {
        const ordineId = f.ordine_id
          ? f.ordine_id
          : (await crm.ordini({ azienda: f.azienda_id, cliente: f.cliente_id, dal: aggiungiGiorni(f.data, -60), al: aggiungiGiorni(f.data, 60), codice: null })).find((o) => o.fonti.includes(f.chiave))?.id ?? null;
        const o = ordineId ? await perId(ordineId) : null;
        if (o) {
          candidati = [{ o, punteggio: 100, motivi: [`riferimento: stessa conversazione «${f.oggetto.slice(0, 80)}»`], copertura: 1, certo: true }];
          break;
        }
        if (f.tipo === "bozza_ordine" && f.bozza_id && !bozzaAperta) bozzaAperta = f;
      }
    }
    // Ordini compatibili per mandante (e cliente): prodotti, quantità, date. La data vicina
    // o l'importo simile, da soli, non bastano.
    const prodottiDoc = new Set(esiti.filter((e) => e.riga).map((e) => e.riga!.prodotto_id));
    if (!giaDaQuesta && !candidati.length && !bozzaAperta && mandante && cor.ordine_id !== null) {
      const lista = await crm.ordini({ azienda: mandante.voce.id, cliente: grossista?.voce.id ?? null, dal: aggiungiGiorni(dataDoc, -45), al: aggiungiGiorni(dataDoc, 5), codice: null });
      candidati = lista
        .filter((o) => o.status !== "annullato")
        .map((o) => {
          const motivi: string[] = [];
          const prodottiOrd = new Set(o.righe.map((r) => r.prodotto_id));
          const comuni = [...prodottiDoc].filter((p) => prodottiOrd.has(p)).length;
          const copertura = prodottiDoc.size && prodottiOrd.size ? comuni / Math.max(prodottiDoc.size, prodottiOrd.size) : 0;
          let p = copertura * 60;
          if (grossista && o.cliente_id === grossista.voce.id) p += 20;
          const giorni = Math.abs((Date.parse(dataDoc) - Date.parse(o.data_ordine)) / 86_400_000);
          p += Math.max(0, 15 - giorni);
          if (doc.riferimentoOrdine && (o.note ?? "").toLowerCase().includes(doc.riferimentoOrdine.toLowerCase())) {
            p += 40;
            motivi.push(`riferimento cliente ${doc.riferimentoOrdine} nelle note dell'ordine`);
          }
          return { o, punteggio: Math.round(p), motivi, copertura, certo: false };
        })
        .filter((c) => c.copertura >= 0.5 || c.motivi.length > 0)
        .sort((x, y) => y.punteggio - x.punteggio);
    }

    // Confronto righe per ogni candidato: serve sia alla scelta sia a spiegarla.
    const confrontati = candidati.slice(0, 6).map((c) => {
      const esito = confronta(crmRighe(c.o), pdfRighe(esiti));
      const { motivi, differenze } = spiega(c.o, doc.righe.length ? esito : null, c.motivi, dataDoc, doc.imponibile);
      const righeTot = esito.righe_ok + esito.righe_diff + esito.righe_mancanti + esito.righe_extra;
      const perfetto = doc.righe.length > 0 && esito.righe_ok > 0 && esito.righe_ok === righeTot;
      const maggioranza = esito.righe_ok * 2 >= righeTot && esito.righe_ok > 0;
      const stessoCliente = !grossista || c.o.cliente_id === grossista.voce.id;
      return { ...c, esito, motiviTesto: motivi, differenze, perfetto, plausibile: c.certo || (c.copertura >= 0.5 && stessoCliente), maggioranza };
    });
    const suggeriti: CandidatoOrdine[] = confrontati.map((c) => ({
      id: c.o.id, codice: c.o.codice, data: c.o.data_ordine, totale: Number(c.o.totale), punteggio: c.punteggio,
      azienda_id: c.o.azienda_id, cliente_id: c.o.cliente_id, motivi: c.motiviTesto, differenze: c.differenze, prodotti: prodottiOrdine(c.o),
    }));
    // Abbinamento automatico SOLO con prove che indicano un unico ordine:
    //  - riferimento esplicito, scelta a mano o stessa conversazione (un solo ordine);
    //  - oppure un solo ordine compatibile con la maggioranza delle righe coincidenti;
    //  - oppure, fra più compatibili, uno solo con tutte le righe identiche.
    const certi = confrontati.filter((c) => c.certo);
    const plausibili = confrontati.filter((c) => !c.certo && c.plausibile);
    const perfetti = plausibili.filter((c) => c.perfetto);
    const scelto =
      certi.length === 1 ? certi[0]
      : certi.length > 1 || cor.sospesa ? null
      : plausibili.length === 1 && plausibili[0].maggioranza ? plausibili[0]
      : perfetti.length === 1 ? perfetti[0]
      : null;

    if (scelto) {
      const diff = scostamenti(scelto.esito);
      collega(d, doc, a, tipoDoc, scelto.o, scelto.esito, diff, scelto.motiviTesto, scelto.punteggio, `conferma:${scelto.o.id}:${a.sha256}`, null);
      // Altri ordini plausibili restano visibili per correggere l'abbinamento.
      azioni[azioni.length - 1].candidati = suggeriti;
      return;
    }
    // ordine_id: null corretto a mano = "nessun ordine in AMG: crea l'ordine dalla conferma".
    const righeOk = esiti.filter((e) => e.riga && e.problemi.length === 0).map((e) => e.riga!);
    const completa = mandante && grossista && doc.righe.length > 0 && righeOk.length === doc.righe.length;
    const dataBozza = bozzaAperta ? bozzaAperta.data.split("-").reverse().join("/") : null;
    if (bozzaAperta && !completa && mandante) {
      // Conferma della bozza ma con righe da verificare: il documento va sulla mandante (e sul
      // cliente) e si completa la bozza a mano. Nessuna seconda bozza.
      const problemiConf = [...new Set(esiti.flatMap((e) => e.problemi))];
      if (!doc.righe.length) problemiConf.push("righe non leggibili nel documento");
      const chiave = `conferma-bozza:${bozzaAperta.bozza_id}:${a.sha256}`;
      const motivo = `${tipoDoc} della bozza d'ordine del ${dataBozza}: ${problemiConf.join(" · ")}. Completa la bozza con i dati del documento.`;
      azioni.push({
        chiave,
        tipo: "documento",
        titolo: `${tipoDoc} ${doc.numero ?? ""} ${nomeM}${nomeG ? ` → ${nomeG}` : ""}: per la bozza del ${dataBozza}`.replace(/\s+/g, " "),
        dove: "Ordini → Bozze",
        daVerificare: motivo,
        correggibile: ["ordine", "mandante", "cliente"],
        soloCoda: false,
        allegato: d.indice,
        crm: {
          ...base,
          chiave,
          tipo: "documento",
          da_verificare: motivo,
          motivo: { ...base.motivo, bozza: bozzaAperta.bozza_id, problemi: problemiConf },
          documento: documentoCrm(a, { tipo: "conferma_ordine", categoria: "Ordini e proforme", entita: "azienda", entita_id: mandante.voce.id, customer_id: grossista?.voce.id ?? null, numero_documento: doc.numero, data_documento: doc.data, titolo: `${tipoDoc} ${doc.numero ?? ""} ${nomeM}`.trim(), riepilogo: motivo.slice(0, 400), da_verificare: true }),
          notifica: { evento: `agente_email:verifica:${chiave}`, titolo: `${tipoDoc} da verificare · ${nomeG ?? nomeM}`, testo: motivo.slice(0, 180), link: `/ordini?bozza=${bozzaAperta.bozza_id}` },
        },
      });
      return;
    }
    // L'ordine nasce dalla conferma SOLO se sostituisce la bozza nata dalla mail dell'ordine (stesso
    // ordine) o se Tommaso lo chiede esplicitamente. Una conferma da sola non crea un altro ordine.
    if ((giaDaQuesta || bozzaAperta || cor.ordine_id === null) && completa) {
      const chiave = chiaveDaConferma!;
      const ordineId = idDa(chiave);
      const totale = totaleRighe(righeOk);
      const righeOrdine = righeOk.map((r, i) => ({ ...r, id: idDa(`${chiave}:riga:${i}`) }));
      const esito = confronta(
        righeOrdine.map((r) => ({ ...r, id: r.id, prodotto_codice: r.prodotto_codice })),
        pdfRighe(esiti),
      );
      azioni.push({
        chiave,
        tipo: "ordine",
        titolo: `Nuovo ordine dalla ${tipoDoc.toLowerCase()} ${doc.numero ?? ""}: ${nomeM} → ${nomeG}, ${righeOk.length} righe, ${euro(totale)}${bozzaAperta ? ` (sostituisce la bozza del ${dataBozza})` : ""}`.replace(/\s+/g, " "),
        dove: "Ordini",
        daVerificare: null,
        correggibile: [],
        soloCoda: false,
        allegato: d.indice,
        crm: {
          ...base,
          chiave,
          tipo: "ordine",
          motivo: { ...base.motivo, origine: bozzaAperta ? `${tipoDoc.toLowerCase()} della bozza nata dalla mail dell'ordine` : "ordine creato dalla conferma su richiesta", numero_documento: doc.numero },
          ...(bozzaAperta ? { chiudi_bozza: bozzaAperta.bozza_id } : {}),
          verifica_ordine: ordineId,
          riferimenti_esterni: riferimentiEsterni(doc),
          documento: documentoCrm(a, { tipo: "conferma_ordine", categoria: "Ordini e proforme", entita: "ordine", entita_id: ordineId, numero_documento: doc.numero, data_documento: doc.data, titolo: `Conferma ${doc.numero ?? ""} ${nomeM}`.trim() }),
          ordine: { id: ordineId, data_ordine: dataDoc, data_consegna_prevista: doc.consegna, note: `Da conferma email${doc.numero ? ` ${nomeM} n. ${doc.numero}` : ""}`, righe: righeOrdine },
          conferma: { id: idDa(`${chiave}:conferma`), nome_sorgente: a.nome, esito, score: esito.score, righe_ok: esito.righe_ok, righe_diff: esito.righe_diff, righe_mancanti: esito.righe_mancanti, righe_extra: esito.righe_extra, note: "Ordine creato dalla conferma ricevuta per email." },
          notifica: {
            titolo: `Ordine da ${tipoDoc.toLowerCase()} email · ${nomeG} · ${nomeM}`,
            testo: `${righeOk.length} righe, ${euro(totale)}. ${tipoDoc} allegata.${bozzaAperta ? ` La bozza del ${dataBozza} si chiude (se l'avevi modificata resta: controllala).` : ""}`,
          },
        },
      });
      return;
    }
    // Nessun ordine sicuro: la conferma resta riconosciuta (mandante, cliente, documento) e
    // archiviata; Tommaso sceglie l'ordine (o lo sceglie il bot quando l'ordine arriva).
    const motivo = cor.sospesa
      ? "Lasciata da abbinare: scegli l'ordine quando è presente"
      : !mandante ? "Mandante non riconosciuta"
      : certi.length > 1 ? `Più ordini con lo stesso riferimento: ${certi.map((c) => c.o.codice ?? c.o.id.slice(0, 8)).join(", ")}`
      : plausibili.length > 1 ? `${plausibili.length} ordini compatibili e nessun riferimento univoco: scegli quello giusto`
      : plausibili.length === 1 ? `Nessun riferimento all'ordine e righe troppo diverse da ${plausibili[0].o.codice ?? "l'ordine trovato"}: scegli l'ordine giusto`
      : confrontati.length ? "Nessun ordine convincente: scegli l'ordine o lascia da abbinare"
      : `Nessun ordine ${nomeM}${nomeG ? ` per ${nomeG}` : ""} in AMG: forse non è ancora stato inserito. Resta da abbinare.`;
    archivia(d, doc, a, tipoDoc, motivo, suggeriti);
  };

  // Le righe senza prodotto vanno sulle azioni nate dal documento: Tommaso le abbina dalla coda.
  const segnaDaAbbinare = (prima: number, righe: RigaDoc[]) => {
    if (!mandante) return;
    const ab = daAbbinare(righe.map((r) => rigaAmg(r, catalogo, scelti)));
    if (!ab.length) return;
    for (const x of azioni.slice(prima)) if (["ordine", "bozza_ordine", "conferma", "documento"].includes(x.tipo)) x.abbinare = ab;
  };

  for (const d of docs) {
    const tipo = d.doc?.tipo && d.doc.righe.length ? d.doc.tipo : (d.daNome ?? (d.doc?.righe.length ? d.doc.tipo : null));
    if (!d.a.leggibile) {
      const confermaIlleggibile = tipo === "conferma" || tipo === "proforma" || (!tipo && (segnali.includes("conferma") || segnali.includes("proforma")));
      if (confermaIlleggibile) {
        // Conferma che il bot non sa leggere: si archivia comunque (PDF consultabile) e si abbina a mano.
        usati.add(d.indice);
        const tipoDoc = tipo === "proforma" || segnali.includes("proforma") ? "Proforma" : "Conferma";
        const motivo = `${d.a.motivoIlleggibile ?? "Allegato non leggibile"}: apri il PDF e scegli l'ordine`;
        const o = cor.ordine_id ? (await crm.ordini({ azienda: null, cliente: null, dal: null, al: null, codice: null, id: cor.ordine_id })).find((x) => x.id === cor.ordine_id) : null;
        if (o) collega(d, null, d.a, tipoDoc, o, confronta([], []), [], ["ordine scelto a mano"], 100, `conferma-manuale:${o.id}:${d.a.sha256}`, "Documento non leggibile dal bot: abbinato a mano all'ordine.");
        else archivia(d, null, d.a, tipoDoc, motivo, [], `illeggibile:${d.a.sha256}`);
        continue;
      }
      if (tipo && ["ordine", "conferma", "proforma"].includes(tipo) || segnali.some((s) => ["ordine", "conferma", "proforma"].includes(s))) {
        usati.add(d.indice);
        azioni.push({
          chiave: `illeggibile:${d.a.sha256}`,
          tipo: tipo === "ordine" ? "bozza_ordine" : "conferma",
          titolo: `Allegato da leggere a mano: ${d.a.nome}`,
          dove: "Impostazioni → Agente email → Da verificare",
          daVerificare: `${d.a.motivoIlleggibile ?? "Allegato illeggibile"}: apri il documento e inserisci i dati`,
          correggibile: ["mandante", "cliente", "ordine", "categoria"],
          soloCoda: true,
          allegato: d.indice,
          crm: null,
        });
      }
      continue;
    }
    if (tipo === "ordine" && d.doc) {
      usati.add(d.indice);
      const prima = azioni.length;
      await trattaOrdine(d, d.doc, d.a);
      segnaDaAbbinare(prima, d.doc.righe);
    } else if ((tipo === "conferma" || tipo === "proforma") && d.doc) {
      usati.add(d.indice);
      const prima = azioni.length;
      await trattaConferma(d, { ...d.doc, tipo: d.doc.tipo ?? tipo }, d.a);
      segnaDaAbbinare(prima, d.doc.righe);
    }
  }

  // Ordine scritto nel corpo della mail (senza allegato).
  if (segnali.includes("ordine") && !docs.some((d) => usati.has(d.indice))) {
    const tabella = leggiRighe(testoAnalisi.split("\n").map((l) => l.split(/\t|\s{2,}|;|\|/).map((t, i) => ({ x: i, fine: i + 1, testo: t.trim() })).filter((c) => c.testo)));
    // Senza tabella: elenco puntato "5 confezioni di Tonica Mediterranea".
    const righe = (tabella.length ? tabella : righeDaElenco(testoAnalisi)).filter((r) => scelti.get(testoRiga(r)) !== NON_PRODOTTO);
    if (righe.length) {
      const prima = azioni.length;
      await trattaOrdine(null, { ...leggiDocumento(testoAnalisi, [], riferimento), righe }, null);
      segnaDaAbbinare(prima, righe);
    }
  }

  // ── Documenti della mandante ──────────────────────────────────────────────
  const senzaMandante = (a: Allegato, indice: number, cosa: string) =>
    azioni.push({
      chiave: `senza-mandante:${a.sha256}`,
      tipo: "documento",
      titolo: `${cosa}: ${a.nome}`,
      dove: "Impostazioni → Agente email → Da verificare",
      daVerificare: "Mandante non identificata: scegli l'azienda",
      correggibile: ["mandante", "categoria"],
      soloCoda: true,
      allegato: indice,
      crm: null,
    });
  const anno = (/\b(20\d{2})\b/.exec(`${msg.oggetto} ${commerciali.map((c) => c.a.nome).join(" ")}`) ?? [])[1];
  for (const d of docs) {
    if (usati.has(d.indice)) continue;
    const a = d.a;
    let tipo = d.daNome;
    if (!tipo || tipo === "ordine" || tipo === "conferma" || tipo === "proforma") {
      tipo = segnali.includes("listino") ? "listino" : segnali.includes("catalogo") ? "catalogo" : segnali.includes("canvass") ? "canvass" : segnali.includes("proposta") ? "proposta" : segnali.includes("sollecito") ? "fattura" : tipo;
    }
    if (!tipo && mandante && daMandanteMitt) {
      // Documento della mandante non riconosciuto: non si perde, va nel suo archivio (e del cliente) da guardare.
      usati.add(d.indice);
      const chiave = `documento:${mandante.voce.id}:${a.sha256}`;
      azioni.push({
        chiave,
        tipo: "documento",
        titolo: `Documento ${nomeM}${nomeG ? ` · ${nomeG}` : ""}: ${a.nome}`,
        dove: `Aziende → ${nomeM} → File e documenti`,
        daVerificare: "Documento non riconosciuto: aprilo e decidi tu dove va",
        correggibile: ["mandante", "cliente", "categoria"],
        soloCoda: false,
        allegato: d.indice,
        crm: {
          ...base,
          chiave,
          tipo: "documento",
          da_verificare: "Documento della mandante non riconosciuto",
          documento: documentoCrm(a, { tipo: "altro", categoria: "Altri documenti", entita: "azienda", entita_id: mandante.voce.id, customer_id: grossista?.voce.id ?? null, titolo: `${a.nome.replace(/\.[a-z0-9]+$/i, "")} · ${nomeM}` }),
          notifica: { evento: `agente_email:verifica:${chiave}`, titolo: `Documento da guardare · ${nomeM}`, testo: `${a.nome}${nomeG ? ` (${nomeG})` : ""}: non riconosciuto, archiviato sulla mandante.`, link: `/aziende/${mandante.voce.id}` },
        },
      });
      continue;
    }
    if (!tipo || tipo === "ordine" || tipo === "conferma" || tipo === "proforma") continue;
    usati.add(d.indice);
    if (!mandante && tipo !== "fattura") {
      senzaMandante(a, d.indice, tipo === "listino" ? "Listino" : tipo === "catalogo" ? "Catalogo" : "Documento");
      continue;
    }
    const chiave = `documento:${mandante?.voce.id ?? grossista?.voce.id ?? "-"}:${a.sha256}`;
    if (tipo === "listino") {
      const dal = decorrenza(`${testoAnalisi}\n${a.testo}`, riferimento);
      azioni.push({
        chiave,
        tipo: "documento",
        titolo: `Listino ${nomeM}${dal ? ` in vigore dal ${dal.split("-").reverse().join("/")}` : ""}`,
        dove: `Aziende → ${nomeM} → File e documenti → Listini`,
        daVerificare: null,
        correggibile: ["mandante", "categoria"],
        soloCoda: false,
        allegato: d.indice,
        crm: {
          ...base,
          chiave,
          tipo: "documento",
          documento: documentoCrm(a, { tipo: "listino", categoria: "Listini", entita: "azienda", entita_id: mandante!.voce.id, valid_from: dal, reference_year: anno ? Number(anno) : null, numero_documento: (/\b(?:rev\.?|revisione|versione|v\.)\s*(\d+)/i.exec(`${msg.oggetto} ${a.nome}`) ?? [])[1] ?? null, titolo: `Listino ${nomeM}${anno ? ` ${anno}` : ""}`, riepilogo: dal ? `Decorrenza ${dal.split("-").reverse().join("/")}. I prezzi si aggiornano solo con approvazione in AMG.` : "I prezzi si aggiornano solo con approvazione in AMG." }),
        },
      });
    } else if (tipo === "catalogo") {
      azioni.push({
        chiave,
        tipo: "documento",
        titolo: `Catalogo ${nomeM}${anno ? ` ${anno}` : ""}`,
        dove: `Aziende → ${nomeM} → File e documenti → Cataloghi`,
        daVerificare: null,
        correggibile: ["mandante", "categoria"],
        soloCoda: false,
        allegato: d.indice,
        crm: { ...base, chiave, tipo: "documento", documento: documentoCrm(a, { tipo: "altro", categoria: "Cataloghi e schede prodotto", entita: "azienda", entita_id: mandante!.voce.id, reference_year: anno ? Number(anno) : null, titolo: msg.oggetto.replace(/^\s*(r|re|i|fw|fwd)\s*:\s*/i, "").slice(0, 120) || `Catalogo ${nomeM}` }) },
      });
    } else if (tipo === "canvass") {
      const per = periodo(`${testoAnalisi}\n${a.testo}`, riferimento);
      const sc = /sconto\s*(?:in fattura\s*)?(?:del\s*)?(\d{1,2}(?:[.,]\d+)?)\s*%/i.exec(`${testoAnalisi}\n${a.testo}`);
      const omaggio = /(\d+)\s*\+\s*(\d+)/.exec(`${testoAnalisi}\n${a.testo}`);
      const crmCanvass = per && sc ? { id: idDa(`${chiave}:canvass`), nome: `${msg.oggetto}`.replace(/^\s*(r|re|i|fw|fwd)\s*:\s*/i, "").slice(0, 80) || `Promo ${nomeM}`, descrizione: frasiRichiesta(testoAnalisi).join(" ") || null, tipo: "sconto_percentuale", valore: numero(sc[1]), data_inizio: per.dal, data_fine: per.al, tutti_clienti: !grossista, cartoni_acquisto: omaggio ? Number(omaggio[1]) : null, cartoni_omaggio: omaggio ? Number(omaggio[2]) : null } : null;
      azioni.push({
        chiave,
        tipo: "canvass",
        titolo: `Canvass ${nomeM}${per ? ` dal ${per.dal.split("-").reverse().join("/")} al ${per.al.split("-").reverse().join("/")}` : ""}${crmCanvass ? " (non attivo finché non lo attivi)" : ""}`,
        dove: crmCanvass ? "Canvass" : `Aziende → ${nomeM} → File e documenti → Promozioni e canvass`,
        daVerificare: crmCanvass ? null : "Periodo o condizioni non leggibili: canvass solo come documento",
        correggibile: ["mandante", "categoria"],
        soloCoda: false,
        allegato: d.indice,
        crm: { ...base, chiave, tipo: "canvass", documento: documentoCrm(a, { tipo: "promo", categoria: "Promozioni e canvass", entita: "azienda", entita_id: mandante!.voce.id, valid_from: per?.dal ?? null, valid_until: per?.al ?? null, titolo: `Canvass ${nomeM}`, riepilogo: frasiRichiesta(`${testoAnalisi}`).join(" ").slice(0, 400) || null }), canvass: crmCanvass },
      });
    } else if (tipo === "proposta") {
      const fino = validoFino(`${testoAnalisi}\n${a.testo}`, riferimento);
      azioni.push({
        chiave,
        tipo: "proposta",
        titolo: `Proposta commerciale ${nomeM}${nomeG ? ` per ${nomeG}` : ""}${fino ? ` valida fino al ${fino.split("-").reverse().join("/")}` : ""}`,
        dove: `Aziende → ${nomeM} → File e documenti → Proposte commerciali`,
        daVerificare: null,
        correggibile: ["mandante", "cliente", "categoria"],
        soloCoda: false,
        allegato: d.indice,
        crm: { ...base, chiave, tipo: "proposta", documento: documentoCrm(a, { tipo: "altro", categoria: "Proposte commerciali", entita: "azienda", entita_id: mandante!.voce.id, customer_id: grossista?.voce.id ?? null, valid_until: fino, titolo: `Proposta ${nomeM}${nomeG ? ` · ${nomeG}` : ""}`, riepilogo: frasiRichiesta(testoAnalisi).join(" ").slice(0, 400) || null }) },
      });
    } else if (tipo === "fattura") {
      azioni.push({
        chiave,
        tipo: "sollecito",
        titolo: `Fattura${nomeG ? ` ${nomeG}` : ""} allegata al sollecito`,
        dove: nomeG ? `Clienti → ${nomeG} → Documenti` : "Documenti",
        daVerificare: grossista ? null : "Cliente non identificato",
        correggibile: ["cliente", "mandante", "categoria"],
        soloCoda: !grossista,
        allegato: d.indice,
        crm: grossista ? { ...base, chiave, tipo: "sollecito", documento: documentoCrm(a, { tipo: "fattura", categoria: "Fatture e note di credito", entita: "cliente", entita_id: grossista.voce.id, customer_id: grossista.voce.id, titolo: `Fattura sollecitata · ${nomeG}` }) } : null,
      });
    }
  }

  // ── Conferma a parole nella conversazione dell'ordine (nessun documento) ──
  // Non ci sono righe da confrontare: nessuna conferma salvata sull'ordine, solo un avviso
  // collegato all'ordine (o alla bozza) giusto, con la frase della mandante.
  if (segnali.includes("conferma") && fili.length && !azioni.some((x) => ["ordine", "bozza_ordine", "conferma"].includes(x.tipo)) && !docs.some((d) => usati.has(d.indice))) {
    let ordine: OrdineCrm | null = null;
    let bozza: Filo | null = null;
    for (const f of fili) {
      const id = f.ordine_id
        ?? (await crm.ordini({ azienda: f.azienda_id, cliente: f.cliente_id, dal: aggiungiGiorni(f.data, -60), al: aggiungiGiorni(f.data, 60), codice: null })).find((o) => o.fonti.includes(f.chiave))?.id
        ?? null;
      ordine = id ? (await crm.ordini({ azienda: null, cliente: null, dal: null, al: null, codice: null, id })).find((x) => x.id === id) ?? null : null;
      if (ordine) break;
      if (f.tipo === "bozza_ordine" && f.bozza_id && !bozza) bozza = f;
    }
    if (ordine || bozza) {
      const frasiConf = testoAnalisi.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter((s) => /conferm|consegn|spedi|evas/i.test(s) && s.length < 300).slice(0, 2);
      const citazione = frasiConf.map((s) => `«${s}»`).join(" ");
      const dataBozza = bozza ? bozza.data.split("-").reverse().join("/") : null;
      const chiave = `conferma-testo:${ordine?.id ?? bozza!.bozza_id}:${breve(msg.messageId || msg.oggetto + msg.ricevuta.toISOString())}`;
      const titolo = ordine
        ? `Conferma per email dell'ordine ${ordine.codice ?? ""}: ${nomeM} → ${nomeG ?? "cliente"}`
        : `Conferma per email della bozza del ${dataBozza}: ${nomeM} → ${nomeG ?? "cliente"}`;
      azioni.push({
        chiave,
        tipo: "conferma",
        titolo: titolo.replace(/\s+/g, " "),
        dove: ordine ? "Ordini" : "Ordini → Bozze",
        daVerificare: ordine ? null : "La mandante ha confermato: salva la bozza come ordine",
        correggibile: ["ordine", "mandante", "cliente", "categoria"],
        soloCoda: false,
        allegato: null,
        crm: {
          ...base,
          chiave,
          tipo: "conferma",
          da_verificare: ordine ? null : "Conferma a parole: bozza ancora da salvare come ordine",
          motivo: { ...base.motivo, origine: "conferma scritta nel testo della mail, stessa conversazione dell'ordine", ordine: ordine?.id ?? null, bozza: bozza?.bozza_id ?? null, frasi: frasiConf },
          notifica: {
            evento: `agente_email:${chiave}`,
            titolo: `${nomeM} ha confermato · ${ordine?.codice ?? nomeG ?? "ordine"}`,
            testo: (citazione || "Conferma ricevuta per email, senza documento allegato.").slice(0, 180),
            link: ordine ? `/ordini?ordine=${ordine.id}` : `/ordini?bozza=${bozza!.bozza_id}`,
          },
        },
      });
    }
  }

  // ── Promemoria, richieste e attività ──────────────────────────────────────
  const attivita = segnali.find((s) => s === "campionatura" || s === "ritiro" || s === "prezzo_disponibilita");
  const sollecito = segnali.includes("sollecito");
  if (segnali.includes("richiesta") || attivita || sollecito) {
    const frasi = frasiRichiesta(testoAnalisi);
    let scad: Scadenza = leggiScadenza(frasi.join("\n") || testoAnalisi, msg.ricevuta);
    // Termine scritto in modo libero: la frase indicata dall'AI (già trovata nella mail) passa per lo stesso lettore di date.
    const scadAi = scad.tipo === "nessuna" && analisi.ai?.scadenza ? leggiScadenza(analisi.ai.scadenza.citazione, msg.ricevuta) : null;
    if (scadAi && scadAi.tipo !== "nessuna") scad = scadAi;
    else if (analisi.ai?.scadenza) delete analisi.ai.scadenza; // frase senza un termine leggibile: non si usa
    // Sul canvass/listino senza richiesta esplicita non serve un promemoria.
    if (frasi.length || attivita || sollecito) {
      const { istante, senzaScadenza } = momentoRichiamo(scad, msg.ricevuta, opz.preferenze);
      const label = attivita === "campionatura" ? "Campionatura" : attivita === "ritiro" ? "Ritiro merce" : attivita === "prezzo_disponibilita" ? "Richiesta prezzo/disponibilità" : sollecito ? "Sollecito di pagamento" : segnali.includes("listino") ? "Riscontro sul listino" : "Richiesta";
      const daMandante = mandante && candMandanti[0]?.motivi.some((m) => /mittente|dominio/.test(m));
      // Richiesta fatta DALL'agente (es. "mi confermate la consegna?" scritto alla mandante): si attende la risposta.
      const toccaA = scrittoDaAgente
        ? (mandante ? "mandante" : "grossista")
        : /\b(vi|ti) (mandiamo|inviamo|faremo avere|spediamo)\b|\binvieremo\b|\bspediremo\b/.test(senzaAccenti(testoAnalisi.toLowerCase())) && !segnali.includes("richiesta") ? (daMandante ? "mandante" : "grossista") : "agente";
      const imp = sollecito ? /(?:importo|di|per)\s*(?:€|eur)?\s*([\d.]+,\d{2})\s*(?:€|eur)?/i.exec(testoAnalisi) : null;
      const fatt = sollecito ? /fattur\w*\s*(?:n\.?|nr\.?|numero|n°)\s*([A-Z0-9/-]+)/i.exec(testoAnalisi) : null;
      const chi = analisi.mittenteEffettivo ?? mittente;
      // Domanda scritta da chi ha inoltrato (es. il cliente che gira la conferma della mandante):
      // si risponde a lui, non a chi ha scritto il messaggio inoltrato.
      const nuovoNorm = diviso.nuovo.replace(/\s+/g, " ");
      const domandaDiChiInoltra = !!inoltratoDa && !scrittoDaAgente && !eCollega(ctx, inoltratoDa, opz.caselle) && frasi.some((f) => nuovoNorm.includes(f.replace(/\s+/g, " ").slice(0, 40)));
      const clienteInoltra = !!grossista && [grossista.voce.email, grossista.voce.pec, ...(grossista.voce.email_aggiuntive ?? [])].some((e) => e && e.toLowerCase() === inoltratoDa);
      const destinatario = domandaDiChiInoltra ? (clienteInoltra ? nomeG! : inoltratoDa!) : mandante ? nomeM : chi;
      const scadenzaCrm = fatt ? (await crm.scadenze(fatt[1]))[0] ?? null : null;
      const titolo = scrittoDaAgente
        ? `Risposta attesa da ${mandante ? nomeM : (inoltro?.destinatari[0] ?? "destinatario")}${nomeG ? ` · ${nomeG}` : ""}`
        : `${label}${nomeG ? ` · ${nomeG}` : ""}${toccaA === "agente" ? ` — rispondere a ${destinatario}` : ""}`;
      const descr = [
        frasi.length ? frasi.map((f) => `«${f.slice(0, 220)}»`).join("\n") : null,
        fatt ? `Fattura n. ${fatt[1]}${imp ? ` · ${imp[1]} €` : ""}` : null,
        `Da: ${chi}${analisi.inoltratoDa ? ` (inoltrata da ${analisi.inoltratoDa})` : ""} · ${msg.oggetto}`.slice(0, 300),
        scad.tipo !== "nessuna" ? etichettaScadenza(scad) : null,
        scrittoDaAgente ? "Hai scritto tu: segui la risposta." : toccaA === "mandante" ? "Tocca alla mandante: segui l'esito." : toccaA === "grossista" ? "Tocca al grossista rispondere." : null,
      ].filter(Boolean).join("\n");
      const chiave = `promemoria:${mandante?.voce.id ?? chi}:${breve(normalizza(frasi.join(" ") || testoAnalisi.slice(0, 500)) + "|" + (inoltro?.data ? (leggiData(inoltro.data, oggi) ?? inoltro.data) : oggi))}`;
      const promId = idDa(chiave);
      analisi.scadenza = { etichetta: etichettaScadenza(scad), dal: scad.tipo === "nessuna" ? null : scad.dal, al: scad.tipo === "nessuna" ? null : scad.al };
      azioni.push({
        chiave,
        tipo: attivita ? "attivita" : "promemoria",
        titolo: `${titolo} · ${etichettaScadenza(scad)}`,
        dove: "Promemoria",
        daVerificare: null,
        correggibile: ["mandante", "cliente", "categoria"],
        soloCoda: false,
        allegato: null,
        crm: {
          ...base,
          chiave,
          tipo: attivita ? "attivita" : sollecito ? "sollecito" : "promemoria",
          motivo: { ...base.motivo, frasi, scadenza: scad.tipo === "nessuna" ? null : { tipo: scad.tipo, frase: scad.frase, ...(scad === scadAi ? { origine: "frase indicata dall'AI" } : {}) }, fattura: fatt?.[1] ?? null, importo: imp?.[1] ?? null, scadenziario: scadenzaCrm ? `fattura ${scadenzaCrm.numero_fattura} trovata nello scadenziario (${scadenzaCrm.stato})` : fatt ? "fattura non presente nello scadenziario" : null },
          scadenza_id: scadenzaCrm?.id ?? null,
          cliente_id: base.cliente_id ?? scadenzaCrm?.cliente_id ?? null,
          promemoria: {
            id: promId,
            titolo: titolo.slice(0, 160),
            descrizione: descr,
            data_promemoria: istante.toISOString(),
            scadenza_dal: scad.tipo === "nessuna" ? null : scad.dal,
            scadenza_al: scad.tipo === "nessuna" ? null : scad.al,
            senza_scadenza: senzaScadenza,
            tocca_a: toccaA,
            priorita: sollecito || (scad.tipo === "giorno" && scad.dal <= aggiungiGiorni(oggi, 1)) ? "alta" : "media",
          },
          notifica: { evento: `agente_email:promemoria:${promId}`, titolo: `Promemoria da email · ${label}`, testo: `${titolo.slice(0, 120)} · ${etichettaScadenza(scad)}`, link: `/promemoria?id=${promId}` },
        },
      });
    }
  }

  // Lavoro ma niente da fare: comunicazione informativa, nessun elemento.
  analisi.azioni = azioni;
  if (!azioni.length) analisi.categoria = "informativa";
  return analisi;
}

/**
 * Ordine da segnare verificato: quello a cui il bot ha collegato la conferma o il
 * proforma della mandante (o creato da essa). Le azioni salvate prima del campo
 * "verifica_ordine" si riconoscono dal documento collegato all'ordine.
 * Mai nelle prove (lotto): "Annulla prova" non saprebbe togliere la verifica.
 */
export function ordineDaVerificare(p: Record<string, unknown>): string | null {
  if (p.lotto) return null;
  // Con differenze non risolte l'ordine NON è verificato: lo segna Tommaso dopo il controllo.
  if (typeof p.da_verificare === "string" && p.da_verificare.trim()) return null;
  if (typeof p.verifica_ordine === "string") return p.verifica_ordine;
  const doc = p.documento as { entita?: string; entita_id?: string } | undefined;
  if (!p.conferma || doc?.entita !== "ordine" || typeof doc.entita_id !== "string") return null;
  return p.tipo === "conferma" || p.tipo === "ordine" ? doc.entita_id : null;
}
