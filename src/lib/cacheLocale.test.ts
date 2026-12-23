import { describe, expect, it } from "vitest";
import { consentiCacheLocale } from "./cacheLocale";

describe("Persistenza PWA", () => {
  it.each([
    "agente-email", "assistente", "documenti-email-scheda", "fonti-email", "promemoria",
    "notifiche", "posta_lavoro", "chat_cliente", "stati-email-ordini", "ordini_conferme",
    "notifiche_diagnostica", "error-log", "backend-health",
  ])("non scrive su disco le risposte di %s", chiave => {
    expect(consentiCacheLocale([chiave, "dettaglio", "id"])).toBe(false);
  });
  it("mantiene la cache degli elenchi operativi", () => {
    expect(consentiCacheLocale(["ordini", { pagina: 2 }])).toBe(true);
    expect(consentiCacheLocale(["clienti"])).toBe(true);
  });
});
