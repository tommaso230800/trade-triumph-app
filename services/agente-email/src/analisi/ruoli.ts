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

/** Il nome compare come parola intera (o sequenza di parole) nel testo normalizzato. */
function compare(testoNorm: string, nome: string): boolean {
  const k = nomeChiave(nome);
  if (k.length < 4) return false;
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
};

export function trovaMandanti(ctx: Contesto, ind: Indizi): Candidato<Azienda>[] {
  const dom = dominio(ind.mittenteEmail);
  const testo = normalizza(ind.testi.join("\n"));
  const pive = new Set(pivaNelTesto(ind.testi.join("\n")));
  const out: Candidato<Azienda>[] = [];
  for (const a of ctx.aziende) {
    let p = 0;
    const motivi: string[] = [];
    const indirizzi = [a.email, ...a.contatti].filter(Boolean).map((e) => (e as string).toLowerCase());
    if (ind.mittenteEmail && indirizzi.includes(ind.mittenteEmail.toLowerCase())) {
      p += 60;
      motivi.push("mittente tra i contatti della mandante");
    } else if (dom && !DOMINI_GENERICI.has(dom) && indirizzi.some((e) => dominio(e) === dom)) {
      p += 50;
      motivi.push(`dominio ${dom} della mandante`);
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
    const pivaC = [piva(c.partita_iva), ...c.alias.map((a) => piva(a.partita_iva))].filter(Boolean) as string[];
    if (pivaC.some((v) => pive.has(v))) {
      p += 60;
      motivi.push("partita IVA del cliente");
    }
    const nomi = [c.nome, c.ragione_sociale, ...c.alias.filter((a) => !a.azienda_id || a.azienda_id === mandanteId).map((a) => a.nome)].filter(Boolean) as string[];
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
