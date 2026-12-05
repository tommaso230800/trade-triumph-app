// Classificazione a regole: prima che tipo di posta è (lavoro, personale,
// pubblicità, informativa), poi quali richieste o documenti contiene. Una
// mail può contenere più cose (es. listino + richiesta di risposta).
// Il testo è sempre trattato come dato: nessuna frase della mail cambia le
// regole o i permessi del bot.

import { senzaAccenti } from "./date.ts";

export type Categoria = "lavoro" | "personale" | "pubblicita" | "informativa";
export type Segnale =
  | "ordine"
  | "conferma"
  | "proforma"
  | "listino"
  | "catalogo"
  | "canvass"
  | "proposta"
  | "sollecito"
  | "campionatura"
  | "ritiro"
  | "prezzo_disponibilita"
  | "richiesta";

export type Classificazione = { categoria: Categoria; segnali: Segnale[]; motivi: string[] };

export type InputClassifica = {
  oggetto: string;
  /** Parte nuova (o testo inoltrato): la cronologia citata è esclusa. */
  testo: string;
  allegati: { nome: string; testo: string; commerciale: boolean }[];
  intestazioni: Record<string, string>;
  /** Il mittente effettivo è una mandante, un cliente o un collega di AMG. */
  mittenteNoto: boolean;
  /** Nel testo o negli allegati compare una mandante o un cliente AMG. */
  entitaNote: boolean;
};

const t = (s: string) => senzaAccenti(s.toLowerCase());

const VERBI = "(sentire|chiamare|contattare|mandare|mandarmi|mandarci|inviare|inviarmi|inviarci|verificare|controllare|rispondere|confermare|confermarmi|organizzare|passare|fare|darmi|darci|farmi|farci|aggiornare|aggiornarmi|girare|girarmi|preparare|fissare|programmare|sollecitare)";
const RICHIESTA = new RegExp(
  [
    "\\b(fammi|fatemi|mi fai|mi fate|fagli|fategli) sapere\\b",
    "\\b(attendo|attendiamo|aspetto|aspettiamo|in attesa di) (un |vs\\.? |vostro |tuo |vostra |tua |una )?(riscontro|risposta|conferma|aggiornamento)",
    "\\b(aggiornami|aggiornaci|ci aggiorni|mi aggiorni|tienimi aggiornat)",
    `\\b(puoi|potresti|potete|potreste|riesci a|riuscite a|ti chiedo di|vi chiedo di|ti chiediamo di|vi chiediamo di|ti prego di|vi preghiamo di|ricordati di|ricordatevi di|devi|dovresti|dovete|serve che tu|bisogna) ${VERBI}\\b`,
    "\\b(senti|sentite|chiama|chiamate|contatta|contattate|rispondi|rispondete|mandami|mandaci|inviami|inviaci|girami|confermami|confermaci|dammi|dacci) ",
    "\\b(mi mandi|mi invii|mi giri|mi confermi|mi dici|ci dici|ci confermi|ci mandi|ci invii)\\b",
    "\\b(richiediamo|vi richiediamo|ti richiediamo|si richiede) (un |una |il |la )?(riscontro|risposta|conferma|vostro|vostra)",
  ].join("|"),
);

export function classifica(input: InputClassifica): Classificazione {
  const ogg = t(input.oggetto);
  const corpo = t(input.testo);
  const nomiAllegati = input.allegati.map((a) => t(a.nome)).join(" ");
  const testoAllegati = input.allegati.filter((a) => a.commerciale).map((a) => t(a.testo)).join("\n");
  const tutto = `${ogg}\n${corpo}\n${nomiAllegati}\n${testoAllegati}`;
  const motivi: string[] = [];
  const segnali = new Set<Segnale>();
  const commerciali = input.allegati.some((a) => a.commerciale);

  // In una risposta l'oggetto ripete la conversazione: non basta a creare una nuova attività.
  const oggAttivita = /^\s*(r|re|ris|aw|rif)\s*:/i.test(input.oggetto) ? "" : ogg;
  const intest = Object.fromEntries(Object.entries(input.intestazioni).map(([k, v]) => [k.toLowerCase(), String(v)]));
  const massiva = !!intest["list-unsubscribe"] || /bulk|list/.test(intest["precedence"] ?? "") || /\b(newsletter|unsubscribe|disiscriviti|annulla l.iscrizione|cancella l.iscrizione)\b/.test(corpo);

  // "Attendo conferma ordine" è una richiesta di conferma, non una conferma ricevuta.
  const senzaAttesa = (x: string) => x.replace(/\b(attendo|attendiamo|aspetto|aspettiamo|in attesa (di|della)|richiedo|richiediamo|inviateci|inviatemi|mandateci|mandatemi|vi chiedo|vi chiediamo|chiedo|serve) (la |una |vs\.? |vostra |cortese |gentile )*conferma\s+(d[' ]?)?ordine/g, " ");
  // Documenti e richieste commerciali (solo testo nuovo, oggetto e allegati).
  if (/conferma\s+d[' ]?ordine|conferma\s+ordine|order confirmation|confermiamo (il |l[' ])?(vs\.? |vostro |tuo )?ordine|abbiamo (ricevuto e )?(preso in carico|confermato) (il |l[' ])?(vs\.? |vostro |tuo )?ordine/.test(senzaAttesa(tutto))) segnali.add("conferma");
  if (/pro-?\s?forma/.test(tutto)) segnali.add("proforma");
  if (
    !segnali.has("conferma") &&
    !segnali.has("proforma") &&
    (/\b(nuovo ordine|ordine n|ordine nr|ordine del|vi (invio|inviamo|trasmetto|trasmettiamo|giro|giriamo) (l[' ]|il |il seguente |questo |un )?(nuovo )?ordine|in allegato (l[' ])?ordine|ordinativo|ordine (cliente|da|per)|ordine\s*[:#])/.test(`${ogg}\n${corpo}`) ||
      /^((r|re|i|fw|fwd|tr)\s*:\s*)*ordine\b/.test(ogg) ||
      /(^|\n)\s*ordine(\s+d[' ]?acquisto)?\s*(n\.|nr|numero|n°)/.test(testoAllegati) ||
      /\bordine\b/.test(nomiAllegati))
  )
    segnali.add("ordine");
  if (/\blistino\b|\blistini\b|price ?list/.test(`${ogg}\n${corpo}\n${nomiAllegati}`)) segnali.add("listino");
  if (/\bcatalogo\b|\bcataloghi\b|portafoglio prodotti|brochure|schede prodotto|catalog\b/.test(`${ogg}\n${corpo}\n${nomiAllegati}`)) segnali.add("catalogo");
  if (/\bcanvass?\b|\bpromozione\b|\bpromozioni\b|\bpromo\b|operazione a premi|sconto in fattura dal|attivita promozionale/.test(`${ogg}\n${corpo}\n${nomiAllegati}`)) segnali.add("canvass");
  if (/proposta commerciale|offerta commerciale|condizioni (riservate|commerciali)|proposta di (collaborazione|listino|inserimento)|offerta riservata/.test(tutto)) segnali.add("proposta");
  if (/\bsollecit|\binsolut|fattur\w* (scadut|non pagat|insolut|da saldare)|mancato pagamento|saldo (della )?fattura|estratto conto|pagamento (scaduto|in ritardo|non ancora ricevuto)/.test(tutto)) segnali.add("sollecito");
  if (/campionatur|\bcampioni\b|\bcampione\b|degustazion/.test(`${oggAttivita}\n${corpo}`)) segnali.add("campionatura");
  if (/ritiro merce|ritirare (la )?merce|\breso\b|\bresi\b|ritiro (del|dei|della)/.test(`${oggAttivita}\n${corpo}`)) segnali.add("ritiro");
  if (/richiesta (di )?(prezzo|quotazione|preventivo|disponibilita)|(avete|c.e|verificar\w*|chiede\w*|saper\w*|chiedo|indicar\w*) (la |una )?(vostra |tua |vs\.? )?disponibilita|disponibilita\s*\?|\bquotazione\b|\bpreventivo\b|quanto costa|che prezzo/.test(`${oggAttivita}\n${corpo}`)) segnali.add("prezzo_disponibilita");
  if (RICHIESTA.test(corpo)) segnali.add("richiesta");

  const lavoroForte = segnali.has("ordine") || segnali.has("conferma") || segnali.has("proforma") || segnali.has("listino") || segnali.has("sollecito");
  let categoria: Categoria;
  if (input.mittenteNoto || input.entitaNote) {
    categoria = segnali.size === 0 ? "informativa" : "lavoro";
    if (input.mittenteNoto) motivi.push("mittente noto in AMG");
    if (input.entitaNote) motivi.push("mandante o cliente AMG citato");
  } else if (massiva) {
    categoria = "pubblicita";
    motivi.push("invio massivo (newsletter)");
  } else if (lavoroForte && commerciali) {
    // Documento commerciale da un mittente non ancora in anagrafica: lavoro, da verificare.
    categoria = "lavoro";
    motivi.push("documento commerciale da mittente non in anagrafica");
  } else {
    categoria = "personale";
    motivi.push("mittente e contenuto estranei alle anagrafiche AMG");
  }
  if (categoria === "pubblicita" || categoria === "personale") segnali.clear();
  return { categoria, segnali: [...segnali], motivi };
}
