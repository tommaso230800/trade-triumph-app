// Client del CRM AMG (API REST di Supabase o del CRM dimostrativo). Il worker
// scrive SOLO tramite le funzioni agente_email_* (migrazione 0040), con la
// chiave di collegamento che resta sul server; l'identità dell'utente dell'app
// si verifica con il suo token di sessione, mai fidandosi di ciò che dichiara.

import type { Quadro, TipoLavoro } from "./assistente-regole.ts";
import { config } from "./config.ts";
import type { CrmLettura } from "./analisi/piano.ts";
import type { Contesto, OrdineCrm } from "./tipi.ts";

export class ErroreCrm extends Error {
  stato: number;
  constructor(stato: number, messaggio: string) {
    super(messaggio);
    this.stato = stato;
  }
}

async function chiama(percorso: string, init: { metodo?: string; corpo?: unknown; jwt?: string | null } = {}): Promise<unknown> {
  if (!config.crmUrl || !config.crmAnonKey) throw new ErroreCrm(503, "CRM non configurato (CRM_URL / CRM_ANON_KEY)");
  const r = await fetch(`${config.crmUrl}${percorso}`, {
    method: init.metodo ?? (init.corpo === undefined ? "GET" : "POST"),
    headers: {
      apikey: config.crmAnonKey,
      Authorization: `Bearer ${init.jwt ?? config.crmAnonKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: init.corpo === undefined ? undefined : JSON.stringify(init.corpo),
    signal: AbortSignal.timeout(30_000),
  });
  const testo = await r.text();
  let dati: unknown = null;
  try {
    dati = testo ? JSON.parse(testo) : null;
  } catch {
    dati = testo;
  }
  if (!r.ok) {
    const m = (dati as { message?: string; msg?: string; error_description?: string; code?: string } | null) ?? {};
    // Funzione o tabella agente_email_* assente: il CRM non ha ancora la migrazione 0040.
    if ((m.code === "PGRST202" || m.code === "PGRST205" || m.code === "42883") && /agente_email/.test(`${percorso} ${m.message ?? ""}`)) {
      throw new ErroreCrm(503, "Il CRM non ha ancora la migrazione 0040 dell'agente email: va applicata da Lovable (solo la 0040), poi riprova");
    }
    throw new ErroreCrm(r.status, m.message ?? m.msg ?? m.error_description ?? `Errore CRM ${r.status}`);
  }
  return dati;
}

export type LavoroAssistente = { id: string; tipo: TipoLavoro; tentativo: number; opzioni: { escludi?: string[] }; quadro: Quadro };

const rpc = (nome: string, argomenti: Record<string, unknown>, jwt?: string | null) => chiama(`/rest/v1/rpc/${nome}`, { corpo: argomenti, jwt });

/** Chi è l'utente dietro un token di sessione dell'app (verificato dal CRM). */
export async function utenteDaJwt(jwt: string): Promise<{ id: string; email: string | null } | null> {
  try {
    const u = (await chiama("/auth/v1/user", { jwt })) as { id?: string; email?: string };
    return u?.id ? { id: u.id, email: u.email ?? null } : null;
  } catch (e) {
    if (e instanceof ErroreCrm && (e.stato === 401 || e.stato === 403)) return null;
    throw e;
  }
}

/** Controllo lato database: profilo attivo "tommaso". */
export async function eTitolare(jwt: string, uid: string): Promise<boolean> {
  return (await rpc("agente_email_e_titolare", { p_uid: uid }, jwt)) === true;
}

/** Registra nel CRM l'impronta della chiave, con la sessione di Tommaso. */
export async function abbina(jwt: string, hash: string): Promise<void> {
  await rpc("agente_email_abbina", { p_token_hash: hash }, jwt);
}

/** Legge con la sessione dell'utente: le regole RLS dell'app decidono cosa vede. */
export async function leggiComeUtente<T>(jwt: string, percorso: string): Promise<T> {
  return (await chiama(percorso, { jwt })) as T;
}

export class Crm implements CrmLettura {
  private token: string;
  constructor(token: string) {
    this.token = token;
  }
  async registraRifiuto(casella: string, messageId: string, destinatario: string) {
    await rpc("agente_email_rifiuto", {
      p_token: this.token, p_casella: casella, p_message_id: messageId, p_destinatario: destinatario,
    });
  }
  async contesto(): Promise<Contesto> {
    return (await rpc("agente_email_contesto", { p_token: this.token })) as Contesto;
  }
  async ordini(f: { azienda: string | null; cliente: string | null; dal: string | null; al: string | null; codice: string | null; id?: string | null }): Promise<OrdineCrm[]> {
    const r = (await rpc("agente_email_ordini", {
      p_token: this.token,
      p_azienda: f.azienda,
      p_cliente: f.cliente,
      p_dal: f.dal,
      p_al: f.al,
      p_codice: f.codice,
      p_id: f.id ?? null,
    })) as OrdineCrm[];
    return r.map((o) => ({ ...o, totale: Number(o.totale), righe: o.righe.map((x) => ({ ...x, quantita_cartoni: Number(x.quantita_cartoni), quantita_pezzi: Number(x.quantita_pezzi), pezzi_per_cartone: Number(x.pezzi_per_cartone), prezzo_unitario: Number(x.prezzo_unitario), sc1: Number(x.sc1), sc2: Number(x.sc2), sc3: Number(x.sc3) })) }));
  }
  async scadenze(numero: string) {
    return (await rpc("agente_email_scadenze", { p_token: this.token, p_numero: numero })) as Awaited<ReturnType<CrmLettura["scadenze"]>>;
  }
  async applica(azione: Record<string, unknown>): Promise<Record<string, unknown>> {
    return (await rpc("agente_email_applica", { p_token: this.token, p_azione: azione })) as Record<string, unknown>;
  }
  /**
   * Chiude la bozza nata da email quando l'ordine è stato creato dalla conferma (migrazione 0042).
   * "chiusa" | "modificata" (l'hai cambiata: resta) | "assente" | "non_da_email" | "non_disponibile" (0042 mancante).
   */
  /** Bozza rifatta dopo un abbinamento a mano: chiude la precedente (se non modificata nell'app). */
  async sostituisciBozza(vecchia: string, nuova: string): Promise<string> {
    try {
      return String(await rpc("agente_email_sostituisci_bozza", { p_token: this.token, p_vecchia: vecchia, p_nuova: nuova }));
    } catch (e) {
      // Funzione assente (migrazione 0045 non ancora applicata): restano tutte e due.
      if (e instanceof ErroreCrm && e.stato === 503) return "non_disponibile";
      throw e;
    }
  }
  async chiudiBozza(bozza: string, ordine: string): Promise<string> {
    try {
      return String(await rpc("agente_email_chiudi_bozza", { p_token: this.token, p_bozza: bozza, p_ordine: ordine }));
    } catch (e) {
      // Funzione assente (migrazione 0042 non ancora applicata): l'ordine resta, la bozza pure.
      if (e instanceof ErroreCrm && e.stato === 503) return "non_disponibile";
      throw e;
    }
  }
  /**
   * Conferma della mandante abbinata a un ordine: l'ordine si segna verificato (migrazione 0047).
   * "verificato" | "gia_verificato" | "annullato" | "assente" | "non_disponibile" (0047 mancante).
   */
  async verificaOrdine(ordine: string): Promise<string> {
    try {
      return String(await rpc("agente_email_verifica_ordine", { p_token: this.token, p_ordine: ordine }));
    } catch (e) {
      if (e instanceof ErroreCrm && e.stato === 503) return "non_disponibile";
      throw e;
    }
  }
  /**
   * Abbinamento corretto a mano: toglie la conferma dal vecchio ordine (migrazione 0049).
   * "scollegata" | "non_collegata" | "assente" | "non_disponibile" (0049 mancante).
   */
  async scollegaConferma(chiave: string): Promise<string> {
    try {
      return String(await rpc("agente_email_scollega_conferma", { p_token: this.token, p_chiave: chiave }));
    } catch (e) {
      if (e instanceof ErroreCrm && e.stato === 503) return "non_disponibile";
      throw e;
    }
  }
  /** Documento della mail (già archiviato sulla mandante) spostato sull'ordine abbinato (migrazione 0049). */
  async spostaDocumento(documento: string, ordine: string): Promise<string> {
    try {
      return String(await rpc("agente_email_sposta_documento", { p_token: this.token, p_documento: documento, p_ordine: ordine }));
    } catch (e) {
      if (e instanceof ErroreCrm && e.stato === 503) return "non_disponibile";
      throw e;
    }
  }
  /** Notifica personale al titolare (riepilogo dell'assistente). Migrazione 0059; senza, "non_disponibile". */
  async notifica(evento: string, titolo: string, testo: string, link: string): Promise<string> {
    try {
      return String(await rpc("agente_email_notifica", { p_token: this.token, p_evento: evento, p_titolo: titolo, p_testo: testo, p_link: link }));
    } catch (e) {
      if (e instanceof ErroreCrm && /agente_email_notifica|PGRST202|0040/.test(e.message)) return "non_disponibile";
      throw e;
    }
  }

  /** Prossima automazione dell'assistente (0062), assegnata con lease. "non_disponibile" = migrazione assente. */
  async prendiLavoro(): Promise<LavoroAssistente | null | "non_disponibile"> {
    try {
      return (await rpc("assistente_lavori_prendi", { p_token: this.token })) as LavoroAssistente | null;
    } catch (e) {
      if (e instanceof ErroreCrm && /assistente_lavori_prendi|PGRST202/.test(e.message)) return "non_disponibile";
      throw e;
    }
  }
  /** Chiude l'automazione e crea la notifica nella stessa transazione. */
  async chiudiLavoro(l: LavoroAssistente, r: { ok: true; esito: Record<string, unknown>; titolo: string | null; testo: string; link: string } | { ok: false; errore: string }): Promise<string> {
    return String(await rpc("assistente_lavoro_chiudi", {
      p_token: this.token, p_id: l.id, p_tentativo: l.tentativo, p_ok: r.ok, p_esito: r.ok ? r.esito : {}, p_titolo: r.ok ? r.titolo : null, p_testo: r.ok ? r.testo : null, p_link: r.ok ? r.link : null, p_errore: r.ok ? null : r.errore.slice(0, 300),
    }));
  }

  async annullaLotto(lotto: string): Promise<Record<string, unknown>> {
    return (await rpc("agente_email_annulla_lotto", { p_token: this.token, p_lotto: lotto })) as Record<string, unknown>;
  }
}
