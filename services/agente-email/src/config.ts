// Configurazione dal server (variabili Railway). Nessuna credenziale arriva
// dall'app o dalle email: password Gmail, chiave CRM e database restano qui.

export type ConfigCasella = { indirizzo: string; password: string | null; nome: string };

function env(n: string, def?: string): string | undefined {
  const v = process.env[n];
  return v != null && v.trim() !== "" ? v.trim() : def;
}

/** Password per le app di Google: 16 lettere, spesso copiate a gruppi con spazi o tra virgolette. */
function passwordApp(n: string): string | null {
  const v = env(n);
  if (!v) return null;
  return v.replace(/^["'\u201c\u201d]+|["'\u201c\u201d]+$/g, "").replace(/[\s\u00a0-]+/g, "");
}

/** Forma attesa di una password per le app (senza mai mostrarne il valore). */
export function formaPasswordApp(p: string | null): "ok" | "assente" | "sospetta" {
  if (!p) return "assente";
  return /^[a-z]{16}$/i.test(p) ? "ok" : "sospetta";
}

export const config = {
  porta: Number(env("PORT", "8080")),
  databaseUrl: env("DATABASE_URL") ?? "",
  /** CRM (Supabase o, in prova, il CRM dimostrativo su Railway). */
  crmUrl: (env("CRM_URL") ?? "").replace(/\/+$/, ""),
  crmAnonKey: env("CRM_ANON_KEY") ?? "",
  /** Origini dell'app autorizzate a chiamare le API (CORS). */
  origini: (env("APP_ORIGINS") ?? "").split(",").map((s) => s.trim()).filter(Boolean),
  intervalloMinuti: Number(env("INTERVALLO_MINUTI", "5")),
  cartella: env("GMAIL_CARTELLA", "INBOX")!,
  caselle: [
    { indirizzo: "tommasosalti@gmail.com", password: passwordApp("GMAIL_APP_PASSWORD_TOMMASO"), nome: "Tommaso" },
    { indirizzo: "agenziamazzigroup@gmail.com", password: passwordApp("GMAIL_APP_PASSWORD_AGENZIA"), nome: "Agenzia" },
  ] satisfies ConfigCasella[],
  /** Ambiente dimostrativo: abilita campioni, prova e riavvio simulato. */
  demo: env("AGENTE_DEMO") === "1",
  /** AI facoltativa per i casi ambigui: si attiva solo con la chiave sul server. */
  ai: {
    chiave: env("ANTHROPIC_API_KEY") ?? null,
    modello: env("AGENTE_AI_MODELLO", "claude-opus-5-5")!,
    /** Tetto di chiamate al giorno (le rielaborazioni riusano la risposta salvata). */
    maxGiorno: Number(env("AGENTE_AI_MAX_GIORNO", "200")),
  },
  maxTentativi: 6,
  leaseSecondi: 120,
};

export const CASELLE = config.caselle.map((c) => c.indirizzo);
