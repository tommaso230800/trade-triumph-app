# Ridisegno completo e 3D · matrice di copertura

Aggiornata il 23 dicembre 2026. Stati: **Fatto oggi** (modificato e provato in questa sessione),
**Fasi 1–9** (già ridisegnato nelle fasi precedenti, vedi `docs/verifica-rilascio-amg.md`; non riaperto oggi),
**Da fare** (richiesto dal documento, non ancora realizzato).

## Viste

| Vista | Percorso | Stato | Note |
| --- | --- | --- | --- |
| Accesso, recupero password | /auth, /reset-password | Fasi 1–9 | |
| Home | / | Fasi 1–9 | Percorso "Conferme da verificare → Mail → ritorno" da provare con dati reali |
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
| Analytics, dettaglio azienda, Statistiche prodotti, KPI | /analytics, /analytics/azienda/:id, /statistiche, /kpi | Fasi 1–9 | Percorso mandante → cliente → prodotto → righe: Da fare la verifica end-to-end |
| Provvigioni, Pannello dati, Fiscalità | /provvigioni, /pannello-dati, /fiscalita, /fiscalita-netto, /netto | Fasi 1–9 | |
| Canvass, Riordino, Promemoria, Prepara visita | /canvass, /riordino, /promemoria, /prepara-visita | Fasi 1–9 | Modalità presentazione: Da fare |
| Mappa clienti e giro visite | /mappa | Fasi 1–9 | Tappe collegate, riordino del giro, passaggio 2D/3D: Da fare |
| Documenti, Proposte | /file-documenti, /proposte | Fasi 1–9 | |
| Notifiche, Problematiche, Diagnostica | /notifiche, /impostazioni/problematiche, /diagnostica | Fasi 1–9 | |
| Impostazioni | /impostazioni | **Fatto oggi** | Nuova scelta "Modelli 3D" (Automatico / Solo su richiesta / Disattivato). "Riduci animazioni": l'app segue già l'impostazione del dispositivo; l'interruttore interno è Da fare |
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
| Bottiglia di vino, espositore | — | Da fare: nessun formato del catalogo li indica |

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

## Non verificato

- Il modulo ordine dentro l'app con accesso reale (cliente, azienda e prodotto veri): l'accesso di prova non è disponibile per il tuo profilo in questo ambiente.
- iPhone, iPad e Mac reali: tutte le prove sono simulazioni di schermo.
- Con 3D disattivato o non disponibile lo schema è stato provato solo come codice, non in un dispositivo senza WebGL.

## Da dove riprendere

1. "Esplora" in Canvass, Prepara visita e modifica prodotto (`src/components/prodotti/EsploraProdotto.tsx`, già con `mostraPrezzi` per la presentazione).
3. C · Modalità presentazione da Prepara visita.
4. D · Mappa e giro visite.
5. Percorsi di prova 1–5 del documento, con un profilo di prova.
