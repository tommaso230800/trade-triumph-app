/**
 * Clienti degli ordini Ricola 2026 non presenti nel CRM (08/12/2026), con i dati
 * trovati su elenchi aziendali pubblici (fonte indicata per ognuno). Nessun dato
 * dedotto: dove la fonte non lo riporta il campo è null (N/D). Le partite IVA
 * superano il controllo della cifra di verifica e il codice ufficio corrisponde
 * alla provincia della sede.
 * `sedi`: destinatario|località come nel file del portale (stessa chiave del pannello).
 */
export type ClienteRicolaDaCreare = {
  sedi: string[];
  nome: string;
  partita_iva: string | null;
  indirizzo: string | null;
  cap: string | null;
  citta: string;
  provincia: string;
  telefono: string | null;
  fonte: string;
};

export const CLIENTI_RICOLA_DA_CREARE: ClienteRicolaDaCreare[] = [
  {
    sedi: ["GIMA s.r.l.|RIGUTINO - AREZZO"],
    nome: "GIMA S.R.L.",
    partita_iva: "01310600513",
    indirizzo: "Loc. Rigutino Ovest",
    cap: null,
    citta: "Arezzo",
    provincia: "AR",
    telefono: null,
    fonte: "reportaziende.it, beverfood.com (ingrosso dolciumi, Rigutino Ovest)",
  },
  {
    sedi: ["CRISTIANINI ALFREDO|S. ANGELO"],
    nome: "CRISTIANINI ALFREDO DI CRISTIANINI FLAVIA & C. S.N.C.",
    partita_iva: "01998460461",
    indirizzo: "Via dell'Amore 170, S. Angelo in Campo",
    cap: null,
    citta: "Lucca",
    provincia: "LU",
    telefono: null,
    fonte: "paginegialle.it (dolciumi, ingrosso)",
  },
  {
    sedi: ["G&D FOOD AND BEVERAGE|LUCCA"],
    nome: "G & D FOOD AND BEVERAGE SRL",
    partita_iva: "02446710465",
    indirizzo: "Via Provinciale S. Alessio 1763/G",
    cap: "55100",
    citta: "Lucca",
    provincia: "LU",
    telefono: null,
    fonte: "topaziende.quotidiano.net",
  },
  {
    sedi: ["MICHELE FINESCHI|SIENA"],
    nome: "FINESCHI MICHELE",
    partita_iva: null,
    indirizzo: null,
    cap: null,
    citta: "Siena",
    provincia: "SI",
    telefono: null,
    fonte: "informazione-aziende.it (ditta individuale, ingrosso alimentari; partita IVA non leggibile)",
  },
  {
    sedi: ["MACHETTI MASSIMO|GROSSETO"],
    nome: "MACHETTI MASSIMO",
    partita_iva: "00780740536",
    indirizzo: "Via dello Zircone 29",
    cap: "58100",
    citta: "Grosseto",
    provincia: "GR",
    telefono: null,
    fonte: "kompass.com, reportaziende.it (agente prodotti alimentari e tabacco)",
  },
  {
    sedi: [
      "SERENISSIMA RISTORAZIONE SPA|MONTEPULCIANO",
      "SERENISSIMA RISTORAZIONE SPA|PISA",
      "SERENISSIMA RISTORAZIONE SPA|POGGIBONSI",
      "SERENISSIMA RISTORAZIONE SPA|PIOMBINO",
      "SERENISSIMA RISTORAZIONE SPA|PONTEDERA",
      "ZZ SERENISSIMA RISTORAZIONE SPA|FIRENZE",
    ],
    nome: "SERENISSIMA RISTORAZIONE SPA",
    partita_iva: "01617950249",
    indirizzo: "Viale della Scienza 26",
    cap: "36100",
    citta: "Vicenza",
    provincia: "VI",
    telefono: null,
    fonte: "informazione-aziende.it, bilancio sociale grupposerenissima.it (sede legale)",
  },
  {
    sedi: ["MAURONE SRL|PISA"],
    nome: "MAURONE SRL",
    partita_iva: "00679480509",
    indirizzo: "Piazza Stazione",
    cap: "56125",
    citta: "Pisa",
    provincia: "PI",
    telefono: null,
    fonte: "impresaitalia.info (tabaccheria)",
  },
  {
    sedi: ["VENTURINI GIULIANO DI VENTURINI MASSIMO|LAMPORECCHIO"],
    nome: "VENTURINI GIULIANO DI VENTURINI MASSIMO",
    partita_iva: null,
    indirizzo: "Via Cerbaia 23",
    cap: "51035",
    citta: "Lamporecchio",
    provincia: "PT",
    telefono: "0573 82133",
    fonte: "beverfood.com, forst.it, horeca.it (ingrosso bevande e alimentari; partita IVA non trovata)",
  },
  {
    sedi: ["TABACCHERIA ROSMINI SRL|AREZZO"],
    nome: "TABACCHERIA ROSMINI SRL",
    partita_iva: "01979190517",
    indirizzo: "Piazzale della Repubblica 1",
    cap: "52100",
    citta: "Arezzo",
    provincia: "AR",
    telefono: null,
    fonte: "topaziende.quotidiano.net",
  },
];
