# CRM AMG · Controlli prima della pubblicazione

La base del confronto è il commit 330253f. Le fasi 5, 6, 8 e 9 non introducono migrazioni, permessi, credenziali o modifiche al worker. Le verifiche descritte qui sono locali.

## Risultati

| Passaggio | Test superati | Build e TypeScript |
| --- | ---: | --- |
| 5 · KPI | 626 | OK |
| 6 · Mail e documenti | 630 | OK |
| 8 · Avvio e PWA | 630 | OK |
| 9 · Controlli finali | 644 | OK |

Su Chromium con servizi simulati sono state aperte 23 schermate alle larghezze di 320, 390 e 1280 px. Nelle 69 viste iniziali la larghezza della pagina coincide con quella dello schermo. I pulsanti e le schede misurati nell’area principale raggiungono 44 px su entrambi gli assi. I dati vuoti non coprono tutte le righe con contenuti reali o tutte le finestre modali.

Il JavaScript iniziale di Accesso nella build locale passa da circa 2,31 MB a 613 kB prima della compressione. Vite segnala ancora file oltre 500 kB, compresi il sigillo 3D e il worker PDF. La nuova versione scarta la vecchia cache delle letture. Aprire il CRM online la prima volta.

## Come ripetere i controlli

Eseguire con le dipendenze del progetto e con i servizi isolati.

```sh
npm run build
npx tsc --noEmit -p tsconfig.app.json
npm test
npm test -- src/lib/ordiniContabili.test.ts src/lib/controlliProvvigioni.test.ts src/lib/dataPanelMetrics.test.ts
```

Gli ultimi 18 controlli sono passati anche sulla base iniziale, compresa la verifica al centesimo su 1.800 ordini in memoria. I totali del gestionale in produzione richiedono un confronto in sola lettura a parità di date, cliente e azienda.

1. In KPI cambiare mese e anno, espandere la mappa dei riordini e cercare un cliente oltre i primi cinque. Controllare i periodi senza dati e il pulsante Riprova in assenza del servizio.
2. In Mail passare da Oggi a Conferme, Solleciti e Tutte. Provare una ricerca e le date invertite. Il riepilogo Oggi ignora i filtri. Controllare l'elenco vuoto, il caricamento e il servizio irraggiungibile.
3. Aprire una conferma esistente senza inviare o abbinare nulla. Verificare che un candidato non collegato resti da abbinare e che un PDF senza imponibile mostri N/D. La vista usa i dati già restituiti dall'agente. DOT può cercare anche ordini nel CRM quando mancano candidati. La ricerca nelle schede cliente e azienda riguarda i documenti caricati, con la possibilità di caricarne altri.
4. Provare DOT nella barra superiore e su /assistente. In Impostazioni e Diagnostica verificare che una risposta incompleta del servizio lasci utilizzabile il resto della schermata.
5. In Intelligenza, Provvigioni e Notifiche verificare le schede a più righe. Aprire e chiudere il pannello della Mappa. Su iPhone fisico verificare tastiera, zoom, modalità installata, apertura online e avviso offline.

## Lovable

Controllare che l’anteprima sia allineata a main. Per la parte server di DOT, verificare la versione di assistente-amg insieme alla cartella condivisa _shared. Le configurazioni precedenti delle funzioni, dell’agente email e degli aggiornamenti 0061 e 0062 vanno verificate separatamente, senza eseguire SQL sulla sola base di questo documento. Vedere anche docs/dot-assistente. La sincronizzazione GitHub e la pubblicazione su Lovable sono passaggi distinti.

Se serve un ripristino, annullare via PR solo i merge necessari in ordine inverso e rieseguire i controlli prima della pubblicazione. Non ripristinare il database.
