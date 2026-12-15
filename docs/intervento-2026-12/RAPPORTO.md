# CRM AMG · Intervento funzionale e verifica dell'app — rapporto

Ramo `claude/bold-cannon-oilsko`, partito da `main` 27de347. **Tutto quello che segue è corretto nel codice e provato in locale. Niente è ancora attivo in produzione**: servono merge su `main`, applicazione delle migrazioni 0056–0058 da Lovable e Publish → Update (vedi «Rilascio»).

Ambiente di prova: Postgres locale con lo schema reale e i dati dimostrativi, gateway CRM locale, app Vite. Dati QA isolati (1.203 clienti finti, ordini e documenti con ID `99999999-…`), **cancellati a fine prova**. Nessuna email, nessun ordine e nessuna notifica reale inviati. Nessun dato storico cancellato.

**Prove su dispositivi: tutte simulate.** Ho usato Chromium (Playwright) con emulazione touch e una tastiera simulata (riduzione di `visualViewport` più una sovrapposizione grigia). **Nessuna prova su iPhone, iPad o Safari reali**: va fatta da te (vedi «Rilascio», punto 7).

## Controlli prima / dopo

| Controllo | Prima | Dopo |
|---|---|---|
| Test automatici (vitest) | 58 file, 508 prove ok | 60 file, 518 prove ok |
| Build | ok | ok |
| TypeScript app | 11 errori, tutti già presenti (`@lovable.dev/mcp-js` mancante) | gli stessi 11 |
| ESLint | 449 problemi (405 errori) | 424 problemi (379 errori). Nessuno nuovo: quelli rimasti nei file toccati sono `any` già presenti |
| Typecheck agente email | ok | ok |

## Tabella degli interventi

| Area | Problema | Gravità | Conseguenza | Intervento | Prova | Esito |
|---|---|---|---|---|---|---|
| Ricerca ordini | Su iPhone con la tastiera aperta, l'elenco Azienda si apriva **sopra** il campo | Alta | Campo coperto, scelta difficile | Nuova modalità `inline` di SearchableSelect: il pannello sta nel modulo, sotto il campo. Gli altri menu non cambiano | Matrice 24 casi (4 campi × 6 dispositivi); prima/dopo in `prima-*` / `dopo-*` | corretto e ritestato |
| Ricerca ordini | L'elenco Cliente finiva dietro la tastiera e i pulsanti | Alta | Ultime voci irraggiungibili | Usa `visualViewport`: porta il campo in cima all'area visibile, aggiunge spazio in fondo e ricalcola a rotazione e ridimensionamento | Matrice: l'ultima voce è raggiungibile in 24/24 casi | corretto e ritestato |
| Ricerca ordini | iPhone SE e iPhone in orizzontale con la tastiera: spazio insufficiente | Media | Elenco di 1 voce o campo nascosto | Modalità compatta (altezza visibile < 480 px): titolo e piede della finestra si nascondono finché la ricerca è aperta; sotto 320 px sale in cima la casella di ricerca | `matrice-iphone-se.png`, `matrice-iphone-orizzontale.png` | corretto e ritestato |
| Ricerca ordini | In Modifica ordine, Cliente e Azienda erano menu semplici senza ricerca | Media | Lento con molti clienti | Stessa ricerca inline del Nuovo ordine | Matrice, campi `modifica-*` | corretto e ritestato |
| Ricerca ordini | Clienti e aziende letti al massimo a 1.000 righe | Alta | Clienti oltre il 1.000° non selezionabili | Lettura a pagine (`leggiTutto`) | 1.224 clienti; «Zeta Ultimo Bar» trovato | corretto e ritestato |
| Ricerca ordini | Aziende nel cestino proposte nel menu | Media | Ordini su un'azienda eliminata | Escluse. Il nome storico già sull'ordine resta visibile | Codice e test della ricerca | corretto e ritestato |
| Ricerca ordini | Ricerca sensibile ad accenti e punteggiatura, senza alias, città né P.IVA; omonimi indistinguibili | Media | Clienti non trovati o scelti male | Testo normalizzato; ordine: esatti, poi «inizia con», poi resto; più parole in qualsiasi ordine; alias verificati; dettaglio città · P.IVA per gli omonimi; salvataggio per ID | 8 test (`ricercaAnagrafica.test.ts`) | corretto e ritestato |
| Ricerca ordini | Tastiera e lettori di schermo | Media | Accessibilità | Frecce, Invio, Esc (chiude solo il pannello), un solo pannello aperto, `aria-expanded` / `controls`, nessun invio accidentale | Matrice: Invio sceglie e non avanza, Esc, riapertura azzera la ricerca, tocco fuori mantiene il valore | corretto e ritestato |
| Nuovo ordine | Cambiando fornitore con righe già inserite, le righe sparivano senza avviso | Alta | Lavoro perso | Conferma «Cambiare fornitore?» | Prova nel browser | corretto e ritestato |
| Modifica ordine | Pezzi per cartone presi dal catalogo attuale, non dalla riga | Alta | Cambiando solo il cliente, pezzi e totale venivano ricalcolati | Si usa il valore salvato sulla riga; il catalogo serve solo se manca, con avviso | 2 cartoni × 6 a 2 €, catalogo portato a 12, cambio cliente → 12 pz e 24 €, anche riaprendo e nella proforma (`proforma-12pz-24euro.png`) | corretto e ritestato |
| Modifica ordine | Omaggi con subtotale diverso da zero | Alta | Totale gonfiato | Omaggio = 0; accisa separata | Test unitari | corretto e ritestato |
| Modifica ordine | Ordine storico senza righe salvato con totale 0 | Critica | Fatturato storico azzerato | Senza righe o con righe invariate il totale non si riscrive (anche lato database) | Test unitari e SQL | corretto e ritestato |
| Modifica ordine | Ogni salvataggio riscriveva tutte le righe, con scritture in sequenza non atomiche | Alta | Ordini a metà se la rete cade | Migrazione 0056 `salva_modifica_ordine`: un'unica transazione, salva solo ciò che è cambiato, ID operazione contro il doppio tocco e i nuovi tentativi | Rete interrotta: dati tenuti, DB invariato, «Riprova» salva una volta. Triplo tocco: 1 operazione | corretto e ritestato |
| Modifica ordine | Nessun controllo di concorrenza | Alta | Si sovrascrive il lavoro di un collega | Controllo di versione: in caso di conflitto non scrive nulla e mostra «Ricarica ordine» | Modifica SQL di un «collega»: la sua nota resta | corretto e ritestato |
| Modifica ordine | Cambiando azienda, i prodotti dell'altra azienda restavano | Alta | Ordine incoerente | Pannello «prodotti non compatibili» con Sostituisci o Togli; salvataggio bloccato finché non si risolve | Azienda Polara → pannello e salvataggio bloccato; Togli + Annulla → DB invariato | corretto e ritestato |
| Modifica ordine | «Salva come prezzo cliente» scriveva subito, anche se poi si premeva Annulla | Media | Listino cliente cambiato senza salvare l'ordine | Il prezzo si scrive solo dopo un salvataggio riuscito | Verificato leggendo il codice; prova automatica non eseguita | da verificare |
| Modifica ordine | Due conferme per ogni salvataggio; modulo azzerato in background | Bassa | Confusione, campi persi | Una conferma; inizializzazione una sola volta per apertura; salvataggio bloccato mentre le righe caricano o hanno dato errore | Prova nel browser | corretto e ritestato |
| Modifica ordine | Cambio cliente o azienda con documenti email collegati | Media | Documenti originali in conflitto | Avviso «fonti da verificare» dopo il salvataggio; i PDF già inviati non vengono toccati | SQL | corretto e ritestato |
| Dashboard | La proforma aperta dalla Dashboard usava i pezzi per cartone del catalogo | Media | Proforma diversa dall'ordine | Valore della riga, catalogo come ripiego | Codice; proforma da Ordini provata, da Dashboard non provata nel browser | da verificare |
| Statistiche | `metricsEngine` e `dataPanelMetrics` contano i pezzi con i pezzi per cartone del catalogo | Media | Pezzi venduti storici cambiano se cambia il catalogo (il fatturato no: usa `ordini.totale`) | **Non modificato**: è un calcolo (vincolo CLAUDE.md) | — | da verificare (serve la tua decisione) |
| OneDrive | Pannello, esploratore, sincronizzazione e funzione `onedrive-sync` attivi | Alta | Chiamate a Microsoft, coda e AI su file OneDrive | Tolti interfaccia, hook e funzione dal codice; ricerca globale e analisi documenti senza OneDrive | 31 pagine × 2 dispositivi: **0 richieste OneDrive**; Impostazioni senza OneDrive | corretto e ritestato |
| OneDrive | Lavoro lato server (pianificazioni, coda, ritentativi) | Alta | Chiamate anche senza interfaccia | Migrazione 0057: sincronizzazione sospesa, eventuali pianificazioni pg_cron tolte, coda annullata, con copia per il ripristino. Nessun dato cancellato | In locale: applicazione, riapplicazione senza effetti, ripristino | corretto e ritestato (produzione: da verificare) |
| OneDrive | Funzione `onedrive-sync` ancora pubblicata su Supabase | Media | Resta chiamabile | Tolta dal repository; non ho accesso per cancellare la versione pubblicata | — | bloccato (passo manuale, «Rilascio» punto 4) |
| OneDrive | Allegati email esistenti solo su OneDrive? | Alta | Allegati persi | Le 4 vie email (agente su Railway, posta-lavoro, inbound-email, sync-email-orders) salvano una copia propria: nessuna dipende da OneDrive. Query di controllo in `docs/documenti-email-verifica.sql` | Codice; in locale 0 allegati solo-OneDrive | verificato (produzione: da verificare con la query) |
| OneDrive | Collegamento Microsoft condiviso con la posta | — | — | Non toccato | — | verificato |
| File | Archivio file generico in scheda cliente, azienda e Fiscalità | Media | Gestione file fuori ambito | Tolto. Restano proforma, report, loghi, foto prodotto, import strutturati e documenti dell'ordine | Giro di tutte le pagine | corretto e ritestato |
| Documenti da email | Nessuna sezione documenti email nelle schede | Alta | Conferme non trovabili da cliente e azienda | Sezione «Documenti da email». Migrazione 0058 `documenti_email_scheda`: filtra, include i collegamenti multi-azienda, deduplica per SHA-256 e pagina nel database. Mostra tipo, numero, data, cliente, mandante, ordine e stato; anteprima e download privati | Caso CC/Prince: stesso ID documento da CC, da Prince e dall'ordine (`documenti-*.png`) | corretto e ritestato |
| Documenti da email | Le correzioni manuali (sposta documento, abbinamento) non contavano per le schede | Alta | Documento sulla scheda sbagliata | Un documento collegato a un ordine segue cliente e mandante dell'ordine | Conferma spostata sull'ordine di un altro cliente: sparisce da Prince e compare sull'altro cliente | corretto e ritestato |
| Documenti da email | Ordine mancante | Media | — | Il documento compare sia nella scheda cliente sia in quella azienda con stato «Da abbinare» e collegamento a Mail. La coda Mail → Da abbinare esisteva già | SQL e browser | corretto e ritestato |
| Documenti da email | Alias Prince/PRINZ e CC/C&C Wine sui dati reali | Alta | — | Logica verificata con 3 test sull'agente | Test ok; **nessun accesso al database di produzione** | bloccato (query pronta) |
| Documenti da email | Simulazione sugli allegati storici | — | — | Script ripetibile e reversibile (sola lettura, poi correzione con copia, poi annullamento) | Locale: 8 corretti, 1 duplicato, 2 ambigui, 0 mancanti, 0 email solo-OneDrive; correzione → 0 ambigui; annullamento ripristina | verificato in locale, produzione bloccato |
| App intera | Giro di tutte le rotte di App.tsx su iPhone 375 e computer 1280 | — | — | Nessun errore e nessun elemento fuori dallo schermo. `/mappa` dà errori solo per l'ambiente (chiave Google e funzione mappe non disponibili in locale); `/proposte` reindirizza alla Home: era già disattivata | 62 aperture di pagina | verificato |
| Design | Parti nuove nei 5 design a 320 px | — | — | Solo token | `cinque-design-320px.png`; 0 px fuori schermo | verificato |

## File modificati

- **Nuovi**:
  - `src/components/ui/searchable-select-inline.tsx`
  - `src/hooks/useOpzioniAnagrafica.ts`
  - `src/lib/ricercaAnagrafica.ts` (con test)
  - `src/lib/modificaOrdine.ts` (con test)
  - `src/components/documenti/DocumentiEmail.tsx`
  - `drizzle/migrations/0056_salva_modifica_ordine.sql`, `0057_disattiva_onedrive.sql`, `0058_documenti_email_scheda.sql`
  - `docs/documenti-email-verifica.sql`
  - `services/agente-email/test/alias-cc-prince.test.ts`
- **Modificati**:
  - `src/components/ui/searchable-select.tsx`
  - `src/components/ordini/NuovoOrdineDialog.tsx`, `ModificaOrdineDialog.tsx`
  - `src/hooks/useClienti.tsx`, `useAziende.tsx`, `useOrdini.tsx`, `useOrdiniRighe.tsx`, `useDocumenti.tsx`
  - `src/components/documenti/FileArchive.tsx`, `src/components/layout/InternalSearch.tsx`
  - `src/pages/ClienteDettaglio.tsx`, `AziendaDettaglio.tsx`, `FiscalitaNetto.tsx`, `Impostazioni.tsx`, `Index.tsx`
  - `src/index.css`, `src/lib/classificaRiduzione.test.ts`
  - `supabase/functions/classify-document/index.ts`
  - `AGENTS.md`, `drizzle/migrations/meta/_journal.json`
- **Eliminati**:
  - `src/hooks/useOneDriveSync.ts`
  - `src/components/impostazioni/OneDrivePanel.tsx`
  - `src/components/documenti/OneDriveExplorer.tsx`, `DocumentiSection.tsx` (non usato)
  - `src/lib/onedrive/protocol.test.ts`
  - `supabase/functions/onedrive-sync/` (intera cartella)

Le migrazioni già applicate non sono state toccate.

## Rilascio

1. Unire il ramo su `main`, dopo la tua approvazione.
2. Lovable: sincronizzare e applicare le migrazioni **0056, 0057, 0058**.
3. Lovable: **Publish → Update**.
4. Lovable Cloud → Edge Functions: se `onedrive-sync` è ancora presente, eliminarla. **Non** revocare il collegamento Microsoft.
5. Editor SQL: eseguire la PARTE 1 di `docs/documenti-email-verifica.sql` e guardare i conteggi:
   - `email_solo_onedrive` deve essere 0;
   - con «ambigui» > 0, decidere se eseguire la PARTE 2.
6. Agente email su Railway: nessuna modifica da pubblicare (è stato aggiunto solo un test).
7. Prova su iPhone reale, Safari e app installata (PWA):
   - Nuovo ordine → Cliente con la tastiera aperta, scorrere fino all'ultima voce, ruotare;
   - Modifica ordine → Azienda;
   - scheda Prince → Documenti da email.

## Ripristino

- **App**: annullare il merge su `main`, poi Publish → Update. Se la migrazione 0056 manca, Modifica ordine torna da sola al salvataggio a passi, con il controllo di versione.
- **0058**: `DROP FUNCTION public.documenti_email_scheda(uuid, uuid, integer, integer); DROP INDEX public.documenti_customer_idx;`
- **0057**: SQL di ripristino nell'intestazione del file. Rimette lo stato della sincronizzazione, la coda e le pianificazioni salvate in `onedrive_dismissione`. Per riavere OneDrive serve anche ripubblicare `onedrive-sync` da una versione precedente.
- **0056**: `DROP FUNCTION public.salva_modifica_ordine(...)` e `DROP TABLE public.ordini_modifiche`. Farlo solo dopo aver annullato l'app.
- **Correzione documenti** (se eseguita): PARTE 3 di `docs/documenti-email-verifica.sql`.

## 5 miglioramenti consigliati (nessun redesign)

| # | Miglioramento | Beneficio | Sforzo |
|---|---|---|---|
| 1 | Pezzi per cartone della riga anche in `metricsEngine` e `dataPanelMetrics` | Pezzi venduti storici stabili quando cambia il catalogo | Basso (2 righe + test), ma cambia numeri visibili: serve la tua decisione |
| 2 | Rigenerare i tipi Supabase dopo le migrazioni 0056–0058 | Niente più conversioni forzate nel codice; errori trovati prima | Basso |
| 3 | Portare nel repository le prove Playwright di ricerca, modifica ordine e documenti, ed eseguirle a ogni modifica | Regressioni su iPhone trovate prima del rilascio | Medio |
| 4 | Dalla sezione «Documenti da email», abbinare con un tocco una conferma «Da abbinare» all'ordine proposto | Meno passaggi da Mail | Medio |
| 5 | Togliere `FileArchive` (oggi serve solo al modulo Proposte, disattivato) o sostituirlo con un selettore di immagini quando si riattiva Proposte | Meno codice di gestione file | Basso |
