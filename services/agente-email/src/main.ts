// Avvio: schema del database, API e ciclo ogni N minuti (controllato ogni 30
// secondi rispetto a "prossima_esecuzione" di ciascuna casella). Funziona con
// l'app chiusa: Railway tiene il processo attivo e lo riavvia se si ferma.

import { config } from "./config.ts";
import { preparaDb, sql } from "./db.ts";
import { avviaApi } from "./api.ts";
import { giro } from "./motore.ts";

if (!config.databaseUrl) {
  console.error("DATABASE_URL mancante");
  process.exit(1);
}

await preparaDb();
const server = avviaApi();

const ciclo = () => giro().catch((e) => console.error(new Date().toISOString(), "giro", (e as Error).message));
void ciclo();
const timer = setInterval(ciclo, 30_000);

async function chiudi() {
  clearInterval(timer);
  server.close();
  await sql.end({ timeout: 10 });
  process.exit(0);
}
process.on("SIGTERM", chiudi);
process.on("SIGINT", chiudi);
