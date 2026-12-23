// Motore AI dell'assistente: unico punto che parla con il fornitore.
// Fornitore predefinito: gateway AI di Lovable (chiave sul server). Un altro
// servizio compatibile si imposta con ASSISTENTE_AI_URL + ASSISTENTE_AI_KEY.
// Modelli per compito, streaming, timeout, un solo nuovo tentativo, modello di
// riserva, consumo misurato (solo se il fornitore lo comunica).

export type Compito = "conversazione" | "documenti";
export type ChiamataStrumento = { id?: string; index?: number; function?: { name?: string; arguments?: string }; [k: string]: unknown };
export type MessaggioAI = { role: string; content?: unknown; tool_calls?: ChiamataStrumento[]; [k: string]: unknown };
export type Consumo = { chiamate: number; ingresso: number | null; uscita: number | null; costo: number | null };

const GATEWAY = "https://ai.gateway.lovable.dev/v1/chat/completions";
/** Modello rifiutato o richiesta non accettata: si prova il successivo. */
const RIFIUTO = new Set([400, 404, 422]);

export class ErroreAI extends Error {
  stato: number;
  constructor(stato: number, m: string) {
    super(m);
    this.stato = stato;
  }
}

export type ConfigAI = { url: string; chiave: string; modelli: string[]; streaming: boolean; prezzoIn: number | null; prezzoOut: number | null };

export function configuraAI(env: (k: string) => string | undefined, compito: Compito): ConfigAI | null {
  const url = env("ASSISTENTE_AI_URL");
  const chiave = url ? env("ASSISTENTE_AI_KEY") : env("LOVABLE_API_KEY");
  if (!chiave) return null;
  const base = env("ASSISTENTE_MODEL") || env("CHAT_CLIENTE_MODEL") || "google/gemini-3.8-flash";
  const primo = compito === "documenti" ? env("ASSISTENTE_MODEL_DOCUMENTI") || base : base;
  const riserva = env("ASSISTENTE_MODEL_RISERVA") || (url ? null : "google/gemini-3-flash-preview");
  const prezzo = (k: string) => (Number(env(k)) > 0 ? Number(env(k)) : null);
  return { url: url || GATEWAY, chiave, modelli: [...new Set([primo, base, riserva].filter((x): x is string => !!x))], streaming: env("ASSISTENTE_STREAMING") !== "0", prezzoIn: prezzo("ASSISTENTE_PREZZO_INGRESSO"), prezzoOut: prezzo("ASSISTENTE_PREZZO_USCITA") };
}

export const consumoVuoto = (): Consumo => ({ chiamate: 0, ingresso: null, uscita: null, costo: null });

function somma(c: Consumo, cfg: ConfigAI, uso: { prompt_tokens?: number; completion_tokens?: number; cost?: number } | null | undefined) {
  c.chiamate++;
  if (!uso) return;
  if (Number.isFinite(uso.prompt_tokens)) c.ingresso = (c.ingresso ?? 0) + uso.prompt_tokens!;
  if (Number.isFinite(uso.completion_tokens)) c.uscita = (c.uscita ?? 0) + uso.completion_tokens!;
  // Costo: quello comunicato dal fornitore, oppure token × prezzo configurato sul server. Mai stimato a caso.
  const calcolato = cfg.prezzoIn != null && cfg.prezzoOut != null && uso.prompt_tokens != null && uso.completion_tokens != null ? (uso.prompt_tokens * cfg.prezzoIn + uso.completion_tokens * cfg.prezzoOut) / 1_000_000 : null;
  const costo = Number.isFinite(uso.cost) ? uso.cost! : calcolato;
  if (costo != null) c.costo = (c.costo ?? 0) + costo;
}

/** Estrae man mano il campo "risposta" da un JSON ancora incompleto (argomenti di uno strumento in streaming). */
export function estrattoreRisposta(campo = "risposta") {
  let inizio = -1, pos = 0, chiuso = false;
  const re = new RegExp(`"${campo}"\\s*:\\s*"`);
  return (json: string): string => {
    if (chiuso) return "";
    if (inizio < 0) {
      const m = re.exec(json);
      if (!m) return "";
      inizio = pos = m.index + m[0].length;
    }
    let out = "";
    while (pos < json.length) {
      const c = json[pos];
      if (c === '"') { chiuso = true; break; }
      if (c === "\\") {
        const e = json[pos + 1];
        if (e === undefined) break;
        if (e === "u") {
          if (json.length < pos + 6) break;
          out += String.fromCharCode(parseInt(json.slice(pos + 2, pos + 6), 16) || 0xfffd);
          pos += 6;
        } else {
          out += ({ n: "\n", t: "\t", r: "", b: "", f: "" } as Record<string, string>)[e] ?? e;
          pos += 2;
        }
      } else { out += c; pos++; }
    }
    return out;
  };
}

type Delta = { content?: string | null; tool_calls?: ChiamataStrumento[]; [k: string]: unknown };

/** Unisce i pezzi di una risposta in streaming, conservando i campi aggiuntivi del fornitore (servono nel giro dopo). */
export function unisci(msg: MessaggioAI, d: Delta) {
  for (const [k, v] of Object.entries(d)) {
    if (k === "content") {
      if (typeof v === "string" && v) msg.content = `${typeof msg.content === "string" ? msg.content : ""}${v}`;
    } else if (k === "tool_calls") {
      msg.tool_calls ??= [];
      for (const t of (v as ChiamataStrumento[]) ?? []) {
        const lista = msg.tool_calls;
        let c = t.index != null ? lista.find((x) => x.index === t.index) : t.id ? lista.find((x) => x.id === t.id) : lista[lista.length - 1];
        if (!c) lista.push((c = { ...(t.index != null ? { index: t.index } : {}), function: { name: "", arguments: "" } }));
        for (const [kk, vv] of Object.entries(t)) if (kk !== "function" && kk !== "index" && vv != null) c[kk] = vv;
        c.function = { name: c.function?.name || t.function?.name || "", arguments: `${c.function?.arguments ?? ""}${t.function?.arguments ?? ""}` };
      }
    } else if (k !== "role" && v != null) {
      msg[k] = Array.isArray(v) && Array.isArray(msg[k]) ? [...(msg[k] as unknown[]), ...v] : v;
    }
  }
}

type Opzioni = {
  messages: unknown[];
  tools: unknown[];
  tool_choice: unknown;
  /** Nome dello strumento finale: il suo testo si mostra mentre arriva. */
  finale: string;
  segnale: AbortSignal;
  consumo: Consumo;
  /** Modello che ha già risposto in questa richiesta: si resta su quello. */
  stato: { modello: string | null };
  timeoutMs?: number;
  /** Istante oltre il quale l'intera richiesta si chiude (sotto il limite delle funzioni server). */
  scadenza?: number;
  onTesto?: (d: string) => void;
  onAzzera?: () => void;
};

const FUORI_TEMPO = "Il servizio AI non ha risposto in tempo";
const attesa = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function completa(cfg: ConfigAI, o: Opzioni): Promise<MessaggioAI> {
  const modelli = o.stato.modello ? [o.stato.modello, ...cfg.modelli.filter((m) => m !== o.stato.modello)] : cfg.modelli;
  let ultimo: ErroreAI | null = null;
  for (const modello of modelli) {
    let streaming = cfg.streaming;
    for (let tentativo = 0; tentativo < 2; tentativo++) {
      if (o.segnale.aborted) throw new ErroreAI(499, "Interrotta");
      if (o.scadenza && o.scadenza - Date.now() < 1_000) throw ultimo ?? new ErroreAI(504, FUORI_TEMPO);
      try {
        const msg = await chiamata(cfg, o, modello, streaming);
        o.stato.modello = modello;
        return msg;
      } catch (e) {
        if (o.segnale.aborted) throw new ErroreAI(499, "Interrotta");
        ultimo = e instanceof ErroreAI ? e : new ErroreAI(e instanceof Error && e.name === "TimeoutError" ? 504 : 502, e instanceof Error && e.name === "TimeoutError" ? FUORI_TEMPO : "Servizio AI non raggiungibile");
        console.warn("motoreAI", modello, ultimo.stato, ultimo.message.slice(0, 200));
        if (ultimo.stato === 429 || ultimo.stato === 402 || ultimo.stato === 401 || ultimo.stato === 403) throw ultimo;
        o.onAzzera?.();
        if (RIFIUTO.has(ultimo.stato)) {
          // Forse il fornitore non accetta lo streaming per questo modello: si riprova intero, poi si cambia modello.
          if (streaming) { streaming = false; continue; }
          break;
        }
        if (ultimo.stato === 504) break; // muto: ritentare lo stesso modello raddoppia solo l'attesa
        if (tentativo === 0) await attesa(600);
      }
    }
  }
  throw ultimo ?? new ErroreAI(502, "Nessun modello disponibile");
}

async function chiamata(cfg: ConfigAI, o: Opzioni, model: string, streaming: boolean): Promise<MessaggioAI> {
  const timeout = () => Math.max(1, Math.min(o.timeoutMs ?? (streaming ? 30_000 : 45_000), (o.scadenza ?? Infinity) - Date.now()));
  const ctrl = new AbortController();
  const ferma = () => ctrl.abort(new DOMException("fermata", "AbortError"));
  o.segnale.addEventListener("abort", ferma, { once: true });
  // Tempo massimo SENZA ricevere nulla: si riarma a ogni pezzo.
  let timer = setTimeout(() => ctrl.abort(new DOMException("timeout", "TimeoutError")), timeout());
  const riarma = () => { clearTimeout(timer); timer = setTimeout(() => ctrl.abort(new DOMException("timeout", "TimeoutError")), timeout()); };
  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.chiave}`, "Content-Type": "application/json" },
      signal: ctrl.signal,
      body: JSON.stringify({ model, messages: o.messages, tools: o.tools, tool_choice: o.tool_choice, ...(streaming ? { stream: true, stream_options: { include_usage: true } } : {}) }),
    });
    if (!res.ok) throw new ErroreAI(res.status, (await res.text().catch(() => "")).slice(0, 300) || `errore ${res.status}`);
    if (!streaming || !(res.headers.get("content-type") ?? "").includes("event-stream")) {
      const j = await res.json();
      somma(o.consumo, cfg, j?.usage);
      const m = j?.choices?.[0]?.message as MessaggioAI | undefined;
      if (!m) throw new ErroreAI(502, "Risposta vuota dal servizio AI");
      return m;
    }
    const msg: MessaggioAI = { role: "assistant", content: null };
    const estrai = estrattoreRisposta();
    let uso = null, ricevuto = false, buf = "";
    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    const riga = (r: string) => {
      const t = r.trim();
      if (!t.startsWith("data:")) return;
      const dati = t.slice(5).trim();
      if (!dati || dati === "[DONE]") return;
      const j = JSON.parse(dati);
      if (j.error) throw new ErroreAI(502, String(j.error.message ?? "errore del servizio AI"));
      if (j.usage) uso = j.usage;
      const d = j.choices?.[0]?.delta as Delta | undefined;
      if (!d) return;
      ricevuto = true;
      unisci(msg, d);
      const finale = msg.tool_calls?.find((c) => c.function?.name === o.finale);
      if (finale && msg.tool_calls!.length === 1) {
        const nuovo = estrai(finale.function!.arguments ?? "");
        if (nuovo) o.onTesto?.(nuovo);
      }
    };
    for (;;) {
      const { done, value } = await reader.read();
      riarma();
      if (done) break;
      buf += value;
      let i: number;
      while ((i = buf.indexOf("\n")) >= 0) {
        riga(buf.slice(0, i));
        buf = buf.slice(i + 1);
      }
    }
    if (buf.trim()) riga(buf);
    if (!ricevuto) throw new ErroreAI(502, "Risposta vuota dal servizio AI");
    somma(o.consumo, cfg, uso);
    msg.tool_calls?.forEach((c) => delete c.index);
    return msg;
  } catch (e) {
    if (ctrl.signal.aborted && !o.segnale.aborted) throw new ErroreAI(504, "Il servizio AI non ha risposto in tempo");
    throw e;
  } finally {
    clearTimeout(timer);
    o.segnale.removeEventListener("abort", ferma);
  }
}
