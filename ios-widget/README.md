# Widget iPhone — AMG HORECA

Widget per la Home dell'iPhone (WidgetKit). Mostra:

- **Piccolo:** fatturato del mese con la variazione rispetto all'anno scorso, ordini in attesa e ora dell'ultimo aggiornamento. Un tocco apre la Dashboard.
- **Medio:** in più i promemoria di oggi e tre pulsanti: **Ordine** (nuovo ordine), **Cerca** (ricerca globale) e **Promemoria** (nuovo promemoria).

## Come funziona (e perché è sicuro)

- Il widget **non legge il database e non ha credenziali.** Mostra solo i numeri che l'app ha già calcolato in Dashboard con il periodo «Mese» (stessa fonte, stessi numeri).
- L'app li passa al widget con il plugin `WidgetAMG` e il gruppo di app `group.com.amg.horeca`.
- I numeri si aggiornano **ogni volta che apri la Dashboard dell'app**. Sul widget l'indicazione «agg. 14:32» dice quanto sono freschi.
- Quando esci dall'account, il widget si svuota.
- I pulsanti aprono l'app con i link `amghoreca://…`. L'app accetta solo questi percorsi (`src/lib/widgetIphone.ts`):

| Link | Pagina |
|---|---|
| `amghoreca://dashboard` | Dashboard |
| `amghoreca://ordini/nuovo` | Nuovo ordine |
| `amghoreca://ordini/in-attesa` | Ordini |
| `amghoreca://cerca` | Ricerca globale |
| `amghoreca://promemoria` | Promemoria |
| `amghoreca://promemoria/nuovo` | Nuovo promemoria |

## Cosa serve

- Un Mac con Xcode 15 o successivo (16 consigliato).
- Un account Apple Developer (99 €/anno) per installare l'app sull'iPhone con TestFlight. Per una prova sul tuo telefono collegato via cavo basta un Apple ID gratuito, ma l'app scade dopo 7 giorni e i gruppi di app possono non essere disponibili.
- iPhone con iOS 17 o successivo, perché i pulsanti dentro il widget lo richiedono.

## Procedura sul Mac (una volta sola)

1. **Genera il progetto iOS** dalla cartella del repository:
   ```bash
   npm install
   npm run build
   CAPACITOR_PROD=1 npx cap add ios
   CAPACITOR_PROD=1 npx cap sync ios
   npx cap open ios
   ```
2. **Plugin nell'app.** In Xcode, trascina `ios-widget/App/WidgetAMGPlugin.swift` e `ios-widget/App/MainViewController.swift` dentro il gruppo **App**, con il target **App** spuntato.
3. **Controller principale.** Apri `App/Main.storyboard`, seleziona il *Bridge View Controller* e, nell'Identity Inspector, imposta **Class = `MainViewController`** e **Module = App**.
4. **Link `amghoreca://`.** Target App → Info → URL Types → **+**:
   - Identifier `com.amg.horeca`
   - URL Schemes `amghoreca`
5. **Gruppo di app per l'app.** Target App → Signing & Capabilities:
   - scegli il tuo Team;
   - **+ Capability → App Groups**;
   - aggiungi `group.com.amg.horeca`.
6. **Crea il widget.** File → New → Target → **Widget Extension**:
   - Product Name `AMGWidget`;
   - togli la spunta da *Include Live Activity* e *Include Configuration App Intent*;
   - Finish, e se chiede di attivare lo schema scegli *Activate*.
7. **Codice del widget.** Nel nuovo gruppo **AMGWidget** cancella i file Swift generati da Xcode (tranne `Assets.xcassets` e `Info.plist`). Poi trascina `ios-widget/AMGWidget/AMGWidget.swift` con il solo target **AMGWidgetExtension** spuntato.
8. **Gruppo di app per il widget.** Target AMGWidgetExtension → Signing & Capabilities:
   - stesso Team;
   - **+ App Groups**, spunta `group.com.amg.horeca`;
   - in General, imposta *Minimum Deployments* a **iOS 17.0**.
9. **Prova.** Collega l'iPhone, seleziona lo schema **App** e premi ▶︎.
   - Apri l'app, accedi e vai in Dashboard sul periodo «Mese».
   - Torna alla Home: tieni premuto → **+** → cerca «AMG HORECA» → aggiungi il widget piccolo o medio.
10. **TestFlight.** Product → Archive → Distribute App → App Store Connect.

## Note

- Se il widget dice «Apri l'app per vedere i dati del mese», l'app non ha ancora passato i dati. Apri la Dashboard con il periodo «Mese».
- Con `CAPACITOR_PROD=1` l'app usa i file compilati (`dist/`). Senza, carica l'anteprima Lovable: va bene per provare, non per la pubblicazione.
- Dopo ogni modifica al codice web: `npm run build && CAPACITOR_PROD=1 npx cap sync ios`, poi ▶︎ in Xcode.
