// Chiamata all'AI (Claude) per i casi ambigui. Facoltativa: si attiva solo se sul
// server (Railway) c'è la variabile ANTHROPIC_API_KEY. Senza chiave il bot lavora
// come prima, con le sole regole.
//
// - Una risposta per contenuto: la stessa mail rielaborata (correzioni, riproposte)
//   riusa la risposta salvata in agente.ai_cache, senza una nuova chiamata.
// - Errori, rifiuti o risposte malformate non fermano l'elaborazione: la mail
//   prosegue con le regole, come se l'AI non ci fosse.
// - Nei log non finisce mai il contenuto delle mail.

import { createHash } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { config } from "./config.ts";
import { sql } from "./db.ts";
import { contenutoUtente, preparaRichiesta, schemaRisposta, SISTEMA, validaRisposta, VERSIONE_AI, type EsitoAi, type RichiestaAi, type RispostaGrezza } from "./analisi/ai.ts";

export type Interprete = (r: RichiestaAi) => Promise<EsitoAi | null>;

function log(...a: unknown[]) {
  console.log(new Date().toISOString(), "ai", ...a);
}

let client: Anthropic | null = null;
/** Dopo una chiave rifiutata si riprova solo fra un'ora (niente chiamate a vuoto a ogni mail). */
let sospesaFino = 0;
const giorno = { data: "", chiamate: 0 };

export const statoAi = { ultimoErrore: null as string | null, ultimoErroreAt: null as Date | null, chiamateOggi: () => (giorno.data === oggi() ? giorno.chiamate : 0) };

const oggi = () => new Date().toISOString().slice(0, 10);

function errore(msg: string): null {
  statoAi.ultimoErrore = msg;
  statoAi.ultimoErroreAt = new Date();
  log(msg);
  return null;
}

async function chiama(req: RichiestaAi): Promise<RispostaGrezza | null> {
  client ??= new Anthropic({ apiKey: config.ai.chiave!, timeout: 60_000, maxRetries: 2 });
  try {
    const risposta = await client.beta.messages.create({
      model: config.ai.modello,
      max_tokens: 4000,
      // Se il modello declina la richiesta, il server la ripete su un modello di riserva.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: schemaRisposta(req) } },
      system: SISTEMA,
      messages: [{ role: "user", content: contenutoUtente(req) }],
    });
    if (risposta.stop_reason === "refusal") return errore("richiesta declinata dal modello");
    if (risposta.stop_reason === "max_tokens") return errore("risposta troncata");
    const testo = risposta.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    try {
      return JSON.parse(testo) as RispostaGrezza;
    } catch {
      return errore("risposta non in formato JSON");
    }
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
      sospesaFino = Date.now() + 60 * 60_000;
      errore("chiave ANTHROPIC_API_KEY rifiutata: controlla la variabile su Railway");
    } else if (e instanceof Anthropic.RateLimitError) errore("limite di richieste raggiunto, riprovo più tardi");
    else if (e instanceof Anthropic.BadRequestError) errore(`richiesta rifiutata (400): ${e.message.slice(0, 160)}`);
    else if (e instanceof Anthropic.APIError) errore(`errore del servizio ${e.status ?? ""}`.trim());
    else errore(`chiamata non riuscita: ${(e as Error).message.slice(0, 120)}`);
    return null;
  }
}

/** Interprete AI, o null se non configurato (nessuna chiave sul server). */
export function interprete(): Interprete | null {
  if (!config.ai.chiave) return null;
  return async (grezza) => {
    const req = preparaRichiesta(grezza);
    if (!req.mandanti && !req.clienti && !req.scadenza) return null;
    const impronta = createHash("sha256").update(JSON.stringify({ v: VERSIONE_AI, modello: config.ai.modello, req })).digest("hex");
    const [salvata] = await sql<{ risposta: RispostaGrezza }[]>`select risposta from agente.ai_cache where impronta = ${impronta}`;
    if (salvata) return validaRisposta(req, salvata.risposta, config.ai.modello);
    if (Date.now() < sospesaFino) return null;
    if (giorno.data !== oggi()) Object.assign(giorno, { data: oggi(), chiamate: 0 });
    if (giorno.chiamate >= config.ai.maxGiorno) return null;
    giorno.chiamate++;
    const r = await chiama(req);
    if (!r) return null;
    await sql`insert into agente.ai_cache (impronta, modello, risposta) values (${impronta}, ${config.ai.modello}, ${sql.json(r as never)}) on conflict (impronta) do nothing`;
    const esito = validaRisposta(req, r, config.ai.modello);
    if (esito.scartate?.length) log("proposte scartate:", esito.scartate.join("; "));
    return esito;
  };
}
