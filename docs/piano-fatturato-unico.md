# Fatturato: una sola regola per tutta l'app

**AMG HO.RE.CA (trade-triumph-app): analisi e piano di unificazione**
Analisi del codice sul ramo `main` all'8 dicembre 2026 (merge PR #56). Ho letto solo il codice: database e dati reali non sono stati toccati.

---

## 1. In breve

- La regola giusta **esiste già**: `src/lib/metricsEngine.ts` (stati contati, data di riferimento, fatturato = `ordini.totale`, allocazione per prodotto). Molte pagine però non la usano. Riscrivono a mano lo stesso filtro in oltre 25 punti, ognuna con piccole differenze.
- Il problema più serio è il **taglio silenzioso a 1.000 righe**. Varie query leggono gli ordini senza paginazione, e Supabase di norma ne restituisce al massimo 1.000 (è il limite che il codice stesso cita in `useOrdini.tsx`). Superata quella soglia i numeri scendono senza nessun errore. Succede alla **Dashboard** (numero principale), ad **Analytics** e soprattutto a **Intelligenza**, che legge tutti gli ordini di sempre (erano già 1.653 a novembre).
- Ci sono poi tre incoerenze di regola: ordini nel cestino contati in alcune pagine e non in altre, un "fatturato" dell'elenco Clienti che somma tutti gli anni senza dirlo, e tre fonti diverse per il 2025.
- Una parte della logica sul 2025 **smette di funzionare il 1° gennaio 2027**, cioè fra tre settimane.
- La soluzione proposta è una vista unica nel database ("ordini che contano"), un solo caricatore paginato nel codice usato da tutte le pagine, e test di coerenza che confrontano i totali fra le pagine.

---

## 2. La regola di oggi (metricsEngine)

| Aspetto | Regola in `metricsEngine.ts` |
|---|---|
| Fatturato ordine | `ordini.totale` |
| Stati esclusi | `annullato`, `stand_by` (riga 57) |
| Stati contati | `in_attesa`, `spedito`, `completato` |
| Data di riferimento | `data_ordine`, poi `data_conferma`, poi `created_at` (riga 65) |
| Omaggi | fuori dal fatturato e dall'allocazione |
| Cestino (`deleted_at`) | **non previsto**: il motore non lo controlla |
| Statistiche aziende | fuori dal motore: le aggiunge `statisticheLoader.ts` |

Nota: il commento in cima al file (righe 14–16) dice che sono esclusi anche `bozza` e `da_confermare`, ma il codice non lo fa e quegli stati non esistono più nell'enum `order_status`. Il commento va corretto.

Le **funzioni del database** per Statistiche prodotti (`drizzle/migrations/0021_product_sales_stats.sql`) applicano la regola completa: `deleted_at IS NULL`, stati esclusi, `COALESCE(data_ordine, data_conferma, created_at)`. Sono il modello da seguire.

---

## 3. Problemi trovati

### P1: Taglio a 1.000 righe senza paginazione (gravità ALTA)

| Dove | Cosa legge | Effetto |
|---|---|---|
| `src/hooks/useAdvancedKPIStats.tsx` righe 96–136 | ordini del periodo, ordinati dal più recente | Dashboard (fatturato, ordini, clienti attivi, scontrino medio) e Analytics. Oltre 1.000 ordini nel periodo spariscono i **mesi più vecchi** |
| stesso file, righe 479 e 505 | periodo precedente e stesso periodo anno prima | trend e YoY di Analytics. Inoltre **l'errore non viene controllato**: se la query fallisce il confronto vale 0 |
| `src/hooks/useKPIYoY.tsx` riga 64 (`fetchAggregates`) | periodo corrente e anno prima | confronto della Dashboard, per cliente e per azienda (il grafico annuale dello stesso file invece **è** paginato, righe 144–161: per questo badge e grafico possono raccontare due storie diverse) |
| `src/hooks/useCommercialIntelligence.tsx` righe 17–21 | **tutti gli ordini di sempre**, senza ordinamento | pagina Intelligenza: lavora su un sottoinsieme casuale. Con più di 1.000 ordini è già oggi incompleta |
| `src/hooks/useMappaClienti.tsx` riga 57 | tutti gli ordini | colori e valori della Mappa clienti |

Con l'import dello storico Ricola e Zuegg 2026, il periodo "Anno" della Dashboard può superare i 1.000 ordini da solo.

### P2: Ordini nel cestino contati da alcune pagine e non da altre (gravità MEDIA, latente)

Una cancellazione di un ordine non lo elimina: il trigger `soft_delete_intercept` lo sposta nel cestino (`deleted_at`) per 30 giorni. RLS non nasconde le righe nel cestino.

- **Li escludono:** Statistiche prodotti (funzioni DB), Provvigioni (`useFiscalCommissions`), statistiche aziende (`statisticheLoader`), Mappa, Riordino.
- **Li contano:** Dashboard, Analytics, KPI (`useAdvancedKPIStats`, `useKPIYoY`), scheda cliente (`useClienteOrdini` in `useClienti.tsx` righe 144–168), elenco Ordini (`useOrdini`), il campo `clienti.fatturato` (vedi P3), Intelligenza.

Oggi il cestino degli ordini si riempie di rado, perché gli import Ricola e Zuegg cancellano due volte. Basta però un'interruzione a metà (rete, telefono bloccato) perché un ordine nel cestino finisca contato nella Dashboard e non in Statistiche prodotti o in Provvigioni.

### P3: Elenco Clienti, un "fatturato" senza periodo (gravità MEDIA)

`clienti.fatturato` è aggiornato dal trigger `update_cliente_stats` (`supabase/migrations/20260519110120_…sql`) come **somma di tutti gli ordini di sempre, di tutti gli anni**, senza escludere il cestino. `src/pages/Clienti.tsx` (riga 156) ci somma poi le statistiche aziende e lo mostra (righe 635, 709) senza dire a quale periodo si riferisce. Nessun'altra pagina usa un periodo "da sempre".

### P4: Tre fonti per il 2025 e scadenza al 1° gennaio 2027 (gravità MEDIA, urgente)

Il fatturato 2025 può arrivare da tre posti:
1. ordini 2025 nel CRM;
2. `statistiche_esterne` (la fonte corretta secondo `CLAUDE.md`);
3. il campo manuale `clienti.fatturato_2025`.

- La **scheda cliente** (`ClienteDettaglio.tsx` righe 166–172) usa per prima la fonte 3, cioè l'**intero 2025**, e la confronta con il **2026 fino a oggi**. Non sono periodi omogenei: la Dashboard invece confronta "stessi giorni".
- La condizione è scritta come `annoCorrente - 1 === 2025`. **Dal 1° gennaio 2027 il campo viene ignorato** e la scheda passa da sola a un'altra fonte.
- `useAdvancedKPIStats.tsx` (righe 432–437) calcola "top in crescita/calo" ancora contro `fatturato_2025` intero.

### P5: Regola copiata a mano invece che condivisa (gravità BASSA, ma è la radice)

Il filtro `.not("status","in","(annullato,stand_by)")` e le sue varianti (`!== "annullato" && !== "stand_by"`, `ESCLUSI = [...]`) compaiono in oltre 25 punti: hook, pagine (Canvass, ConsorzioDettaglio), `commercialIntelligenceEngine`, `statisticheEsterne`, edge function. Ogni nuova pagina rischia di copiare la versione sbagliata.

### P6: Data di riferimento diversa fra query e motore (gravità BASSA)

Le query filtrano il periodo solo su `data_ordine` (`analyticsFilters.ts`, `applyOrdiniFilters`). Il motore e le funzioni DB usano invece `data_ordine → data_conferma → created_at`. Un ordine senza `data_ordine` resta fuori da Dashboard e Analytics ma entra in Statistiche prodotti. `useOmaggiAutomatici.tsx` (riga 107) fa il contrario e mette **prima** `data_conferma`: lo stesso ordine può cadere in un mese diverso.

### P7: Codice morto con regole proprie (gravità BASSA)

Questi file non sono usati da nessuna pagina, ma contengono calcoli del fatturato con regole loro. Se un giorno qualcuno li ricollega, tornano i numeri sbagliati.

- Hook: `useKPIStats.tsx`, `useStats.tsx`, `useClientKPI.tsx`, `useConsegne.tsx`, `useClientiAttiviMese.tsx`, e `useOrdiniValoreMoM` dentro `useOrdini.tsx`.
- Componenti: `dashboard/YearComparisonChart.tsx` (contiene il **fatturato 2025 mese per mese scritto a mano nel codice**), `dashboard/PriorityClientsWidget.tsx`, `dashboard/ClientGrowthWidget.tsx`.

### Fuori tema, ma da segnalare

In **Analytics** sono ancora visibili "Movimento clienti vs anno precedente" e "Top in crescita / in calo" (`Analytics.tsx` riga 537 circa), che ad agosto avevi chiesto di eliminare.

---

## 4. Decisioni che spettano a te

Le risposte decidono il codice: vanno date prima di implementare.

1. **"In attesa" e "Spedito" contano nel fatturato?** Oggi sì: conta tutto tranne Annullato e Stand-by. Proposta: lasciare così, perché "In attesa" è un ordine vero non ancora confermato.
2. **Quale fatturato mostra l'elenco Clienti?** Proposta: anno in corso fino a oggi, con il confronto "stessi giorni" dell'anno prima, uguale alla scheda cliente. In alternativa "ultimi 12 mesi".
3. **Fonte unica per il 2025.** Proposta: solo ordini più `statistiche_esterne`. Il campo `clienti.fatturato_2025` si trasforma in voci di `statistiche_esterne` (una per cliente, periodo 1 gen–31 dic 2025, fonte "storico manuale"), dopo una tua verifica dei valori, e poi non si usa più nei calcoli.
4. **Confronto con l'anno prima ovunque "stessi giorni"?** Proposta: sì, anche nella scheda cliente. L'anno intero precedente si mostra a parte, solo come informazione.

---

## 5. Piano

### Fase 0: Backup (5 minuti, serve tu)
Esporta il database prima di applicare la migrazione. Il roadmap segnala che il backup automatico non c'è.

### Fase 1: Una sola definizione nel database
Nuova migrazione (solo aggiunte, nessun dato modificato):

```sql
-- Ordini che entrano negli aggregati economici: unica definizione.
create or replace view public.ordini_contabili
with (security_invoker = true) as        -- rispetta le RLS di chi legge
select o.*,
       coalesce(o.data_ordine, o.data_conferma, o.created_at::date) as data_rif
from public.ordini o
where o.deleted_at is null
  and o.status not in ('annullato', 'stand_by');
```

Allinea il trigger `update_cliente_stats` alla stessa regola (aggiungere `deleted_at is null`). Questo vale solo se tieni `clienti.fatturato`, vedi decisione 2.

Facoltativa, ma consigliata per la velocità: una funzione `fatturato_aggregato(p_dal, p_al, p_clienti, p_aziende)` che restituisce i totali per mese, cliente e azienda calcolati nel database. Così il telefono non scarica migliaia di righe solo per sommarle.

### Fase 2: Un solo caricatore nel codice
In `src/lib/metricsEngine.ts`, oppure in un nuovo `src/lib/ordiniContabili.ts`:
- `caricaOrdiniContabili({ dal, al, clienteIds, aziendaIds, select })` legge da `ordini_contabili`, filtra su `data_rif`, è **sempre paginato** con `order("id")` e blocchi da 1.000, e **lancia l'errore** invece di restituire 0.
- Esporta `STATI_ESCLUSI` e `isCounted` (aggiungendo `deleted_at`) come **unica** costante: nessun'altra parte del codice riscrive l'elenco degli stati.
- Correggi il commento in testa a `metricsEngine.ts`.

### Fase 3: Spostare le pagine sul caricatore
In ordine di impatto:
1. `useAdvancedKPIStats.tsx`: query principale e le due query di confronto (righe 479, 505), con controllo errori.
2. `useKPIYoY.tsx`: `fetchAggregates` e il grafico annuale.
3. `useCommercialIntelligence.tsx`.
4. `useClienteOrdini` (`useClienti.tsx`) per i calcoli della scheda cliente. L'elenco ordini del cliente può continuare a mostrare anche annullati e stand-by, ma **mai** quelli nel cestino.
5. `useMappaClienti.tsx`, `Canvass.tsx`, `ConsorzioDettaglio.tsx`, `commercialIntelligenceEngine.ts`, `useOmaggiAutomatici.tsx`, `useClientCommercialData.tsx`.
6. `useOrdini.tsx`: l'elenco Ordini esclude il cestino (`deleted_at is null`).

Dashboard: il numero principale e il suo confronto devono venire dallo **stesso** calcolo. Oggi il valore corrente arriva da `useAdvancedKPIStats` e quello dell'anno prima da `useKPIYoY`.

### Fase 4: 2025 e scheda cliente (secondo le decisioni 3 e 4)
- Conversione di `clienti.fatturato_2025` in `statistiche_esterne`: script di **sola anteprima** prima, poi scrittura solo dopo il tuo OK.
- Scheda cliente: confronto "stessi giorni" e nessun anno scritto nel codice (`annoCorrente - 1`, mai `2025`).
- `useAdvancedKPIStats` righe 432–437: confronto con lo stesso periodo dell'anno prima da `useKPIYoY`, non con `fatturato_2025`.

### Fase 5: Pulizia
- Eliminare gli hook e i componenti morti elencati in P7.
- Se confermi: togliere da Analytics "Movimento clienti" e "Top in crescita/calo".
- Regola nuova in `AGENTS.md`: *"Ogni aggregato economico legge da `ordini_contabili` tramite il caricatore condiviso; vietato filtrare stati o cestino a mano."*

---

## 6. Test

Oggi `metricsEngine.ts` non ha nessun test. Servono questi:

**Unitari (vitest, dati finti solo in memoria)**
1. `isCounted`: annullato, stand-by e cestino esclusi; in attesa, spedito e completato contati.
2. `data_rif`: senza `data_ordine` usa `data_conferma`, poi `created_at`.
3. Caricatore: con 2.500 ordini simulati in blocchi la somma è completa (nessun taglio a 1.000), e un errore a metà viene lanciato, non trasformato in 0.
4. "Stessi giorni" dell'anno prima: casi 1–8 dicembre, 29 febbraio e **passaggio al 1° gennaio 2027** (la scheda cliente non deve dipendere dall'anno scritto nel codice).

**Coerenza (sullo stesso insieme di dati finti)**

5. Questi totali devono coincidere al centesimo:
   - fatturato della Dashboard;
   - somma dei mesi del grafico;
   - totale di Analytics;
   - somma per cliente;
   - somma per azienda;
   - somma per prodotto (con allocazione) più gli ordini senza righe.
6. Un ordine nel cestino non compare in nessuna delle somme del test 5.
7. Statistiche aziende: entrano nel fatturato ma non nel conteggio ordini, in tutte le pagine.

**Verifica sui dati veri (sola lettura, da lanciare nell'SQL editor di Supabase)**

```sql
-- Totali per anno secondo la regola unica: devono coincidere con Dashboard (Anno) e Analytics
select extract(year from data_rif) as anno,
       count(*)                     as ordini,
       round(sum(totale)::numeric, 2) as fatturato
from public.ordini_contabili
group by 1 order by 1;

-- Quanti ordini superano il limite di 1.000 per anno (verifica di P1)
select extract(year from coalesce(data_ordine, data_conferma, created_at::date)) as anno, count(*)
from public.ordini group by 1 order by 1;

-- Ordini nel cestino ancora presenti (verifica di P2)
select count(*), round(sum(totale)::numeric, 2) from public.ordini where deleted_at is not null;
```

---

## 7. Prompt pronto per Claude Code

> Lavora sul repo trade-triumph-app. Leggi prima `docs/piano-fatturato-unico.md` (questo documento) e `CLAUDE.md`.
>
> **Obiettivo:** tutte le pagine calcolano fatturato, ordini e confronti con UNA sola regola, come descritto nelle sezioni 5 e 6. Questo intervento è **autorizzato a modificare la logica di calcolo** (eccezione esplicita al vincolo di `CLAUDE.md` sui calcoli). Restano validi tutti gli altri vincoli: **nessun dato inventato, nessun record commerciale modificato o cancellato, nessun ordine creato**. La migrazione aggiunge solo una vista e corregge il trigger `update_cliente_stats`.
>
> **Decisioni già prese:** [incolla qui le tue risposte alle 4 domande della sezione 4].
>
> **Procedi per fasi (1→5), una alla volta.** Dopo ogni fase: `npm run build`, `npx vitest run`, `tsc --noEmit`. Fammi un riepilogo di cosa è cambiato in ogni pagina e prima/dopo dei totali sui dati dimostrativi. Scrivi prima i test della sezione 6: devono fallire sul codice di oggi (per i casi P1 e P2) e passare alla fine.
>
> La migrazione SQL non applicarla tu: preparala in `drizzle/migrations/` e dimmi quando devo applicarla in Lovable. Per la conversione di `fatturato_2025` (Fase 4) prepara solo l'anteprima: la scrittura la autorizzo io dopo aver controllato i valori.
>
> Alla fine aggiorna `AGENTS.md` con la regola della Fase 5 e il roadmap con le voci aperte.
