// DOT: flusso della risposta in tempo reale, interruzione e allegati della chat.
import { supabase } from "@/integrations/supabase/client";
import type { EventoFlusso, ExtraMessaggio, Passo } from "../../supabase/functions/_shared/assistenteTipi";

export const NOME_PREDEFINITO = "DOT AMG";

export type AllegatoChat = { nome: string; tipo: "testo"; testo: string } | { nome: string; tipo: "immagine"; dati: string };
export const MAX_ALLEGATI = 3;
const MAX_FILE = 15 * 1024 * 1024;
const MAX_TESTO = 40_000;

const URL_BASE = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? "";
const CHIAVE = ((import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined) ?? "";

/** Divide un flusso NDJSON in eventi; le righe vuote (battito) si ignorano. Restituisce il resto incompleto. */
export function leggiRighe(buffer: string, su: (e: EventoFlusso) => void): string {
  let resto = buffer, i: number;
  while ((i = resto.indexOf("\n")) >= 0) {
    const riga = resto.slice(0, i).trim();
    resto = resto.slice(i + 1);
    if (!riga) continue;
    try {
      su(JSON.parse(riga) as EventoFlusso);
    } catch {
      /* riga non valida: si ignora, l'esito arriva comunque dall'evento finale */
    }
  }
  return resto;
}

export type RispostaServer = { conversazione_id?: string; messaggio?: Record<string, unknown>; error?: string; ripetuta?: boolean };

/** Chiede all'assistente ricevendo passi e testo mentre arrivano. Un server non aggiornato risponde in blocco: va bene lo stesso. */
export async function chiediInStreaming(corpo: unknown, su: (e: EventoFlusso) => void, segnale: AbortSignal): Promise<{ status: number; dati: RispostaServer | null }> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Sessione scaduta: accedi di nuovo.");
  const r = await fetch(`${URL_BASE}/functions/v1/assistente-amg`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, apikey: CHIAVE, "Content-Type": "application/json" },
    body: JSON.stringify({ ...(corpo as object), streaming: true }),
    signal: segnale,
  });
  if (!(r.headers.get("content-type") ?? "").includes("ndjson") || !r.body) {
    const dati = (await r.json().catch(() => null)) as RispostaServer | null;
    return { status: r.status, dati };
  }
  let esito: { status: number; dati: RispostaServer } | null = null;
  const evento = (e: EventoFlusso) => {
    if (e.t === "fine") esito = { status: 200, dati: e as unknown as RispostaServer };
    else if (e.t === "errore") esito = { status: e.stato, dati: { error: e.error } };
    else su(e);
  };
  const lettore = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await lettore.read();
    if (done) break;
    buffer = leggiRighe(buffer + value, evento);
  }
  leggiRighe(`${buffer}\n`, evento);
  if (!esito) throw new Error("Connessione interrotta");
  return esito;
}

/** Ferma davvero l'attività sul server (il lavoro si interrompe, nessuna risposta viene salvata). */
export async function fermaAttivita(id: string): Promise<boolean> {
  const { data, error } = await (supabase as unknown as { rpc: (f: string, a: unknown) => PromiseLike<{ data: boolean | null; error: unknown }> }).rpc("assistente_ferma", { p_id: id });
  return !error && !!data;
}

/** Testo di PDF, Excel, Word e file di testo; foto ridotte. Tutto letto sul dispositivo. */
export async function leggiAllegatoChat(file: File): Promise<AllegatoChat> {
  if (file.size > MAX_FILE) throw new Error(`${file.name}: supera 15 MB`);
  const n = file.name.toLowerCase();
  if (file.type.startsWith("image/")) return { nome: file.name, tipo: "immagine", dati: await riduciFoto(file) };
  let testo = "";
  if (n.endsWith(".pdf") || file.type === "application/pdf") testo = await (await import("@/lib/pdfDocumentText")).readPdfText(file);
  else if (/\.(xlsx|xls|csv)$/.test(n)) testo = await (await import("@/lib/documentText")).spreadsheetText(file);
  else if (n.endsWith(".docx")) testo = await (await import("@/lib/documentText")).wordText(file);
  else if (/\.(txt|md|eml)$/.test(n) || file.type.startsWith("text/")) testo = await file.text();
  else throw new Error(`${file.name}: formato non supportato (PDF, Excel, Word, testo o foto)`);
  testo = testo.trim();
  if (!testo) throw new Error(`${file.name}: nessun testo leggibile. Se è una scansione, allega una foto della pagina.`);
  return { nome: file.name, tipo: "testo", testo: testo.slice(0, MAX_TESTO) };
}

async function riduciFoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, no) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => no(new Error(`${file.name}: foto non leggibile`));
      i.src = url;
    });
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.8);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export type { EventoFlusso, ExtraMessaggio, Passo };
