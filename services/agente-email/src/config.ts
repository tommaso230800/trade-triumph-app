// Configurazione dal server (variabili Railway). Nessuna credenziale arriva
// dall'app o dalle email: password Gmail, chiave CRM e database restano qui.

export type ConfigCasella = { indirizzo: string; password: string | null; nome: string };

function env(n: string, def?: string): string | undefined {
  const v = process.env[n];
  return v != null && v.trim() !== "" ? v.trim() : def;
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
    { indirizzo: "tommasosalti@gmail.com", password: env("GMAIL_APP_PASSWORD_TOMMASO") ?? null, nome: "Tommaso" },
    { indirizzo: "agenziamazzigroup@gmail.com", password: env("GMAIL_APP_PASSWORD_AGENZIA") ?? null, nome: "Agenzia" },
  ] satisfies ConfigCasella[],
  /** Ambiente dimostrativo: abilita campioni, prova e riavvio simulato. */
  demo: env("AGENTE_DEMO") === "1",
  maxTentativi: 6,
  leaseSecondi: 120,
};

export const CASELLE = config.caselle.map((c) => c.indirizzo);
