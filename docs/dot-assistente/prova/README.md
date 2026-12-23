# Prove di DOT in locale

Funzioni server, database e worker veri; AI, Gmail e servizio mail simulati. Mai contro la produzione.

1. Database e gateway locali (`services/crm-demo`) su 55432 e 54321.
2. `ASSISTENTE_MAX_GIORNO=5000 node docs/dot-assistente/prova/banco.mjs`
3. `node docs/dot-assistente/prova/scenari.mjs` (`LUNGHE=1` aggiunge il timeout reale dell'AI: circa un minuto).
4. Automazioni del worker:
   `DATABASE_URL=… CRM_DB=… CRM_URL=http://127.0.0.1:54321 CRM_ANON_KEY=demo-anon AGENTE_DEMO=1 node --experimental-strip-types docs/dot-assistente/prova/automazioni.ts`
5. Regole del database: `psql … -v a=<uid> -v b=<uid> -f docs/dot-assistente/verifica-0062.sql` (tutto in una transazione annullata).

Per l'app: Vite con `VITE_SUPABASE_URL=http://127.0.0.1:54322` e `VITE_AGENTE_EMAIL_URL=http://127.0.0.1:54400`.
