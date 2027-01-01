// La persistenza delle letture dura 24 ore. Messaggi e attività personali
// devono restare nella sola cache in memoria anche dopo aver aperto un allegato.
const soloInMemoria = new Set([
  "promemoria", "notifiche", "posta_lavoro", "chat_cliente", "assistente",
  "agente-email", "documenti-email-scheda", "fonti-email", "stati-email-ordini",
  "ordini_conferme", "notifiche_diagnostica", "error-log", "backend-health",
  // Dati letti dal file degli import: clienti e importi solo in memoria.
  "import-ordini-zuegg", "import-prodotti-zuegg", "import-ordini-ricola",
]);

export function consentiCacheLocale(chiave: readonly unknown[]) {
  if (chiave[0] === "ordini" && ["lavoro-righe","registro"].includes(String(chiave[1]))) return false;
  return typeof chiave[0] === "string" && !soloInMemoria.has(chiave[0]);
}
