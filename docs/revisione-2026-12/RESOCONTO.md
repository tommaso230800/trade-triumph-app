# Revisione design e usabilità — AMG HO.RE.CA (dicembre 2026)

Branch: `claude/bold-cannon-oilsko` · anteprima: https://anteprima-redesign-production.up.railway.app
L'anteprima usa il **database reale** (stesso Supabase della produzione): ciò che si salva o si invia da lì è reale.

## Come sono state fatte le prove
- **Nessun dispositivo reale.** Tutte le prove sono simulazioni in Chromium headless (Playwright) a 390×844 (iPhone), 768×1024 (iPad verticale), 1024×768 (iPad orizzontale), 1440×900 (computer), su un ambiente locale con **dati dimostrativi** (782 ordini, 20 clienti, 3 aziende, tutti inventati e solo locali; mai scritti nel database reale).
- Tastiera iPhone: simulata riducendo l'altezza visibile a 500 px mentre si scrive (Safari reale si comporta in modo simile ma non identico).
- Rotazione iPad: simulata cambiando la finestra da 768×1024 a 1024×768 a metà compilazione.
- "Solo codice" = vista esaminata leggendo il codice, senza prova a schermo.

## Tabella di copertura
Legenda esiti: ✓ verificato a schermo (simulazione) · C solo codice · = invariata (controllata, nessun intervento necessario)

| Vista | Come ci si arriva | Scopo | Problema trovato | Intervento | iPhone | iPad vert. | iPad orizz. | Computer |
|---|---|---|---|---|---|---|---|---|
| Navigazione | sempre | muoversi | 1024–1279 px: barra laterale larga che schiacciava il contenuto; tasto + flottante sopra i dati su computer; da tastiera 25 Tab prima del contenuto | barra compatta con nomi brevi su iPad orizzontale; pulsante Nuovo in alto; "Vai al contenuto" | ✓ | ✓ | ✓ | ✓ |
| Dashboard | Home | stato del periodo | due letture del mese con percentuali opposte (−92% e +139,8%); etichetta "mesi chiusi" errata | un dato protagonista (fatturato + confronto con date esatte), colonna "Da fare oggi", andamento, fornitori | ✓ | ✓ | ✓ | ✓ |
| Scheda cliente | Clienti → cliente | tutto sul cliente | storico ordinato per data di inserimento; ultimo ordine a 1.356 px di scorrimento; link a Diario inesistente; documenti doppi | testata con Nuovo ordine e azioni a un tocco, striscia commerciale, schede nell'indirizzo, fatturato mensile | ✓ | ✓ | ✓ | ✓ |
| Nuovo ordine | ovunque / scheda cliente | inserire ordine | cliente da riscegliere; quantità poco leggibili; totale troncato su iPhone | cliente precompilato, fornitori abituali a un tocco, cartoni ± e lettura "3 cartoni × 12 pz = 36 pezzi", totale intero | ✓ | ✓ | ✓ | ✓ |
| Bozze ordine | Ordini → Bozze | riprendere | ultima modifica persa se si cambia app entro 1,2 s; elenco lungo | salvataggio immediato quando l'app va in secondo piano; prime 2 bozze, altre a richiesta | ✓ | ✓ | ✓ | ✓ |
| Ordini (elenco) | Ordini | lavorare gli ordini | fascia colorata per fornitore; % "vs mese prec." fuorviante; filtri su mezzo schermo iPhone; 43.000 px su iPhone | card neutre con stato; tabella unica per giorno; blocchi da 60; filtri dietro "Filtri" | ✓ | ✓ | ✓ | ✓ |
| Selezione multipla, stand-by, conferma, verifica | Ordini → seleziona / menu | azioni su ordini | — | stile allineato (stato condiviso) | C | C | C | C |
| Proforma | dopo il salvataggio / menu ordine | documento | tabella più larga dello schermo su iPhone (prezzi tagliati) | su iPhone righe a scheda: prodotto e subtotale, poi "5 ct × 24 pz = 240 pz · 0,62 €/pz · sc."; cliente e fornitore uno sotto l'altro. Il PDF resta la tabella completa: immagine del PDF identica byte per byte prima/dopo, generata a 320, 390 e 1440 px | ✓ | ✓ | ✓ | ✓ |
| Email ordine | Proforma → Invia ordine via email | invio al fornitore | — | verificati oggetto, A, Cc, allegato; **mai inviata** | ✓ | ✓ | — | ✓ |
| Dettaglio da notifica | Notifiche → ordine (`?ordine=`) | aprire l'ordine | — | = | C | C | C | C |
| Import PDF / più file | Ordini → Importa | caricare ordini | — | = (richiede AI, non disponibile in prova) | C | C | C | C |
| Analytics | Altro → Analytics | analisi | "stesso periodo" confrontava con l'anno intero precedente; tabella mensile scartava i mesi a zero; fatturato ripetuto 4 volte; "4.8%" | confronto fino a oggi con date esatte; mesi chiusi tutti; doppioni tolti; `?cliente=` dalla scheda | ✓ | C | C | ✓ |
| Analytics azienda | Aziende → azienda → statistiche | analisi per fornitore | come Analytics (stesso componente) | stesse correzioni | ✓ | C | C | C |
| Statistiche prodotti | Statistiche prodotti | venduto per referenza | filtri a tutto schermo su iPhone; 3529 senza punto | filtri dietro "Filtri"; migliaia col punto | ✓ | ✓ | ✓ | ✓ |
| Provvigioni | Provv. | guadagni e pagamenti | 4 righe di filtri e 8 schede su 4 righe su iPhone; colori decorativi | Filtri richiudibili, schede in una riga, cifre neutre | ✓ | ✓ | ✓ | ✓ |
| Pannello dati | Altro → Pannello dati | controllo coerenza | — | = | ✓ | ✓ | ✓ | ✓ |
| Clienti | Clienti | trovare clienti | ricerca non memorizzata; 4 tessere prima dell'elenco | ricerca memorizzata con ✕; conteggi nel sottotitolo | ✓ | ✓ | ✓ | ✓ |
| Consorzio | Clienti → consorzio | fatturato consorzio | periodo non dichiarato; importi verdi | "tutto lo storico"; importi neutri | ✓ | ✓ | ✓ | ✓ |
| Aziende / scheda azienda (Zuegg, statistiche, documenti) | Aziende | fornitori, listini | — | = | ✓ | ✓ | ✓ | ✓ |
| Prepara visita | Altro | preparare visita | — | = (AI non disponibile in prova) | ✓ | ✓ | ✓ | ✓ |
| Mappa | Altro | clienti sul territorio | — | = (Google Maps non caricabile in prova) | C | C | C | C |
| Promemoria (visibilità per account) | Altro | da fare | — | = | ✓ | ✓ | ✓ | ✓ |
| Riordino | Altro | chi riordinare | — | = | ✓ | ✓ | ✓ | ✓ |
| Canvass / PFA | Altro | promozioni | — | = | ✓ | ✓ | ✓ | ✓ |
| Assistente AI | Altro | analisi AI | — | = (AI non disponibile in prova) | ✓ | ✓ | ✓ | ✓ |
| Intelligenza | Altro | indicatori | sigle MTD/YoY; ordini contati con annullati | etichette italiane; stessa esclusione del fatturato | ✓ | ✓ | ✓ | ✓ |
| Centro notifiche | campanella | avvisi | — | = | ✓ | ✓ | ✓ | ✓ |
| Impostazioni / Design | Altro | preferenze | — | = (design scelti continuano a funzionare) | ✓ | ✓ | ✓ | ✓ |
| Problematiche, Diagnostica | Impostazioni | controllo tecnico | — | = | ✓ | ✓ | ✓ | ✓ |
| Accesso, Recupero password, 404 | senza sessione / link | entrare | — | = | ✓ | ✓ | ✓ | ✓ |
| Reindirizzamenti (/proposte, /kpi, /fiscalita…, /file-documenti) | link vecchi | compatibilità | — | invariati | C | C | C | C |

Design "Pannelli scuri": controllati a schermo dashboard, scheda cliente (iPhone) e Ordini (computer). Le altre viste usano solo token, quindi lo seguono; non verificate una per una.

## I 3 percorsi di riferimento (iPhone 390, dati dimostrativi)
1. **Ultimo ordine di un cliente.** Prima: 3 tocchi + nome, poi 1.356 px di scorrimento (1,6 schermate) fino allo storico, ordinato per data di inserimento (misurato). Dopo: 3 tocchi + nome; "Ultimo ordine" visibile nella prima schermata della scheda, un tocco lo apre (verificato a schermo).
2. **Ordine con 2 prodotti.** Dopo: 12 tocchi dalla scheda cliente fino al riepilogo (misurato). Prima: non misurato con lo script; dal codice circa 15 tocchi, perché il cliente andava riscelto. Prova completa, uguale sui 3 dispositivi: 3 ct × 12 pz = 36 pz a 1,35 € → 48,60 €; 2ª riga +2 cartoni poi corretta a 3: 3 ct × 24 pz = 72 pz a 0,62 € → 44,64 €; totale 93,24 €. Uscita, bozza in elenco a 93,24 €, ripresa con le stesse quantità. Riepilogo: cliente, fornitore, quantità e totale corretti. Ordine salvato **solo nel database dimostrativo**. Email: oggetto "Ordine Ristorante Pizzeria … – 03/12/2026", A ordini@demo-azienda.invalid, Cc ufficio@agenzia-demo.invalid, PDF allegato. **"Invia email" non premuto**, e l'invio è comunque bloccato nell'ambiente di prova. iPhone: 17 tocchi incluso il recupero bozza, campi visibili con la tastiera. iPad: righe, quantità e modulo invariati dopo la rotazione. Computer: tutto da tastiera, 114 tasti, primo Tab "Vai al contenuto".
3. **Fatturato mensile di un cliente.** Prima: Altro → Analytics → filtro cliente (dal codice, non misurato). Dopo: grafico "Fatturato mensile" nella Panoramica della scheda cliente, più il link ad Analytics già filtrata sul cliente. Coerenza verificata: scheda cliente e Analytics danno entrambe −9,0% vs 1 gen–3 dic 2025 (prima Analytics diceva −20,9%).

## Build, lint, test
- `npm run build`: riuscita (solo l'avviso preesistente sulla dimensione dei blocchi).
- `npx vitest run`: 32 file, 255 test superati.
- `tsc --noEmit`: nessun errore.
- `eslint .`: main 382 errori e 42 avvisi, tutti preesistenti (soprattutto `no-explicit-any`); branch 379 errori e 42 avvisi. Nessun problema nuovo.

## Problemi residui (non risolti)
1. ~~Proforma su iPhone~~ **risolto**. Verifica: nessun elemento oltre lo schermo a 320 e 390 px (prima 65 e 52); l'immagine dentro il PDF scaricato ha lo stesso hash MD5 di prima, da 320, 390 e 1440 px. Righe omaggio e promozione nella vista a schede: solo codice (nessun caso nei dati dimostrativi). Stampa da iPhone reale non provata.
2. **"2025 intero: N/D"** nella scheda cliente quando manca `fatturato_2025`: logica di business esistente, non toccata.
3. **Condizioni accettate** rimandano a /proposte, che reindirizza alla Home: collegamento morto da decidere (rimuoverlo o farlo puntare altrove).
4. **Modulo ordine da tastiera**: 30 Tab tra l'ultima riga e "Condizioni" (si attraversano tutti i campi riga). Funziona, ma è lungo.
5. Non verificati a schermo: Mappa (chiave Google), import PDF / più file, AI e Prepara visita (servizi AI), dettaglio da notifica e finestre di stand-by/conferma (solo codice).
6. **Nessuna prova su dispositivi reali.** Da fare sull'anteprima: tastiera vera di iPhone (Safari), rotazione vera dell'iPad, stampa.
7. Stati offline: esaminati solo nel codice (gli stati di errore con "Riprova" esistono in Ordini, Clienti e Analytics).

Immagini in questa cartella: `<vista>-<larghezza>.png` (prima | dopo, stessi dati e dimensioni), `ordine-3-dispositivi-riepilogo.png`, `iphone-1-righe.png` (tastiera simulata), `ipad-2-ruotato.png`, `iphone-4-email.png`, `proforma-390.png` (proforma su iPhone, prima | dopo).
