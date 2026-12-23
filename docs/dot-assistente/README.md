# DOT · assistente personale (Fase 7)

## 1. Audit di partenza e scelte

| Esisteva già | Scelta |
|---|---|
| Assistente AMG (0059): chat, cronologia, memoria, bozze, promemoria, registro invii | **Esteso**: DOT è lo stesso assistente, stessa pagina `/assistente` e stesse funzioni `assistente-amg` / `assistente-email` |
| Worker `agente-email` su Railway: lettura Gmail, allegati, candidati delle conferme, riepilogo | **Riusato** per ricerca mail, allegati, abbinamenti e automazioni |
| Regole di fatturato, riordino, provvigioni | **Riusate**: il codice comune sta in `supabase/functions/_shared`, usato da app e server |
| Modulo Nuovo ordine, scheda cliente, notifiche push, conferma 3D | **Riusati** |

Hosting reale: database, accessi e funzioni server del CRM stanno su Lovable/Supabase; su Railway gira solo il worker mail (con il suo PostgreSQL). Nessuna nuova piattaforma, nessuna nuova dipendenza, nessun database vettoriale.

## 2. Servizi

```mermaid
flowchart LR
  App[App CRM<br/>pagina, pannello, impostazioni] -- "domanda + pagina aperta" --> Amg[assistente-amg<br/>orchestratore]
  Amg -- "NDJSON: passi, testo, esito" --> App
  Amg --> AI[Fornitore AI<br/>chiave solo sul server]
  Amg -- "token dell'utente, RLS" --> DB[(Database CRM)]
  Amg -- "token dell'utente" --> W[Worker agente-email<br/>Railway]
  W -- "sola lettura" --> G[Gmail]
  App -- "conferma dell'utente" --> Em[assistente-email]
  Em -- "invio confermato" --> G
  App -- "assistente_esegui" --> DB
  W -- "coda automazioni" --> DB
  DB -- "notifica" --> P[Push e centro notifiche]
```

## 3. Flusso operativo

```mermaid
flowchart TD
  D[Domanda] --> L{Accesso, permessi, budget}
  L -- no --> X[Risposta di rifiuto]
  L -- sì --> S[Strumenti di sola lettura per reparto]
  S --> V[Controllo: ogni importo deve comparire nei dati letti]
  V --> R[Risposta con fonti e grafici]
  R --> P{Azione proposta?}
  P -- "email, ordine, cliente, abbinamento" --> C[Card: decide sempre l'utente]
  P -- "nota o promemoria, modalità Automatica,<br/>permesso Automatico, nessun testo di terzi letto" --> E[Eseguita dal database]
  C --> E2[Registro: eseguita / errore / da verificare]
  E --> E2
```

Un solo modello, più reparti: ogni strumento appartiene a un reparto (Clienti, Ordini, Aziende, Analisi, Documenti, Email, Agenda, Memoria) e Verifica è un controllo deterministico, non un secondo modello. L'interfaccia mostra solo operazioni avvenute davvero.

## 4. Strumenti

30 strumenti di sola lettura, più `rispondi`:

- **Clienti**: cerca_clienti, scheda_cliente, chi_visitare
- **Ordini**: cerca_ordini, dettaglio_ordine, prezzi_storici, riordini
- **Aziende**: cerca_aziende, scheda_azienda, cerca_prodotti, canvass_attivi, promozioni_attive, vendite_prodotto, cerca_concorrenza
- **Analisi**: fatturato, clienti_in_calo, clienti_fermi, prodotti_venduti, provvigioni, quadro_giornata, scadenze
- **Agenda e memoria**: agenda, cerca_memoria
- **Documenti ed email**: cerca_documenti, leggi_documento, cerca_email, leggi_email, leggi_allegato, attivita_email, confronta_conferma

Azioni proponibili: email (nuova, risposta, inoltro), promemoria, promemoria fatto, appuntamento, nota cliente, memoria, dimentica, nuovo ordine (apre il modulo del CRM, che calcola prezzi e sconti), nuovo cliente (apre l'anagrafica compilata), abbinamento conferma. Non esiste SQL libero né uno strumento che modifichi ordini esistenti.

## 5. Conferme d'ordine

- **Corrispondenza verificata**: riferimento presente, un solo ordine compatibile, nessuna differenza; oppure già collegata e confrontata con il suo ordine, senza avvisi o differenze. In entrambi i casi servono una conferma identificata, righe leggibili e importi confrontabili.
- **Corrispondenza probabile da verificare**: più ordini, nessun riferimento, oppure differenze di quantità, prezzo o importo.
- **Nessuna corrispondenza**.

La categoria viene da regole verificabili (`assistenteConferme.ts`), mai dalla sicurezza del modello. DOT non cambia quantità, prezzi o condizioni.

## 6. Automazioni

Riepilogo giornaliero, mail senza risposta, conferme da verificare, clienti da ricontattare. Coda in `assistente_processi`: chiave unica per automazione e giorno, lease di 3 minuti, 5 tentativi con attesa crescente, recupero entro 6 ore, orari Europe/Rome, notifica creata nella stessa transazione della chiusura. Dopo un riavvio il lavoro riparte alla scadenza del lease. Senza la 0062 il worker usa il riepilogo di prima; il giorno del passaggio non ne manda due.

## 7. Sicurezza

- Letture con il token dell'utente: valgono le regole di accesso del CRM.
- Permessi controllati dal database, non solo dall'interfaccia. Email, ordini, clienti e abbinamenti non sono mai automatici.
- Testi di mail e allegati delimitati come dati. Se la risposta li ha letti, l'app avvisa e il database rifiuta ogni azione automatica.
- Destinatari delle email solo se noti al CRM, alla conversazione o scritti dall'utente.
- Invii con identificativo unico: tre richieste uguali, una sola email. Esito incerto = "Da verificare", senza reinvio.
- Registro delle azioni non cancellabile dall'utente; nessun testo di mail né segreto nei log.

## 8. Variabili (solo nomi)

Funzioni server su Lovable. `LOVABLE_API_KEY` e `AGENTE_EMAIL_URL` (se diverso dal predefinito) sono già in uso: **nessuna nuova variabile è obbligatoria**.

| Facoltativa | Uso |
|---|---|
| `ASSISTENTE_MODEL`, `ASSISTENTE_MODEL_DOCUMENTI`, `ASSISTENTE_MODEL_RISERVA` | modelli per compito e riserva |
| `ASSISTENTE_AI_URL`, `ASSISTENTE_AI_KEY` | altro fornitore compatibile |
| `ASSISTENTE_PREZZO_INGRESSO`, `ASSISTENTE_PREZZO_USCITA` | prezzo per milione di token: senza, il costo resta N/D se il fornitore non lo comunica |
| `ASSISTENTE_MAX_GIORNO` | tetto di risposte al giorno (150) |
| `ASSISTENTE_STREAMING=0` | disattiva la risposta in tempo reale |

Worker: nessuna nuova variabile.

## 9. Rilascio

1. Unire la PR in `main` e pubblicare da Lovable: applica la migrazione `0062` e aggiorna `assistente-amg` e `assistente-email`.
2. Portare `services/agente-email` sul ramo che Railway pubblica: attiva le automazioni.
3. Dal menu aprire DOT AMG o toccare il pulsante DOT accanto alle notifiche. In Impostazioni → Assistente · DOT AMG, scegliere modalità, permessi, orario del riepilogo.

L'ordine è libero: app, funzioni e worker funzionano anche se la 0062 non c'è ancora (senza le parti nuove).

## 10. Rollback

1. Interfaccia e funzioni: annullare il merge e ripubblicare. Le versioni precedenti ignorano le colonne nuove.
2. Worker: ripubblicare il deployment precedente da Railway.
3. Database: di norma non serve. Se necessario, lo script è in testa a `0062_dot_assistente.sql` (perde solo impostazioni, automazioni e registro di DOT). Provato in locale: rollback e nuova applicazione riusciti.

## 11. Limiti noti

- Le prove usano AI e Gmail simulate: qualità delle risposte e costi reali si misurano solo dopo la pubblicazione.
- La posta è quella già letta dal worker (casella personale); la casella dell'agenzia non è attiva.
- Una bozza resta nel CRM: non viene creata tra le bozze di Gmail.
- La voce usa il riconoscimento del browser, se disponibile.
- Allegati in chat: 3 per messaggio, 15 MB l'uno, 40.000 caratteri di testo.
- La Fase 6 (documenti ed email avanzati) può aggiungere strumenti in `assistente-amg` senza cambiare l'orchestratore.
