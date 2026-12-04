# Posta di lavoro

Legge le email di lavoro che arrivano su **tommasosalti@gmail.com**. Funziona solo per il profilo `tommaso`: gli altri profili non vedono la pagina né la voce di menu, e la funzione server risponde 403.

## Cosa fa con ogni email

| Tipo | Cosa succede da solo | Cosa conferma l'agente (un tocco) |
|---|---|---|
| Conferma d'ordine | Trova l'ordine: codice ORD-…, poi conversazione dell'invio, poi totale entro 0,05 €. La allega all'ordine (Documenti), confronta righe, quantità e prezzi (stesso motore di "Verifica conferma") e, se torna tutto, segna l'ordine come verificato. | Se l'ordine non è certo, propone i possibili ordini e li confronta quando ne scegli uno. |
| Ordine di un cliente | — | "Prepara ordine": legge l'allegato e apre il modulo d'ordine compilato. Finché non lo salvi non conta. |
| Canvass | — | "Crea canvass": apre l'importazione canvass con azienda e allegato (o testo) già pronti. |
| Listino | — | "Confronta col catalogo" mostra i prezzi cambiati. Aggiorni solo quelli che spunti, con Annulla. I prezzi personalizzati dei clienti non cambiano mai. "Archivia listino" lo salva nei documenti dell'azienda. |
| Da fare / promemoria | — | "Crea promemoria" con titolo, data e ora proposti, collegato ad azienda e cliente. |
| Provvigioni | — | "Carica estratto provvigioni" nella riconciliazione. |
| Fattura | — | "Archivia fattura" nei documenti dell'azienda. |
| Statistiche vendite | — | "Importa statistiche" in Aziende → Statistiche, **mai come ordini**. |
| Non di lavoro | Archiviata. | Si può riaprire. |

Le email urgenti (scadenze, problemi su ordini, richieste con data vicina) mandano subito una notifica push. Ogni mattina dalle 8 arriva un riepilogo di quelle ancora da sistemare. La categoria "Posta di lavoro" si può spegnere in Centro notifiche.

La lettura AI è istruita a trattare il testo delle email come dato, non come istruzioni. In ogni caso l'unica scrittura automatica è l'aggancio e la verifica delle conferme d'ordine: tutto il resto aspetta il tuo tocco.

## Attivazione (dopo il merge su main)

1. **Database**: Lovable applica la migrazione `drizzle/migrations/0039_posta_lavoro.sql`. Sono solo aggiunte:
   - tre tabelle personali con RLS "solo le proprie righe";
   - l'archivio privato `posta-lavoro`;
   - la categoria `posta` per le notifiche.

   Nessuna tabella esistente cambia struttura né dati.
2. **Funzione server**: Lovable pubblica `supabase/functions/posta-lavoro` (in `config.toml` ha `verify_jwt = false`, come le altre funzioni chiamate dalla pianificazione).
3. **Gmail**: la connessione Gmail di tommasosalti@gmail.com deve avere il permesso di **lettura**. Se finora serviva solo per inviare, va ricollegata. Senza permesso la pagina mostra "L'ultimo controllo non è riuscito" con il motivo.
4. **Controllo automatico**: in Lovable va pianificata una chiamata a `posta-lavoro` ogni 10 minuti, con lo stesso segreto delle altre chiamate pianificate (`LOVABLE_CRON_SECRET`). Senza questa pianificazione la posta si controlla solo aprendo la pagina o toccando "Controlla posta", e push e riepilogo non partono.

Fino al punto 1 la pagina mostra "Posta di lavoro non ancora attiva" e non scrive nulla.

## Cosa è stato provato

Collaudo in locale, con il database dimostrativo e con Gmail, AI e lettura PDF simulati. Nessun servizio esterno è stato chiamato e nessuna email è stata letta davvero.

- Profilo collega → 403 su ogni azione.
- Cinque email, una per caso:
  - conferma perfetta: 6/6 righe, ordine verificato;
  - conferma con prezzo +10% e senza codice: proposto l'ordine possibile, il confronto trova "1 riga diversa" e l'ordine non viene segnato;
  - canvass;
  - newsletter: archiviata;
  - richiesta di richiamata: promemoria proposto.
- Email inviata da sé stessi: saltata. Secondo controllo: nessun doppione.
- Gmail senza permesso di lettura: messaggio chiaro salvato.
- Dal browser: creazione del promemoria (con azienda, cliente e data proposti; l'email diventa "fatta"); Archivia con Annulla; apertura del canvass precompilato.
- Pagina e dettagli a 320, 390 e 1440 px in Classico e Pannelli scuri: nessun contenuto fuori schermo.

Non provato: lettura reale di Gmail, qualità della classificazione AI su email vere, pianificazione automatica e notifiche push reali.

Schermate: `classico-390-elenco.png`, `classico-390-conferma.png`, `pannelli-390-promemoria.png`, `pannelli-1440-elenco.png`.
