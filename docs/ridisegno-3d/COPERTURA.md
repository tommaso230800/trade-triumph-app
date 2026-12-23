# Ridisegno completo e 3D · matrice di copertura

Aggiornata il 23 dicembre 2026. Stati: **Fatto oggi** (modificato e provato in questa sessione),
**Fasi 1–9** (già ridisegnato nelle fasi precedenti, vedi `docs/verifica-rilascio-amg.md`; non riaperto oggi),
**Da fare** (richiesto dal documento, non ancora realizzato).

## Viste

| Vista | Percorso | Stato | Note |
| --- | --- | --- | --- |
| Accesso, recupero password | /auth, /reset-password | Fasi 1–9 | |
| Home | / | Fasi 1–9 · **fatto oggi** | "Da gestire" mostra "Conferme da verificare" quando ce ne sono e apre la Mail già filtrata |
| Ordini (elenco, filtri, bozze, azioni multiple) | /ordini | Fasi 1–9 | Stati email ora attivi (aggiornamento 0061 applicato) |
| Nuovo ordine | /ordini (finestra) | **Fatto oggi** | "Vedi pallet" su ogni riga |
| Modifica ordine | /ordini (finestra) | **Fatto oggi** | "Vedi pallet"; strati e cartoni per strato dal catalogo attuale (la riga non li registra) |
| Dettaglio ordine | /ordini (finestra da notifica) | **Fatto oggi** | Sezione "Righe e pallet": righe in sola lettura e "Vedi pallet" per prodotto (venduti + omaggi), nessuna proposta di aggiunta; strati dal catalogo attuale |
| Import PDF/Excel, stand-by, stralcio, conferma, proforma, invio | /ordini (finestre) | Fasi 1–9 | |
| Aziende, scheda azienda (tutte le schede) | /aziende, /aziende/:id | Fasi 1–9 · **Prodotti: fatto oggi** | "Esplora" su ogni prodotto (menu ⋯ su telefono, icona cubo su computer): Pezzo, Cartone, Pallet, Confronta |
| Clienti, scheda cliente, consorzio | /clienti, /clienti/:id, /clienti/consorzio/:slug | Fasi 1–9 | |
| Mail, Agente Email, conferme | /mail, /posta, /impostazioni/agente-email | Fasi 1–9 | |
| DOT, Assistente, Conversazioni | /assistente, /conversazioni, /conversazioni/:clienteId | Fasi 1–9 | Tabelle DOT ora presenti (aggiornamento 0062 applicato); chat non provata oggi |
| AI commerciale, Intelligenza commerciale | /ai-commerciale, /intelligenza-commerciale | Fasi 1–9 | |
| Analytics, dettaglio azienda, Statistiche prodotti, KPI | /analytics, /analytics/azienda/:id, /statistiche, /kpi | Fasi 1–9 · **collegamenti: fatto oggi** | Card azienda → Analytics dell'azienda; card prodotto → Statistiche prodotti con stesso periodo; "Chi lo compra" → Ordini del cliente; la scheda aperta resta nell'indirizzo |
| Provvigioni, Pannello dati, Fiscalità | /provvigioni, /pannello-dati, /fiscalita, /fiscalita-netto, /netto | Fasi 1–9 | |
| Canvass, Riordino, Promemoria, Prepara visita | /canvass, /riordino, /promemoria, /prepara-visita | Fasi 1–9 · **Canvass e Prepara visita: fatto oggi** | Canvass: "Esplora" accanto a ogni prodotto nella scelta della promozione. Prepara visita: "Presentazione prodotti" (vetrina a tutto schermo, prezzi nascosti di default, Interessa, 3D/confronto, Porta nell’ordine) |
| Mappa clienti e giro visite | /mappa | **Fatto oggi, non visto in funzione** | Tappe numerate e toccabili, tappa selezionata evidenziata, pulsanti su/giù, giro conservato al ritorno, km su strada / in linea d’aria, ritorno 3D → 2D con zoom e stile di prima. Google Maps non si carica nell'ambiente di prova: da provare sul sito pubblicato |
| Documenti, Proposte | /file-documenti, /proposte | Fasi 1–9 | |
| Notifiche, Problematiche, Diagnostica | /notifiche, /impostazioni/problematiche, /diagnostica | Fasi 1–9 | |
| Impostazioni | /impostazioni | **Fatto oggi** | "Modelli 3D e animazioni": Automatico / Solo su richiesta / Disattivato e interruttore "Riduci animazioni" (per dispositivo) |
| Pagina non trovata, errori | * | Fasi 1–9 | |

## Modelli 3D disponibili

| Modello | Dove si apre | Tipo |
| --- | --- | --- |
| Sigillo di conferma | Dopo creazione ordine, cliente, invio email | Già presente |
| Pallet (pedana, cartoni, strati) | Nuovo ordine e Modifica ordine → riga → "Vedi pallet" | Geometria parametrica originale, **schema non in scala** |
| Pallet completo | Azienda → Prodotti → Esplora → Pallet | Stesso modello del pallet d'ordine, pieno |
| Pezzo: latta, contenitore in vetro, bottiglia in PET, busta, secchiello, vaschetta | Azienda → Prodotti → Esplora → Pezzo | Geometrie originali, **modello illustrativo** senza marchi né etichette; scelto solo se la parola è scritta nel formato |
| Schema generico (parallelepipedo) | Come sopra, quando il formato non indica la confezione (es. "1000ml" o vuoto: 449 prodotti senza formato) | Schema generico dichiarato |
| Cartone aperto con i pezzi registrati | Esplora → Cartone | Numero di pezzi reale, disposizione indicativa |
| Confronto affiancato | Esplora → Confronta | Due pezzi, i pulsanti Ruota li girano insieme; stessa altezza, non scala comune |
| Bottiglia di vino, espositore da banco | Esplora → Pezzo, Cartone, Confronta | Geometrie originali, **modello illustrativo**. Il formato di questi prodotti è vuoto: il modello è scelto dal nome (ESPOSITORE/EXPO/DISPLAY; DOC, DOCG, IGT, spumante, prosecco, frizzante, millesimato) e la nota lo dichiara. Liquori, bag-in-box, fusti e nomi senza denominazione restano schema generico |

Dati mancanti: il CRM non registra le misure dei cartoni né della pedana, e la riga d'ordine non conserva
strati e cartoni per strato. I prodotti con cartoni per strato × strati lasciati a 1 × 1 mostrano "Dato da completare".

## Prove eseguite oggi

- `bunx vitest run src/lib/pallet.test.ts`: 8 prove superate (37 → 3 strati pieni, 7 nel quarto, 3 allo strato, 13 al pallet; 0; 50 senza aggiunte; 51; omaggi; configurazione mancante; più prodotti).
- Browser simulato (Chromium, 390 e 1280 px), riga d'ordine con dati di prova non salvati: conteggi a 37, strato 4 isolato, "Completa strato" (+3, +36,00 €) applicato solo dopo il tocco, annullamento, "Completa pallet" fino a 50 senza altre proposte, 51 → "Pallet 2 di 2". Nessuno scorrimento orizzontale, pulsanti da 44 px. Schermate in questa cartella.
- Il modello 3D viene disegnato e il tocco su uno strato lo seleziona (stessa prova).
- Suite completa: 633 prove superate; 9 non superate in `services/agente-email` per dipendenze del servizio non installate in questo ambiente (non toccate da questo lavoro).

## Prove del secondo passo (Dettaglio ordine ed Esplora)

- `bunx vitest run src/lib/confezione.test.ts`: 5 prove (tipo di confezione dalla parola nel formato, "1000ml" = generico, griglia del cartone con tutti i pezzi, prezzo a cartone 1,25 € × 12 = 15,00 €, N/D se manca un dato).
- Browser simulato a 390 e 1280 px con dati di prova non salvati: nel dettaglio 35 venduti + 2 omaggio → "−13 al pallet", 3 strati pieni, 7 di 10, nessun pulsante "Completa"; prodotto 1 × 1 → "Dato da completare". In Esplora: latta, cartone da 12, pallet 50 (10 × 5), confronto con prezzo N/D per listino a zero, formato "1000ml" → schema generico, pezzi per cartone mancanti → avviso. Nessuno scorrimento orizzontale.
- Solo 1 prodotto del catalogo ha una foto: la foto si vede sotto il modello nella vista Pezzo (non provata con una foto reale).

## Prove del terzo passo (presentazione, Esplora diffuso, animazioni, giro)

- `bunx vitest run src/lib/presentazione.test.ts src/lib/movimento.test.ts`: 5 prove (solo prodotti in catalogo, senza doppioni, a zero cartoni; meno movimento con interruttore o con dispositivo).
- Con il profilo Tommaso, a 402 e 1280 px, senza salvare nulla: Dettaglio di ORD-2026-2150 con righe e pallet; Prepara visita → Presentazione → Casoni: prezzi assenti finché non accesi, "1 scelto", Esplora di un prodotto reale (schema generico, 36 cartoni per pallet), uscita e rientro con selezione conservata e prezzi di nuovo nascosti; "Porta nell’ordine" apre Nuovo ordine con cliente, azienda e 2 righe a zero cartoni (scritture verso il database bloccate durante la prova); interruttore "Riduci animazioni" acceso e spento.
- Mappa: la pagina si apre, ma Google Maps risponde "dominio non autorizzato" da questo ambiente.

## Prove del quarto passo (vino, espositore e percorsi 2, 3, 5)

- `bunx vitest run src/lib/confezione.test.ts`: 7 prove (espositore e vino solo se il nome lo dichiara; il formato scritto vince; "LIMONCELLO IGP", "bag in box", "Cabernet varietale" restano generici).
- Con il profilo Tommaso, a 402 e 1280 px, ogni scrittura bloccata (nessuna tentata):
  - Esplora di "EXPO FISHERMANN" (espositore) e di un Prosecco DOC Schenk (bottiglia di vino), con la nota "scelto dal nome del prodotto".
  - Percorso 2: Home → "Conferme da verificare 1" → Mail con vista "Da verificare" e categoria "Conferme" → mail aperta, confronto con differenze (ordine ORD-2026-2032: 2 prodotti in conferma non nell'ordine, importi diversi) → finestra "Abbina a un ordine" aperta e chiusa senza scegliere → ritorno all'elenco ancora filtrato.
  - Percorso 3: Analytics → Aziende → prima azienda → Prodotti → primo prodotto → Statistiche prodotti con prodotto, azienda e anno già impostati → "Chi lo compra" → "Ordini" del cliente → indietro fino ad Analytics azienda: stessa scheda (Prodotti) e stesso periodo (Anno 2026).
  - Percorso 5: Centro notifiche → "Assistente AMG · riepilogo di oggi" → DOT sulla scheda Attività → primo promemoria → si apre la sua scheda.
- Limiti: "Ordini" dal prodotto mostra gli ordini del cliente con quella azienda nel periodo scelto in Ordini/Analytics, non le sole righe del prodotto. L'abbinamento non è stato confermato e la notifica era già letta, quindi l'aggiornamento dei contatori dopo un'azione non è stato visto.

## Non verificato

- "Completa strato/pallet" dentro il modulo ordine reale e il salvataggio automatico della bozza dopo "Porta nell’ordine" (per non lasciare bozze di prova).
- Mappa e giro visite in funzione (vedi sopra).
- iPhone, iPad e Mac reali: tutte le prove sono simulazioni di schermo.
- Con 3D disattivato o non disponibile lo schema è stato provato solo come codice, non in un dispositivo senza WebGL.

## Da dove riprendere

1. Provare /mappa sul sito pubblicato: aggiungere 3 clienti al giro, riordinare con le frecce, aprire una scheda e tornare, passare a 3D e indietro.
2. Compilare il formato dei prodotti (449 senza formato): con il formato scritto il modello non dipende più dal nome.
3. Dal prodotto arrivare alle sole righe d'ordine che lo contengono (oggi: ordini del cliente con l'azienda).
