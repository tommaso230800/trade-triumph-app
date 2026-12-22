# CLAUDE.md — Linee guida di design e sviluppo

Queste linee guida vanno rispettate in OGNI modifica futura a questo progetto.

═══ IDENTITÀ ═══
CRM per agente di commercio Food & Beverage, usato ogni giorno sul campo: in auto, in piedi in un bar, davanti a un cliente. Riferimenti: Linear (densità e calma), Stripe (chiarezza dei numeri), Notion (spaziature). NON deve sembrare un gestionale generico né un template SaaS.
Principio guida: il valore è nella chiarezza del dato, non nella decorazione. Quando sei indeciso, TOGLI.

═══ TIPOGRAFIA ═══
AMG usa Archivo locale e cifre tabulari. Gli altri design conservano i font attuali, inclusi Space Grotesk e DM Sans.
Scala rigida, nessun valore fuori scala:
- Numero KPI principale: text-3xl/text-4xl, font-bold, tracking-tight, tabular-nums
- Titolo pagina: text-2xl font-bold
- Titolo sezione/card: text-base font-semibold
- Corpo: text-sm
- Etichette e metadati: text-xs text-muted-foreground
Ogni numero (importi, quantità, percentuali) usa tabular-nums e allineamento a destra, così le cifre restano incolonnate.
Formattazione italiana ovunque: 12.450,80 € — mai formati misti.

═══ SPAZIATURA ═══
Solo multipli di 4px: gap-2 (8), gap-3 (12), gap-4 (16), gap-6 (24), gap-8 (32).
- Padding interno card: p-4 su mobile, p-6 su desktop
- Distanza tra sezioni: space-y-6
- Distanza tra elementi correlati: space-y-2
Mai valori arbitrari tipo p-[13px].

═══ DESIGN SELEZIONABILE ═══
Sei design in Impostazioni → Design. Rispetta nell’ordine la scelta del profilo, quella locale del profilo e quella del dispositivo.
- AMG è predefinito in assenza di una scelta valida. Barra inferiore su iPhone e barra laterale grafite su computer, con il solo marchio AMG in cima. Mantieni ricerca, azioni rapide, notifiche e menu completo.
- Classico resta sempre disponibile come ritorno sicuro.
- Chiedi a Tommaso prima di rimuovere Pannelli scuri, Arioso, Unslop o Tremor.
- Pannelli scuri: grafite scura, accento blu, card da 20px, chip a pillola, campi incassati.
- Arioso: fondo grigio-lavanda, barra di navigazione blu notte (voce attiva = pillola bianca), card bianche da 24px, pulsanti/campi/filtri a pillola, titoli grandi con l'ultima parola in corsivo (componente TitoloAccento), riquadro del dato protagonista scuro (classe .superficie-protagonista). Classe .design-arioso, variante Tailwind `arioso:`.
(Ci sono anche Unslop e Tremor: stesse regole, classi .design-unslop e .design-tremor.)
Isola AMG con .design-amg e la variante amg: di Tailwind. Verifica gli altri cinque design. Mantieni invariati proforma e stampa, sempre chiari con .light.

═══ COLORE ═══
In AMG usa fondo grigio chiarissimo, card bianche arrotondate, grafite per navigazione e azioni principali, rosso #E42A17 per Nuovo ordine e avanzamento. Usa i token condivisi.
Per testate, barre e grafici prevale il colore dell’azienda registrato nel CRM. In sua assenza usa la palette condivisa di aziendaColor.ts con C&C giallo, Polara arancione, Maniva azzurro, Casoni oliva, Zuegg blu scuro, Ricola verde fluorescente, Schenk bordeaux, Quattro Valli rosso acceso, Toser nero e Doumix rosa. Verifica il contrasto del testo.
Sono ammessi colori distinti per i mesi e riempimenti nei grafici. Accompagna ogni stato con icona e testo, verde per successo, ambra per attenzione, rosso per errore e blu per informazioni. I dati mancanti si indicano con N/D. Conserva gli zeri verificati.

═══ SUPERFICI ═══
- Card: bordo 1px sottile + un solo livello di ombra leggera. Mai ombre pesanti o multiple.
- Raggio angoli: rounded-xl per le card, rounded-lg per campi e pulsanti. Coerente ovunque.
- Elevazione: massimo 2 livelli in tutta l'app (superficie base, elemento sollevato).

═══ MOVIMENTO ═══
Usa transizioni di 150–250 ms per azioni e cambi di stato. Evita animazioni infinite e spostamenti al passaggio del mouse. Rispetta prefers-reduced-motion.
Le conferme di creazione ordine, creazione cliente e invio email prevedono una singola animazione 3D a tutto schermo. Carica Three.js solo al bisogno. Con movimento ridotto, WebGL assente o errore di caricamento usa SpuntaAnimata compatibile con le preferenze. Mostra subito dati e azioni utilizzabili.

═══ MOBILE-FIRST (iPhone è il dispositivo principale) ═══
Verifica ogni pagina a 320px, 375px, 430px.
- MAI tabelle a scorrimento orizzontale su mobile. Trasformale in card compatte o righe espandibili.
- Ogni card-riga mostra: identificativo + il dato più importante + stato, il resto si apre al tocco.
- Aree toccabili minimo 44x44px.
- Azioni principali raggiungibili col pollice (parte bassa dello schermo).
- Rispetta le safe area dell'iPhone (notch e barra inferiore).
- Nessun elemento deve mai uscire dallo schermo: verifica che nessun contenitore forzi larghezze fisse.

═══ DENSITÀ DELLE INFORMAZIONI ═══
Un CRM professionale mostra molti dati senza pesare. Come:
- Ogni schermata ha UN dato protagonista, il resto è supporto visivo
- Progressive disclosure: dettagli nascosti dietro un tocco, non tutti in vista
- Le etichette ovvie si eliminano (il simbolo € basta, "Importo:" è ridondante)
- Le informazioni correlate stanno vicine; quelle non correlate separate da spazio, non da linee
- Righe di tabella: altezza uniforme, zebratura leggera o nessuna, mai bordi su ogni cella

═══ STATI (spesso trascurati, fanno la differenza) ═══
Ogni vista deve gestirli tutti:
- Caricamento: skeleton che ricalca la forma del contenuto reale. Mai spinner a schermo pieno.
- Vuoto: icona discreta + spiegazione + azione suggerita ("Nessun ordine questo mese — Crea ordine")
- Errore: cosa è andato storto e cosa fare, con pulsante Riprova. Mai messaggi tecnici grezzi.
- Mostra “Ordine creato” solo dopo il salvataggio della testata e di tutte le righe. “Cliente creato” vale solo per una nuova anagrafica salvata. “Email inviata” richiede l’accettazione da Gmail. “Confermata dall’azienda” richiede l’abbinamento della conferma. Mostra solo avanzamenti verificati. In caso di esito incerto usa “Da verificare” e impedisci il reinvio automatico.
- Per gli altri successi mantieni il messaggio breve con possibilità di annullare quando l’azione è distruttiva.

═══ SPECIFICO PER IL LAVORO DELL'AGENTE ═══
Cose che rendono l'app davvero utile sul campo:
- Sul cliente: chiamata, WhatsApp, email, navigatore raggiungibili con un tocco
- Ogni cliente mostra sempre: ultimo ordine, fatturato vs anno scorso, se è in ritardo sul riordino
- Le scadenze e gli scoperti sono visivamente inequivocabili
- Ricerca sempre a portata, con risultati mentre si digita
- I filtri usati restano memorizzati tra una visita e l'altra
- Le azioni frequenti (nuovo ordine, nuova visita, nota) mai a più di 2 tocchi

═══ COMPONENTI CONDIVISI ═══
Prima di scrivere UI nuova, controlla se esiste già in src/components/ui.
Se lo stesso schema compare in 2+ pagine, estrai un componente condiviso.
Usa sempre i token in index.css e tailwind.config.ts. Mai colori o misure scritti a mano nelle pagine.

═══ VINCOLI ASSOLUTI ═══
- Non modificare logica di business, calcoli provvigioni/ordini, database, Supabase, auth, RLS
- Non rimuovere né rinominare funzioni esistenti
- Non installare dipendenze non necessarie
- Verifica sempre con `npm run build` prima di dire che hai finito
- Se una modifica rischia di rompere qualcosa, segnalalo invece di procedere
- **Nessun dato inventato, mai, per nessun motivo — ordini, importi, clienti, prodotti, storico.** Se manca un dato reale, chiedilo all'utente o lascialo N/D: non generarlo, non stimarlo spacciandolo per reale, non creare record "di comodo" per far tornare un grafico o un totale. (Causa nota: nell'agosto 2026 furono creati ordini 2025 inventati per Cantine Quattro Valli per simulare uno storico fatturato, mai richiesti come ordini — il dato voluto era un totale, non ordini finti. Hanno rotto il confronto anno su anno in Dashboard/Provvigioni ed è servita un'intera sessione di audit per isolarli.)
- Fatturati forniti dalle aziende (totali per cliente fino a una data) vanno in `statistiche_esterne` (Aziende → scheda azienda → Statistiche), MAI come ordini. La logica è in src/lib/statisticheEsterne.ts: le voci da statistiche entrano negli aggregati senza contare come ordini.

═══ CRITERIO FINALE ═══
Prima di considerare fatta una pagina, chiediti:
1. In mezzo secondo si capisce qual è il dato più importante?
2. Su iPhone in una mano funziona tutto?
3. C'è qualcosa che posso togliere senza perdere informazione?
Se la risposta a 3 è sì, toglilo.
