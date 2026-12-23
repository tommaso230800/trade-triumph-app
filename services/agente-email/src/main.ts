// Avvio: schema del database, API e ciclo ogni N minuti (controllato ogni 30
// secondi rispetto a "prossima_esecuzione" di ciascuna casella). Funziona con
// l'app chiusa: Railway tiene il processo attivo e lo riavvia se si ferma.

import { config } from "./config.ts";
import { preparaDb, sql } from "./db.ts";
import { avviaApi } from "./api.ts";
import { ambiente, giro } from "./motore.ts";
import { eseguiAutomazioni, forseRiepilogo, riempiTestiRicerca } from "./assistente.ts";
import { provaAccesso } from "./sorgenti/imap.ts";
import { diagnosi, rielabora, ripristina } from "./diagnosi.ts";

if (!config.databaseUrl) {
  console.error("DATABASE_URL mancante");
  process.exit(1);
}

await preparaDb();
const server = avviaApi();

// All'avvio: verifica che Gmail accetti le password configurate (solo login, nessuna lettura).
for (const c of config.caselle.filter((x) => x.password)) {
  void provaAccesso(c).then((r) => console.log(new Date().toISOString(), `accesso Gmail ${c.indirizzo}:`, r.ok ? "ok" : r.motivo));
}

// Diagnosi in sola lettura (solo con DIAGNOSI_CERCA impostata): scrive nel log, non tocca dati.
if (process.env.DIAGNOSI_CERCA) void diagnosi(process.env.DIAGNOSI_CERCA).catch((e) => console.error("[diagnosi]", (e as Error).message));
// Rimette in coda i messaggi indicati (DIAGNOSI_RIELABORA="1,4"), come "Riprova" nell'app.
// Rimette da applicare azioni archiviate per errore (RIPRISTINA_AZIONI = chiavi).
if (process.env.RIPRISTINA_AZIONI) await ripristina(process.env.RIPRISTINA_AZIONI).catch((e) => console.error("[diagnosi]", (e as Error).message));
if (process.env.DIAGNOSI_RIELABORA) await rielabora(process.env.DIAGNOSI_RIELABORA).catch((e) => console.error("[diagnosi]", (e as Error).message));

const ciclo = () =>
  giro()
    .catch((e) => console.error(new Date().toISOString(), "giro", (e as Error).message))
    // Assistente AMG: testo cercabile per le mail già lette e riepilogo del mattino (una volta al giorno).
    .then(() => riempiTestiRicerca())
    .then(async () => {
      const amb = await ambiente();
      // Con la 0062 le automazioni stanno nel database; senza, resta il riepilogo di prima.
      if (amb && !(await eseguiAutomazioni(amb))) {
        const esito = await forseRiepilogo(amb);
        if (esito) console.log(new Date().toISOString(), "riepilogo assistente:", esito);
      }
    })
    .catch((e) => console.error(new Date().toISOString(), "assistente", (e as Error).message));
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
