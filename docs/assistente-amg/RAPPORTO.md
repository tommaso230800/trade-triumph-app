# Assistente AMG — rapporto di implementazione e collaudo

Data: 20 dicembre 2026 · ramo `claude/bold-cannon-oilsko`

## Cosa fa

- **Pulsante ✦ in alto su ogni pagina** (accanto alla campanella): apre il pannello senza lasciare la pagina. Pagina dedicata `/assistente` (`?vista=attivita` apre "Da fare", è il link della notifica del mattino).
- **Chat con cronologia** salvata sul server (conversazioni personali). Ci sono la dettatura vocale (Web Speech, `it-IT`; dove manca si usa il microfono della tastiera) e le fonti cliccabili sotto ogni risposta.
- **Consultazione in sola lettura** con il token dell'utente:
  - clienti, aziende, ordini e righe con conferme, prezzi storici, agenda, scadenziario, provvigioni previste, canvass, catalogo;
  - mail di lavoro: ricerca per mittente, destinatario, oggetto, contenuto, data, cliente e mandante; lettura completa con allegati PDF/Excel/testo.
- **Azioni proposte** come schede da confermare: promemoria, email (nuova, risposta nel thread originale, inoltro con allegati, A/Cc), memoria, abbinamento della conferma all'ordine.
  - **"Va bene, inviala"** invia davvero, ma solo se la frase è un'approvazione esplicita (verbo d'invio, nessuna negazione o condizione) e la bozza è l'ultima mostrata.
- **Sezione "Da fare"**: promemoria di oggi, mail a cui rispondere, mail importanti, ordini con differenze, conferme da abbinare, mail da controllare, pagamenti scaduti. Ogni voce porta alla pagina dove si agisce oppure chiede all'assistente ("Rispondi", "Riassumi", "Abbina").
- **Riepilogo del mattino**: una notifica push al giorno dalle 08:00 (Europe/Rome), solo se c'è qualcosa da fare e con i numeri reali.
- **15 categorie per le mail**; una mail può averne più d'una. Ci sono anche "da rispondere" e la ricerca nel testo.

## Sicurezza e affidabilità

| Regola | Come è garantita |
|---|---|
| Il modello non scrive mai | Strumenti fissi di sola lettura, nessun SQL. Le scritture partono dall'app dopo un tocco o un'approvazione esplicita. |
| Nessun doppione | `assistente_azioni.id` fa da chiave: promemoria e memoria hanno id = id della proposta. L'id dell'email si salva **prima** di chiamare il server. |
| "Fatto" solo se confermato | L'email risulta "eseguita" solo con l'id di Gmail. Rete persa o Gmail 5xx danno "Esito da verificare", senza nuovi invii automatici. |
| Destinatari | Solo contatti del CRM (rubrica aziende, email di clienti e aziende, destinatari ordini) o indirizzi della mail originale. Gli altri indirizzi vengono rifiutati con l'elenco da salvare. |
| Casella | Solo la casella personale. Quella dell'agenzia è spenta come richiesto; si accende con `ASSISTENTE_CASELLA_AGENZIA=1`. |
| Istruzioni dentro le mail | Il testo di mail e allegati arriva al modello come dato racchiuso e non affidabile. Le regole del sistema vietano di eseguirlo. |
| Privacy | Conversazioni, memoria e azioni sono solo dell'utente (RLS sulle proprie righe più trigger proprietario). Non entrano nella cache salvata sul dispositivo. Le mail personali e pubblicitarie non vengono mai lette. |
| Costi AI | Massimo 150 risposte al giorno per utente (`ASSISTENTE_MAX_GIORNO`), massimo 7 giri di strumenti per risposta. Una richiesta ripetuta con lo stesso id non si ripaga. |
| Conferme d'ordine | **Cambio di comportamento richiesto:** un ordine con differenze non risolte non viene più segnato come verificato dall'agente email. Prima sì. |

## Prove eseguite (misurate)

- **Test automatici**: 556/556 superati.
  - Assistente: 30 test (approvazione, ultima bozza, id d'invio, validazione delle proposte, ora legale e solare, MIME, iniezione di intestazioni).
  - Agente email: 93 test (etichette, da rispondere, riepilogo, conferma con differenze non verificata).
- Typecheck app, worker e funzioni server: nessun errore. `npm run build` riuscito. ESLint pulito sui file nuovi.
- **Funzione di invio reale**, eseguita con Node sul database demo con Gmail e il servizio mail simulati:
  - risposta a Elena nel thread (`threadId`, `In-Reply-To`, `References`, Cc, allegato);
  - doppio tocco: 1 solo invio;
  - destinatario sconosciuto: 422, nessun invio;
  - senza accesso: 401;
  - casella agenzia: 403;
  - Gmail 500: "incerta", e il nuovo tentativo con lo stesso id non reinvia;
  - un collega non può usare l'invio di un altro;
  - "a capo" nell'oggetto ripuliti.
- **Browser** (Playwright, DB demo, invio reale, modello simulato):
  - promemoria con doppio tocco: 1 riga, alle 16:00 ora italiana;
  - "Va bene, inviala": inviata;
  - rete caduta durante l'invio: "Controlla esito" la dà come inviata, con 1 solo invio;
  - "prima correggi il tono e poi inviala": nessun invio;
  - "Da fare": mostra le mail a cui rispondere;
  - 2 invii Gmail in totale, come atteso;
  - nessuno scorrimento orizzontale a 320, 375, 430, 820 e 1440 px;
  - provati tutti e 5 i design.
- **Notifica del mattino (SQL)**: la prima volta "inviata", la seconda "gia_inviata". Eventi diversi, link esterni e token errato vengono rifiutati.
- **RLS**: un collega vede 0 conversazioni e 0 azioni dell'altro. Il testo dei messaggi e i dati delle azioni non sono modificabili.

## Non provato qui (serve il tuo ambiente)

- Il modello vero (gateway Lovable AI) e Gmail vero: qui sono simulati. Il primo invio reale va fatto **a te stesso o a un contatto di prova**.
- iPhone e iPad fisici: notifica ad app chiusa (serve l'app installata come PWA con le notifiche attive) e dettatura in Safari.

## Da fare per andare in produzione

1. **Lovable**: applicare la migrazione `0059_assistente_amg` (solo aggiunte), pubblicare le funzioni `assistente-amg` e `assistente-email`, poi Publish.
   - Variabili facoltative: `AGENTE_EMAIL_URL` (in mancanza vale l'indirizzo di produzione), `ASSISTENTE_MAX_GIORNO`.
2. **Railway `agente-email`**: il servizio **oggi non ha un deployment attivo** (l'ultimo, cf3851e, risulta rimosso dal 16/12; il dominio risponde "Application not found"). Un push su questo ramo lo ricostruisce e lo riavvia con il nuovo codice.
   - Variabili facoltative: `RIEPILOGO_ORA` (predefinita 08:00) e `RIEPILOGO_DISATTIVO=1`.
3. **Rollback**:
   - Railway: deployment `88d879df-d4b0-4579-a395-888730bec857` (commit cf3851e, "canRollback": true), oppure rimuovere il nuovo deployment.
   - Database: lo SQL di rimozione è in testa a `0059_assistente_amg.sql`; tocca solo le tabelle `assistente_*` e la funzione `agente_email_notifica`.
   - Le colonne aggiunte nello schema `agente` sono facoltative e restano innocue.

## Limiti noti

- La ricerca mail copre solo le mail di lavoro lette dall'agente email: niente mail personali, niente cartella Inviati, ultime mail conservate dal servizio.
- "Da rispondere" è una stima (richieste nel testo, esclusi mittenti automatici). La regola si può tarare.
- Le provvigioni sono quelle **previste** dagli ordini, non gli incassi.
- La memoria dell'assistente contiene solo ciò che tu confermi; non diventa mai un dato del CRM.
