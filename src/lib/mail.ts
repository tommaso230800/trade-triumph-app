// Pagina Mail: tipi delle risposte del worker e testi dell'interfaccia.
import type { StatusTone } from "@/lib/orderStatus";
import type { RigaDaAbbinare } from "@/lib/agenteEmail";

export type CategoriaMail = "conferma" | "ordine" | "sollecito" | "documento" | "promemoria" | "altro";
export type StatoMail = "in_elaborazione" | "errore" | "da_abbinare" | "da_verificare" | "collegata" | "simulata" | "nessuna_azione" | "ignorata";
export type CodiceAzione = "riprova" | "abbina_ordine" | "seleziona_cliente" | "seleziona_mandante" | "abbina_prodotti" | "completa_bozza" | "controlla" | "verifica";
export type VistaMail = "oggi" | "tutte" | "da_verificare" | "da_abbinare" | "collegate" | "ignorate";

export type Collegamento = { tipo: "ordine" | "bozza" | "promemoria" | "documento" | "canvass"; id: string; etichetta: string; link: string; nota?: string };

export type MailRiepilogo = {
  id: string;
  casella: string;
  ricevuta: string;
  mittente: string | null;
  inoltrata_da: string | null;
  oggetto: string;
  mandante: { id: string; nome: string } | null;
  cliente: { id: string; nome: string } | null;
  categoria: CategoriaMail;
  categorie: CategoriaMail[];
  stato: StatoMail;
  azione: { codice: CodiceAzione; etichetta: string; motivo: string | null; link?: string } | null;
  dubbi: string[];
  collegamenti: Collegamento[];
  allegati: number;
  prova: boolean;
};

export type ConteggiMail = {
  tutte: number;
  intervento: number;
  da_verificare: number;
  da_abbinare: number;
  collegate: number;
  /** Mail ignorate (assente sui worker non aggiornati). */
  ignorate?: number;
  motivi: { codice: string; etichetta: string; n: number }[];
};

export type CandidatoOrdine = {
  id: string;
  codice: string | null;
  data: string;
  totale: number;
  punteggio: number;
  azienda_id?: string;
  cliente_id?: string;
  motivi?: string[];
  differenze?: string[];
  prodotti?: string;
};

export type AllegatoMail = {
  indice: number;
  nome: string;
  mime: string;
  dimensione: number;
  leggibile: boolean;
  motivo: string | null;
  tipo: string | null;
  numero: string | null;
  data: string | null;
  righe: number;
  riferimentoAmg: string | null;
  riferimentoOrdine: string | null;
  destinazione: string | null;
  imponibile: number | null;
};

export type AzioneMail = {
  chiave: string;
  tipo: string;
  titolo: string;
  dove: string | null;
  stato: string;
  da_verificare: string | null;
  visto: boolean;
  candidati: CandidatoOrdine[];
  abbinare: RigaDaAbbinare[];
  risultato: Record<string, unknown> | null;
  errore: string | null;
  correggibile: string[];
};

type Parte = { id: string; nome: string; motivi?: string[] } | null;
export type PropostaAi = { id: string; nome: string; citazione: string; fonte: string };

export type MailDettaglio = Omit<MailRiepilogo, "allegati"> & {
  destinatari: { a: string[]; cc: string[] } | null;
  testo: {
    nuovo: string;
    inoltro: { mittente: string | null; data: string | null; oggetto: string | null; testo: string } | null;
    citato: string;
  } | null;
  allegati: AllegatoMail[];
  analisi: {
    motivi: string[];
    segnali: string[];
    mandante: Parte;
    grossista: Parte;
    ruoli: { scrive?: string | null; inoltra?: string | null; vende?: string | null; acquista?: string | null; consegna?: string | null } | null;
    scadenza: { etichetta: string } | null;
    conflitto: { testo: { id: string; nome: string }; documento: { id: string; nome: string } } | null;
    /** Proposte dell'AI (facoltativa) con il brano della mail che le giustifica. */
    ai?: { mandante: PropostaAi | null; cliente: PropostaAi | null; scadenza: { citazione: string; fonte: string } | null } | null;
  } | null;
  correzioni: Record<string, unknown>;
  contenuto: boolean;
  azioni: AzioneMail[];
};

export const ETICHETTA_CATEGORIA: Record<CategoriaMail, string> = {
  conferma: "Conferma d'ordine",
  ordine: "Ordine",
  sollecito: "Sollecito",
  documento: "Listino o proposta",
  promemoria: "Promemoria o richiesta",
  altro: "Altro",
};

export const CATEGORIE_FILTRO: { value: CategoriaMail; label: string }[] = [
  { value: "conferma", label: "Conferme d'ordine" },
  { value: "ordine", label: "Ordini" },
  { value: "promemoria", label: "Promemoria e richieste" },
  { value: "documento", label: "Listini e proposte" },
  { value: "sollecito", label: "Solleciti" },
  { value: "altro", label: "Altro" },
];

export const STATO_MAIL: Record<StatoMail, { label: string; tone: StatusTone }> = {
  in_elaborazione: { label: "In elaborazione", tone: "info" },
  errore: { label: "Errore", tone: "danger" },
  da_abbinare: { label: "Da abbinare", tone: "warning" },
  da_verificare: { label: "Da verificare", tone: "warning" },
  collegata: { label: "Collegata", tone: "success" },
  simulata: { label: "Simulata", tone: "info" },
  nessuna_azione: { label: "Solo da leggere", tone: "neutral" },
  ignorata: { label: "Ignorata", tone: "neutral" },
};

const EURO = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });
export const euro = (n: number | null | undefined) => (n == null ? "N/D" : EURO.format(n));
export const dataBreve = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "N/D");

// ── Vista "Oggi": riepilogo delle mail in stile chat (solo conteggi reali) ──

/** Nome leggibile del mittente: "Mario Rossi <m@x.it>" → "Mario Rossi"; solo indirizzo → indirizzo. */
export function nomeMittente(mittente: string | null | undefined): string {
  const s = (mittente ?? "").trim();
  if (!s) return "Mittente N/D";
  const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(s);
  if (m) return m[1].trim() || m[2].trim();
  return s;
}

/** Chi ha scritto rispetto al CRM: mandante e/o cliente riconosciuti, oppure nessuno dei due. */
export function chiNelCrm(m: Pick<MailRiepilogo, "mandante" | "cliente">): { etichetta: string; nelCrm: boolean }[] {
  const out: { etichetta: string; nelCrm: boolean }[] = [];
  if (m.mandante) out.push({ etichetta: `Mandante · ${m.mandante.nome}`, nelCrm: true });
  if (m.cliente) out.push({ etichetta: `Cliente · ${m.cliente.nome}`, nelCrm: true });
  if (!out.length) out.push({ etichetta: "Non nel CRM", nelCrm: false });
  return out;
}

export const DA_SISTEMARE: StatoMail[] = ["errore", "da_abbinare", "da_verificare"];

export type RiepilogoOggi = {
  /** Mail arrivate nelle ultime 24 ore. */
  recenti: MailRiepilogo[];
  daSistemare: MailRiepilogo[];
  perCategoria: { categoria: CategoriaMail; n: number }[];
  fuoriCrm: number;
};

export function riepilogoOggi(mail: MailRiepilogo[], ora = new Date()): RiepilogoOggi {
  const limite = ora.getTime() - 24 * 3_600_000;
  const attive = mail.filter((m) => m.stato !== "ignorata");
  const recenti = attive.filter((m) => Date.parse(m.ricevuta) >= limite);
  const conta = new Map<CategoriaMail, number>();
  for (const m of recenti) conta.set(m.categoria, (conta.get(m.categoria) ?? 0) + 1);
  return {
    recenti,
    daSistemare: attive.filter((m) => DA_SISTEMARE.includes(m.stato)),
    perCategoria: [...conta.entries()].map(([categoria, n]) => ({ categoria, n })).sort((a, b) => b.n - a.n),
    fuoriCrm: recenti.filter((m) => !m.mandante && !m.cliente).length,
  };
}

const plurale = (n: number, uno: string, tanti: string) => `${n.toLocaleString("it-IT")} ${n === 1 ? uno : tanti}`;
const CATEGORIA_PLURALE: Record<CategoriaMail, [string, string]> = {
  conferma: ["conferma d'ordine", "conferme d'ordine"],
  ordine: ["ordine", "ordini"],
  sollecito: ["sollecito", "solleciti"],
  documento: ["listino o proposta", "listini o proposte"],
  promemoria: ["richiesta", "richieste"],
  altro: ["altra", "altre"],
};

/** Frase di apertura del riepilogo, composta solo dai conteggi. */
export function fraseRiepilogo(r: RiepilogoOggi): string {
  if (!r.recenti.length) return r.daSistemare.length ? "Nessuna mail di lavoro nuova nelle ultime 24 ore." : "Nessuna mail di lavoro nuova nelle ultime 24 ore e niente da sistemare.";
  const parti = r.perCategoria.map((c) => plurale(c.n, ...CATEGORIA_PLURALE[c.categoria]));
  const elenco = parti.length > 1 ? `${parti.slice(0, -1).join(", ")} e ${parti[parti.length - 1]}` : parti[0];
  const fuori = r.fuoriCrm ? ` ${r.fuoriCrm === r.recenti.length ? (r.fuoriCrm === 1 ? "Il mittente non è" : "Nessun mittente è") : plurale(r.fuoriCrm, "mittente non è", "mittenti non sono")} nel CRM.` : "";
  return `Nelle ultime 24 ore: ${plurale(r.recenti.length, "mail di lavoro", "mail di lavoro")} (${elenco}).${fuori}`;
}

export function saluto(ora = new Date()): string {
  const h = Number(new Intl.DateTimeFormat("it-IT", { hour: "2-digit", hour12: false, timeZone: "Europe/Rome" }).format(ora));
  return h < 13 ? "Buongiorno" : h < 18 ? "Buon pomeriggio" : "Buonasera";
}

/** Il riepilogo di oggi non deve ereditare filtri nascosti. */
export function parametriMail(f: { vista: VistaMail } & Record<string, string>) {
  const params = new URLSearchParams();
  if (f.vista !== "oggi") {
    for (const [k,v] of Object.entries(f)) {
      if (v && !(k === "vista" && v === "tutte")) params.set(k, v);
    }
  }
  return params.toString();
}
