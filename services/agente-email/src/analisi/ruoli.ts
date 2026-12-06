// Ruoli di una mail: mandante (azienda), grossista (cliente dell'ordine),
// colleghi e agente. Distinti anche quando la mail è inoltrata, il mittente è
// un collega o la richiesta vera è nel PDF allegato.

import type { Azienda, Cliente, Contesto } from "../tipi.ts";
import { normalizza } from "./testo.ts";

const DOMINI_GENERICI = new Set([
  "gmail.com", "googlemail.com", "libero.it", "hotmail.com", "hotmail.it", "outlook.com", "outlook.it", "live.it", "live.com",
  "yahoo.com", "yahoo.it", "icloud.com", "me.com", "tiscali.it", "alice.it", "tin.it", "virgilio.it", "fastwebnet.it", "pec.it",
  "legalmail.it", "aruba.it", "email.it", "inwind.it",
]);

const SUFFISSI = /\b(s ?r ?l ?s?|s ?p ?a|s ?n ?c|s ?a ?s|s ?c ?a ?r ?l|soc coop|societa cooperativa|spa|srl|srls|snc|sas|unipersonale|di|e c|e figli|f lli|fratelli|group|gruppo|italia)\b/g;

export function dominio(email: string | null | undefined): string | null {
  const m = email ? /@([\w.-]+)$/.exec(email.toLowerCase().trim()) : null;
  return m ? m[1] : null;
}

export function nomeChiave(nome: string): string {
  return normalizza(nome).replace(SUFFISSI, " ").replace(/\s+/g, " ").trim();
}

/** Nomi segnaposto in anagrafica ("Cliente", "Privato"…): parole comuni, non identificano nessuno. */
const NOMI_GENERICI = new Set(["cliente", "clienti", "cliente generico", "privato", "privati", "vari", "varie", "diversi", "bar", "ristorante", "negozio", "azienda", "prova", "test"]);

/** Il nome compare come parola intera (o sequenza di parole) nel testo normalizzato. */
function compare(testoNorm: string, nome: string): boolean {
  const k = nomeChiave(nome);
  if (k.length < 4 || NOMI_GENERICI.has(k)) return false;
  return new RegExp(`(^| )${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`).test(testoNorm);
}

export type Candidato<T> = { voce: T; punteggio: number; motivi: string[] };

function piva(s: string | null | undefined): string | null {
  const d = (s ?? "").replace(/\D/g, "");
  return d.length === 11 ? d : null;
}

export function pivaNelTesto(testo: string): string[] {
  const out = new Set<string>();
  for (const m of testo.matchAll(/(?:p\.?\s*iva|partita iva|vat|c\.?f\.?)\s*[:.]?\s*(?:it)?\s*(\d{11})/gi)) out.add(m[1]);
  return [...out];
}

export type Indizi = {
  /** Mittente effettivo: per un inoltro di un collega, il mittente originale. */
  mittenteEmail: string | null;
  /** Testi in cui cercare i nomi (oggetto, parte nuova, inoltro, allegati). */
  testi: string[];
  /** Testo del documento allegato principale, se c'è (più affidabile per il grossista). */
  documento: string | null;
  /** Destinatari del messaggio originale quando l'ha scritto l'agente (es. ordine inviato alla mandante e poi inoltrato). */
  destinatari?: string[];
  /** Chi ha inoltrato la mail (es. il cliente che gira la conferma della mandante). */
  inoltratoDa?: string | null;
};

/** "polara.it" → "polara": il nome a dominio, se è una parola del nome dell'azienda. */
function etichettaDominio(dom: string | null): string | null {
  if (!dom || DOMINI_GENERICI.has(dom)) return null;
  const parti = dom.split(".");
  const e = parti.length >= 2 ? parti[parti.length - 2] : null;
  return e && e.length >= 4 ? e : null;
}

const FORMA_GIURIDICA = /\b(s ?n ?c|s ?r ?l ?s?|s ?p ?a|s ?a ?s|s ?c ?a ?r ?l|soc coop|societa)\b/;

/** Nome commerciale prima della forma giuridica: "I DUE MASTRI S.N.C. DI …" → "i due mastri". */
export function nomeBreve(nome: string): string | null {
  const n = normalizza(nome);
  const m = FORMA_GIURIDICA.exec(n);
  if (!m || m.index === 0) return null;
  const breve = n.slice(0, m.index).trim();
  return breve.replace(/\s+/g, "").length >= 6 && breve !== nomeChiave(nome) ? breve : null;
}

export function trovaMandanti(ctx: Contesto, ind: Indizi): Candidato<Azienda>[] {
  const dom = dominio(ind.mittenteEmail);
  const testo = normalizza(ind.testi.join("\n"));
  const pive = new Set(pivaNelTesto(ind.testi.join("\n")));
  const out: Candidato<Azienda>[] = [];
  for (const a of ctx.aziende) {
    let p = 0;
    const motivi: string[] = [];
    const indirizzi = [a.email, ...a.contatti].filter(Boolean).map((e) => (e as string).toLowerCase());
    const parole = new Set([a.nome, ...a.alias].filter(Boolean).flatMap((n) => nomeChiave(n as string).split(" ")));
    const destinatari = (ind.destinatari ?? []).map((e) => e.toLowerCase());
    if (ind.mittenteEmail && indirizzi.includes(ind.mittenteEmail.toLowerCase())) {
      p += 60;
      motivi.push("mittente tra i contatti della mandante");
    } else if (dom && !DOMINI_GENERICI.has(dom) && indirizzi.some((e) => dominio(e) === dom)) {
      p += 50;
      motivi.push(`dominio ${dom} della mandante`);
    } else if (etichettaDominio(dom) && parole.has(etichettaDominio(dom)!)) {
      p += 45;
      motivi.push(`dominio ${dom} col nome della mandante`);
    } else if (destinatari.some((e) => indirizzi.includes(e))) {
      p += 50;
      motivi.push("scritta a un contatto della mandante");
    } else {
      const d = destinatari.map(dominio).find((x) => x && !DOMINI_GENERICI.has(x) && (indirizzi.some((e) => dominio(e) === x) || parole.has(etichettaDominio(x) ?? "")));
      if (d) {
        p += 45;
        motivi.push(`scritta al dominio ${d} della mandante`);
      }
    }
    if (piva(a.partita_iva) && pive.has(piva(a.partita_iva)!)) {
      p += 40;
      motivi.push("partita IVA della mandante nel testo");
    }
    if ([a.nome, ...a.alias].some((n) => n && compare(testo, n))) {
      p += 30;
      motivi.push("nome della mandante nel testo");
    }
    if (p > 0) out.push({ voce: a, punteggio: p, motivi });
  }
  return out.sort((x, y) => y.punteggio - x.punteggio);
}

export function trovaGrossisti(ctx: Contesto, ind: Indizi, mandanteId: string | null): Candidato<Cliente>[] {
  const testoDoc = ind.documento ? normalizza(ind.documento) : "";
  const testo = normalizza(ind.testi.join("\n"));
  const pive = new Set(pivaNelTesto([ind.documento ?? "", ...ind.testi].join("\n")));
  const out: Candidato<Cliente>[] = [];
  for (const c of ctx.clienti) {
    let p = 0;
    const motivi: string[] = [];
    const indirizzi = [c.email, c.pec, ...c.email_aggiuntive].filter(Boolean).map((e) => (e as string).toLowerCase());
    if (ind.mittenteEmail && indirizzi.includes(ind.mittenteEmail.toLowerCase())) {
      p += 50;
      motivi.push("mittente è il cliente");
    }
    if (ind.inoltratoDa && indirizzi.includes(ind.inoltratoDa.toLowerCase())) {
      p += 45;
      motivi.push("ha inoltrato la mail il cliente");
    }
    const pivaC = [piva(c.partita_iva), ...c.alias.map((a) => piva(a.partita_iva))].filter(Boolean) as string[];
    if (pivaC.some((v) => pive.has(v))) {
      p += 60;
      motivi.push("partita IVA del cliente");
    }
    const nomiPieni = [c.nome, c.ragione_sociale, ...c.alias.filter((a) => !a.azienda_id || a.azienda_id === mandanteId).map((a) => a.nome)].filter(Boolean) as string[];
    const nomi = [...nomiPieni, ...nomiPieni.map(nomeBreve).filter((n): n is string => !!n)];
    if (testoDoc && nomi.some((n) => compare(testoDoc, n))) {
      p += 40;
      motivi.push("nome del cliente nel documento");
    } else if (nomi.some((n) => compare(testo, n))) {
      p += 30;
      motivi.push("nome del cliente nel testo");
    }
    const codici = c.alias.filter((a) => a.codice && a.azienda_id === mandanteId).map((a) => a.codice as string);
    if (codici.some((k) => new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(ind.documento ?? ""))) {
      p += 30;
      motivi.push("codice cliente della mandante");
    }
    if (p > 0) out.push({ voce: c, punteggio: p, motivi });
  }
  return out.sort((x, y) => y.punteggio - x.punteggio);
}

/** Uno solo, abbastanza forte e staccato dal secondo; altrimenti null (da verificare). */
export function unico<T>(c: Candidato<T>[], minimo = 30): Candidato<T> | null {
  if (!c.length || c[0].punteggio < minimo) return null;
  if (c.length > 1 && c[1].punteggio >= c[0].punteggio - 10) return null;
  return c[0];
}

export function eCollega(ctx: Contesto, email: string | null, caselle: string[]): boolean {
  if (!email) return false;
  const e = email.toLowerCase();
  return caselle.includes(e) || ctx.membri.some((m) => m.email === e);
}
