/**
 * Chat per cliente con l'assistente AI.
 *
 * La funzione server `chat-cliente` risponde e propone azioni; qui le si
 * controlla (date, orari, recapiti) prima di salvarle nelle tabelle che
 * esistono già: ai_promemoria, eventi, client_notes, client_visits,
 * competitor_products (prodotti della concorrenza, scheda Visite → Concorrenza).
 * Gli aggiornamenti dell'anagrafica non si salvano mai da soli: restano
 * "da confermare" finché l'agente non tocca Conferma.
 *
 * Nessun dato inventato: la scheda mandata all'AI contiene solo valori del CRM,
 * e ciò che manca è scritto "N/D".
 */
import { formatEuro } from "./format";
import { risolviOrdine, type OrdineChat, type ProdottoCatalogo } from "./chatDossier";

export type TipoAzione = "promemoria" | "appuntamento" | "nota" | "visita" | "aggiorna_cliente" | "ordine" | "concorrenza";
export type CategoriaNota = "payment" | "objections" | "preferences" | "general";
export type EsitoVisita = "ordine_fatto" | "preventivo" | "problematiche" | "da_ricontattare" | "visita_conoscitiva" | "altro";
export type CampoCliente = "telefono" | "email" | "pec" | "indirizzo" | "cap" | "citta" | "provincia" | "partita_iva" | "codice_sdi";

/** Azione come arriva dall'AI: campi liberi, tutti da controllare. */
export interface AzioneAI {
  tipo?: unknown;
  titolo?: unknown;
  testo?: unknown;
  data?: unknown;
  ora?: unknown;
  ora_fine?: unknown;
  luogo?: unknown;
  priorita?: unknown;
  categoria?: unknown;
  esito?: unknown;
  azioni_future?: unknown;
  campo?: unknown;
  valore?: unknown;
  /** Solo ordini: azienda e righe dette a parole (prodotto, cartoni, pezzi). */
  azienda?: unknown;
  righe?: unknown;
  /** Solo concorrenza: prodotto, marca, formato, prezzo €/pz, fornitore, nostra alternativa. */
  nome?: unknown;
  marca?: unknown;
  formato?: unknown;
  prezzo?: unknown;
  fornitore?: unknown;
  prodotto_id?: unknown;
}

/** Prodotto della concorrenza detto dall'agente (tabella competitor_products). */
export type ConcorrenzaChat = {
  tipo: "concorrenza";
  nome: string;
  marca: string | null;
  formato: string | null;
  prezzo: number | null;
  fornitore: string | null;
  note: string | null;
  /** Nostra alternativa trovata dall'assistente nel catalogo (controllata prima di salvare). */
  nostro_prodotto_id: string | null;
  /** Valori della scheda già esistente che è stata aggiornata: servono ad Annulla. */
  precedente?: Record<string, unknown> | null;
};

export type AzioneValida =
  | { tipo: "promemoria"; titolo: string; descrizione: string | null; data: string; ora: string | null; priorita: "alta" | "media" | "bassa" }
  | { tipo: "appuntamento"; titolo: string; descrizione: string | null; data: string; ora: string | null; ora_fine: string | null; luogo: string | null }
  | { tipo: "nota"; testo: string; categoria: CategoriaNota }
  | { tipo: "visita"; data: string; titolo: string | null; esito: EsitoVisita | null; note: string | null; azioni_future: string | null }
  | { tipo: "aggiorna_cliente"; campo: CampoCliente; valore: string; precedente: string | null }
  | OrdineChat
  | ConcorrenzaChat;

export type StatoAzione = "salvato" | "annullato" | "da_confermare" | "confermato" | "scartato" | "errore";

/** Azione registrata nel messaggio dell'assistente (colonna jsonb `azioni`). */
export interface AzioneChat {
  tipo: TipoAzione;
  stato: StatoAzione;
  /** id della riga creata (promemoria, evento, nota, visita); null se non salvata. */
  record_id: string | null;
  dati: AzioneValida | null;
  /** Perché non è stata salvata (scartata o errore). */
  motivo?: string | null;
}

export const ETICHETTA_TIPO: Record<TipoAzione, string> = {
  promemoria: "Promemoria",
  appuntamento: "Appuntamento",
  nota: "Nota",
  visita: "Visita",
  aggiorna_cliente: "Anagrafica",
  ordine: "Ordine",
  concorrenza: "Concorrenza",
};

export const ETICHETTA_CATEGORIA: Record<CategoriaNota, string> = {
  payment: "Pagamenti",
  objections: "Obiezioni",
  preferences: "Preferenze",
  general: "Generale",
};

export const ETICHETTA_ESITO: Record<EsitoVisita, string> = {
  ordine_fatto: "Ordine fatto",
  preventivo: "Preventivo",
  problematiche: "Problematiche",
  da_ricontattare: "Da ricontattare",
  visita_conoscitiva: "Visita conoscitiva",
  altro: "Altro",
};

export const ETICHETTA_CAMPO: Record<CampoCliente, string> = {
  telefono: "Telefono",
  email: "Email",
  pec: "PEC",
  indirizzo: "Indirizzo",
  cap: "CAP",
  citta: "Città",
  provincia: "Provincia",
  partita_iva: "P.IVA",
  codice_sdi: "Codice SDI",
};

const TIPI: TipoAzione[] = ["promemoria", "appuntamento", "nota", "visita", "aggiorna_cliente", "ordine", "concorrenza"];
const CATEGORIE: CategoriaNota[] = ["payment", "objections", "preferences", "general"];
const ESITI = Object.keys(ETICHETTA_ESITO) as EsitoVisita[];
const CAMPI = Object.keys(ETICHETTA_CAMPO) as CampoCliente[];

const testo = (v: unknown, max = 500): string | null => {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Prezzo a pezzo detto dall'agente ("1,70", 1.7, "1,70 €"): positivo e plausibile, altrimenti null. */
export function prezzoValido(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/[€\s]/g, "").replace(",", ".")) : NaN;
  return Number.isFinite(n) && n > 0 && n < 100_000 ? Math.round(n * 10000) / 10000 : null;
}

/** "YYYY-MM-DD" di una data reale del calendario, altrimenti null. */
export function dataValida(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return m[0];
}

/** "HH:MM" valido (accetta anche "9:30" e "09.30"), altrimenti null. */
export function oraValida(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = /^(\d{1,2})[:.](\d{2})(?::\d{2})?$/.exec(v.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}

const aggiungiGiorni = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Primo giorno lavorativo dopo `oggi` (salta sabato e domenica). */
export function prossimoLavorativo(oggi: string): string {
  let d = aggiungiGiorni(oggi, 1);
  for (;;) {
    const g = new Date(`${d}T12:00:00Z`).getUTCDay();
    if (g !== 0 && g !== 6) return d;
    d = aggiungiGiorni(d, 1);
  }
}

/** Data di oggi sul dispositivo, "YYYY-MM-DD". */
export function oggiLocale(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

type ClienteAnagrafica = Partial<Record<CampoCliente, string | null>>;

/** Normalizza il valore di un campo anagrafico; null se non è un valore accettabile. */
export function valoreCampo(campo: CampoCliente, v: unknown): string | null {
  const t = testo(v, 200);
  if (!t) return null;
  switch (campo) {
    case "telefono": {
      const pulito = t.replace(/[^\d+ ]/g, "").replace(/\s+/g, " ").trim();
      return pulito.replace(/\D/g, "").length >= 6 ? pulito : null;
    }
    case "email":
    case "pec": {
      const e = t.toLowerCase().replace(/\s/g, "");
      return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(e) ? e : null;
    }
    case "cap":
      return /^\d{5}$/.test(t.replace(/\s/g, "")) ? t.replace(/\s/g, "") : null;
    case "provincia": {
      const p = t.replace(/[().\s]/g, "").toUpperCase();
      return /^[A-Z]{2}$/.test(p) ? p : null;
    }
    case "partita_iva": {
      const p = t.toUpperCase().replace(/^IT/, "").replace(/\D/g, "");
      return /^\d{11}$/.test(p) ? p : null;
    }
    case "codice_sdi": {
      const c = t.toUpperCase().replace(/\s/g, "");
      return /^[A-Z0-9]{7}$/.test(c) ? c : null;
    }
    default:
      return t;
  }
}

/** Aziende e catalogo per trasformare un ordine detto a parole in righe del modulo. */
export type CatalogoOrdini = { aziende: { id: string; nome: string }[]; prodotti: ProdottoCatalogo[]; acquistati?: Set<string> };

export type EsitoNormalizzazione = { ok: true; azione: AzioneValida } | { ok: false; tipo: TipoAzione | null; motivo: string };

/**
 * Controlla un'azione proposta dall'AI.
 * - promemoria: senza data → primo giorno lavorativo; data passata → scartato
 * - appuntamento: data obbligatoria, non nel passato
 * - visita: data mancante → oggi; data futura → scartata (è un resoconto)
 * - anagrafica: valore valido e diverso da quello attuale
 */
export function normalizzaAzione(
  raw: AzioneAI,
  oggi: string,
  cliente: ClienteAnagrafica = {},
  catalogo?: CatalogoOrdini | null,
): EsitoNormalizzazione {
  const tipo = TIPI.includes(raw?.tipo as TipoAzione) ? (raw.tipo as TipoAzione) : null;
  if (!tipo) return { ok: false, tipo: null, motivo: "Tipo non riconosciuto" };
  const limite = aggiungiGiorni(oggi, 730);

  if (tipo === "ordine") {
    if (!catalogo) return { ok: false, tipo, motivo: "Catalogo non disponibile: usa Nuovo ordine" };
    const esito = risolviOrdine(raw, catalogo.aziende, catalogo.prodotti, catalogo.acquistati);
    if (esito.ok === false) return { ok: false, tipo, motivo: (esito as { motivo: string }).motivo };
    return { ok: true, azione: esito.ordine };
  }

  if (tipo === "concorrenza") {
    const marca = testo(raw.marca, 120);
    const nome = testo(raw.nome, 160) ?? testo(raw.titolo, 160) ?? marca;
    if (!nome) return { ok: false, tipo, motivo: "Manca il prodotto della concorrenza" };
    return {
      ok: true,
      azione: {
        tipo,
        nome,
        marca: marca && marca !== nome ? marca : null,
        formato: testo(raw.formato, 60),
        prezzo: prezzoValido(raw.prezzo),
        fornitore: testo(raw.fornitore, 160),
        note: testo(raw.testo, 1000),
        nostro_prodotto_id: typeof raw.prodotto_id === "string" && UUID.test(raw.prodotto_id.trim()) ? raw.prodotto_id.trim().toLowerCase() : null,
      },
    };
  }

  if (tipo === "promemoria") {
    const titolo = testo(raw.titolo, 120) ?? testo(raw.testo, 120);
    if (!titolo) return { ok: false, tipo, motivo: "Manca cosa ricordare" };
    const data = dataValida(raw.data) ?? prossimoLavorativo(oggi);
    if (data < oggi) return { ok: false, tipo, motivo: "La data è già passata" };
    if (data > limite) return { ok: false, tipo, motivo: "Data troppo lontana" };
    const priorita = raw.priorita === "alta" || raw.priorita === "bassa" ? raw.priorita : "media";
    const descrizione = testo(raw.testo, 1000);
    return {
      ok: true,
      azione: { tipo, titolo, descrizione: descrizione && descrizione !== titolo ? descrizione : null, data, ora: oraValida(raw.ora), priorita },
    };
  }

  if (tipo === "appuntamento") {
    const data = dataValida(raw.data);
    if (!data) return { ok: false, tipo, motivo: "Manca il giorno dell'appuntamento" };
    if (data < oggi) return { ok: false, tipo, motivo: "La data è già passata" };
    if (data > limite) return { ok: false, tipo, motivo: "Data troppo lontana" };
    const ora = oraValida(raw.ora);
    const fine = oraValida(raw.ora_fine);
    const descrizione = testo(raw.testo, 1000);
    const titolo = testo(raw.titolo, 120) ?? "Appuntamento";
    return {
      ok: true,
      azione: {
        tipo,
        titolo,
        descrizione: descrizione && descrizione !== titolo ? descrizione : null,
        data,
        ora,
        ora_fine: ora && fine && fine > ora ? fine : null,
        luogo: testo(raw.luogo, 200),
      },
    };
  }

  if (tipo === "nota") {
    const t = testo(raw.testo, 2000) ?? testo(raw.titolo, 2000);
    if (!t) return { ok: false, tipo, motivo: "Nota vuota" };
    const categoria = CATEGORIE.includes(raw.categoria as CategoriaNota) ? (raw.categoria as CategoriaNota) : "general";
    return { ok: true, azione: { tipo, testo: t, categoria } };
  }

  if (tipo === "visita") {
    const data = dataValida(raw.data) ?? oggi;
    if (data > oggi) return { ok: false, tipo, motivo: "Una visita futura va messa come appuntamento" };
    const esito = ESITI.includes(raw.esito as EsitoVisita) ? (raw.esito as EsitoVisita) : null;
    const note = testo(raw.testo, 2000);
    const titolo = testo(raw.titolo, 120);
    if (!note && !esito && !titolo) return { ok: false, tipo, motivo: "Visita senza contenuto" };
    return { ok: true, azione: { tipo, data, titolo, esito, note, azioni_future: testo(raw.azioni_future, 1000) } };
  }

  // aggiorna_cliente
  const campo = CAMPI.includes(raw.campo as CampoCliente) ? (raw.campo as CampoCliente) : null;
  if (!campo) return { ok: false, tipo, motivo: "Campo anagrafico non riconosciuto" };
  const valore = valoreCampo(campo, raw.valore);
  if (!valore) return { ok: false, tipo, motivo: `${ETICHETTA_CAMPO[campo]} non valido` };
  const attuale = cliente[campo] ?? null;
  const confronta = (s: string) => s.toLowerCase().replace(/\s/g, "");
  if (attuale && confronta(attuale) === confronta(valore)) return { ok: false, tipo, motivo: `${ETICHETTA_CAMPO[campo]} già uguale in anagrafica` };
  return { ok: true, azione: { tipo, campo, valore, precedente: attuale } };
}

/** Normalizza tutte le azioni dell'AI, togliendo i doppioni nello stesso messaggio. */
export function normalizzaAzioni(raw: unknown, oggi: string, cliente: ClienteAnagrafica = {}, catalogo?: CatalogoOrdini | null): AzioneChat[] {
  if (!Array.isArray(raw)) return [];
  const viste = new Set<string>();
  const out: AzioneChat[] = [];
  for (const r of raw.slice(0, 8)) {
    const esito = normalizzaAzione((r ?? {}) as AzioneAI, oggi, cliente, catalogo);
    if (esito.ok === false) {
      const scarto = esito as Extract<EsitoNormalizzazione, { ok: false }>;
      if (scarto.tipo) out.push({ tipo: scarto.tipo, stato: "scartato", record_id: null, dati: null, motivo: scarto.motivo });
      continue;
    }
    const chiave = JSON.stringify(esito.azione).toLowerCase();
    if (viste.has(chiave)) continue;
    viste.add(chiave);
    out.push({
      tipo: esito.azione.tipo,
      // Anagrafica e ordini non si salvano da soli: li conferma l'agente.
      stato: esito.azione.tipo === "aggiorna_cliente" || esito.azione.tipo === "ordine" ? "da_confermare" : "salvato",
      record_id: null,
      dati: esito.azione,
    });
  }
  return out;
}

export type RigaConcorrenza = {
  cliente_id: string;
  nome: string;
  marca: string | null;
  formato: string | null;
  prezzo_acquisto?: number;
  agente_concorrente?: string | null;
  note?: string | null;
  nostro_prodotto_id?: string | null;
  stato?: string;
  priorita?: string;
};

/** Riga per competitor_products: solo i campi detti (un prezzo non detto resta com'era o a 0 = non indicato). */
export function rigaConcorrenza(a: ConcorrenzaChat, clienteId: string): RigaConcorrenza {
  const r: RigaConcorrenza = { cliente_id: clienteId, nome: a.nome, marca: a.marca, formato: a.formato, stato: "da_attaccare", priorita: "media" };
  if (a.prezzo != null) r.prezzo_acquisto = a.prezzo;
  if (a.fornitore) r.agente_concorrente = a.fornitore;
  if (a.note) r.note = a.note;
  if (a.nostro_prodotto_id) r.nostro_prodotto_id = a.nostro_prodotto_id;
  return r;
}

/** Stessa scheda concorrenza: stesso prodotto e stessa marca (maiuscole, spazi e accenti esclusi). */
export function stessaConcorrenza(a: { nome: string; marca: string | null }, b: { nome: string; marca: string | null }): boolean {
  const n = (t: string | null) => (t ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  return n(a.nome) === n(b.nome) && n(a.marca) === n(b.marca);
}

/** Istante ISO dal giorno e dall'ora locali (ora predefinita 9:00). */
export function istanteLocale(data: string, ora: string | null): string {
  const [y, m, d] = data.split("-").map(Number);
  const [h, mi] = (ora ?? "09:00").split(":").map(Number);
  return new Date(y, m - 1, d, h, mi, 0, 0).toISOString();
}

/** Riga da inserire nella tabella di destinazione. */
export function rigaDaSalvare(a: AzioneValida, clienteId: string):
  | { tabella: "ai_promemoria"; riga: { titolo: string; descrizione: string | null; data_promemoria: string; priorita: string; cliente_id: string } }
  | { tabella: "eventi"; riga: { titolo: string; descrizione: string | null; data: string; orario_inizio: string | null; orario_fine: string | null; luogo: string | null; tipo: "meeting"; cliente_id: string } }
  | { tabella: "client_notes"; riga: { note: string; category: CategoriaNota; client_id: string } }
  | { tabella: "client_visits"; riga: { data_visita: string; titolo: string | null; esito: string | null; note_visita: string | null; azioni_future: string | null; client_id: string } }
  | { tabella: "competitor_products"; riga: RigaConcorrenza }
  | null {
  switch (a.tipo) {
    case "promemoria":
      return {
        tabella: "ai_promemoria",
        riga: { titolo: a.titolo, descrizione: a.descrizione, data_promemoria: istanteLocale(a.data, a.ora), priorita: a.priorita, cliente_id: clienteId },
      };
    case "appuntamento":
      return {
        tabella: "eventi",
        riga: { titolo: a.titolo, descrizione: a.descrizione, data: a.data, orario_inizio: a.ora, orario_fine: a.ora_fine, luogo: a.luogo, tipo: "meeting", cliente_id: clienteId },
      };
    case "nota":
      return { tabella: "client_notes", riga: { note: a.testo, category: a.categoria, client_id: clienteId } };
    case "visita":
      return {
        tabella: "client_visits",
        riga: { data_visita: a.data, titolo: a.titolo, esito: a.esito, note_visita: a.note, azioni_future: a.azioni_future, client_id: clienteId },
      };
    case "concorrenza":
      return { tabella: "competitor_products", riga: rigaConcorrenza(a, clienteId) };
    default:
      return null;
  }
}

const GIORNI_BREVI = ["dom", "lun", "mar", "mer", "gio", "ven", "sab"];
const MESI_BREVI = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];

/** "gio 17 dic" (con l'anno se diverso da quello di `oggi`). */
export function giornoBreve(data: string, oggi?: string): string {
  const d = new Date(`${data}T12:00:00Z`);
  const anno = oggi && oggi.slice(0, 4) !== data.slice(0, 4) ? ` ${data.slice(0, 4)}` : "";
  return `${GIORNI_BREVI[d.getUTCDay()]} ${d.getUTCDate()} ${MESI_BREVI[d.getUTCMonth()]}${anno}`;
}

/** Testo principale e dettaglio della scheda mostrata in chat. */
export function descriviAzione(a: AzioneChat, oggi?: string): { titolo: string; dettaglio: string | null } {
  const d = a.dati;
  if (!d) return { titolo: ETICHETTA_TIPO[a.tipo], dettaglio: a.motivo ?? null };
  switch (d.tipo) {
    case "promemoria":
      return { titolo: d.titolo, dettaglio: [giornoBreve(d.data, oggi), d.ora, d.priorita === "alta" ? "priorità alta" : null].filter(Boolean).join(" · ") };
    case "appuntamento":
      return {
        titolo: d.titolo,
        dettaglio: [giornoBreve(d.data, oggi), d.ora && (d.ora_fine ? `${d.ora}–${d.ora_fine}` : d.ora), d.luogo].filter(Boolean).join(" · "),
      };
    case "nota":
      return { titolo: d.testo, dettaglio: ETICHETTA_CATEGORIA[d.categoria] };
    case "visita":
      return { titolo: d.titolo ?? d.note ?? "Visita", dettaglio: [giornoBreve(d.data, oggi), d.esito && ETICHETTA_ESITO[d.esito]].filter(Boolean).join(" · ") };
    case "aggiorna_cliente":
      return { titolo: `${ETICHETTA_CAMPO[d.campo]}: ${d.valore}`, dettaglio: d.precedente ? `Prima: ${d.precedente}` : "Prima: vuoto" };
    case "concorrenza":
      return {
        titolo: [d.marca, d.nome, d.formato].filter(Boolean).join(" "),
        dettaglio: [d.prezzo != null ? `${formatEuro(d.prezzo)}/pz` : "prezzo non indicato", d.fornitore, d.precedente ? "scheda aggiornata" : null].filter(Boolean).join(" · "),
      };
    case "ordine": {
      const righe = d.righe.map((r) => {
        const q = [r.cartoni ? `${r.cartoni} ct` : null, r.pezzi_sfusi ? `${r.pezzi_sfusi} pz` : null].filter(Boolean).join(" + ") || "quantità da indicare";
        return `${q} ${r.nome}`;
      });
      const mancano = d.non_trovati.length ? ` · Da aggiungere a mano: ${d.non_trovati.join(", ")}` : "";
      return { titolo: `${d.azienda_nome} · ${d.righe.length} ${d.righe.length === 1 ? "prodotto" : "prodotti"}`, dettaglio: `${righe.join(" · ")}${mancano}` };
    }
  }
}

/** Dati reali del cliente per la scheda mandata all'AI. */
export interface DatiScheda {
  nome: string;
  citta?: string | null;
  provincia?: string | null;
  indirizzo?: string | null;
  telefono?: string | null;
  email?: string | null;
  partita_iva?: string | null;
  anno: number;
  fatturatoAnno: number | null;
  /** Stesso periodo dell'anno precedente (1 gen → oggi). */
  fatturatoAnnoPrecPeriodo: number | null;
  fatturatoAnnoPrecIntero: number | null;
  ultimoOrdine: { data: string | null; totale: number; azienda: string | null } | null;
  ordiniAnno: number | null;
  riordino: { azienda: string; giorni_ritardo: number }[] | null;
  promemoriaAperti: { titolo: string; data: string }[];
  appuntamenti: { titolo: string; data: string; ora: string | null }[];
  note: { testo: string; categoria: string }[];
  visite: { data: string; esito: string | null; note: string | null }[];
}

const nd = (v: string | null | undefined) => (v && v.trim() ? v.trim() : "N/D");
const euroOnd = (v: number | null) => (v === null || !Number.isFinite(v) ? "N/D" : formatEuro(v));

/** Scheda in testo semplice: solo valori del CRM, "N/D" per ciò che manca. */
export function schedaCliente(s: DatiScheda): string {
  const righe: string[] = [];
  righe.push(`Nome: ${s.nome}`);
  righe.push(`Località: ${nd([s.indirizzo, s.citta, s.provincia && `(${s.provincia})`].filter(Boolean).join(" "))}`);
  righe.push(`Telefono: ${nd(s.telefono)} · Email: ${nd(s.email)} · P.IVA: ${nd(s.partita_iva)}`);
  righe.push(`Fatturato ${s.anno} (1 gen → oggi): ${euroOnd(s.fatturatoAnno)}`);
  righe.push(`Fatturato ${s.anno - 1} stesso periodo: ${euroOnd(s.fatturatoAnnoPrecPeriodo)}`);
  if (s.fatturatoAnno !== null && s.fatturatoAnnoPrecPeriodo) {
    const delta = ((s.fatturatoAnno - s.fatturatoAnnoPrecPeriodo) / s.fatturatoAnnoPrecPeriodo) * 100;
    righe.push(`Variazione sullo stesso periodo: ${delta >= 0 ? "+" : "−"}${Math.abs(delta).toFixed(1).replace(".", ",")}%`);
  }
  righe.push(`Fatturato ${s.anno - 1} intero: ${euroOnd(s.fatturatoAnnoPrecIntero)}`);
  righe.push(`Ordini validi ${s.anno}: ${s.ordiniAnno ?? "N/D"}`);
  righe.push(
    s.ultimoOrdine
      ? `Ultimo ordine: ${s.ultimoOrdine.data ?? "data N/D"} · ${formatEuro(s.ultimoOrdine.totale)} · ${nd(s.ultimoOrdine.azienda)}`
      : "Ultimo ordine: nessuno",
  );
  if (s.riordino === null) righe.push("Riordino: N/D");
  else if (s.riordino.length === 0) righe.push("Riordino: storico insufficiente");
  else {
    const ritardi = s.riordino.filter((r) => r.giorni_ritardo > 0);
    righe.push(ritardi.length ? `Riordino in ritardo: ${ritardi.map((r) => `${r.azienda} +${r.giorni_ritardo} gg`).join(", ")}` : "Riordino: regolare con tutti i fornitori");
  }
  righe.push(
    s.promemoriaAperti.length
      ? `Promemoria aperti: ${s.promemoriaAperti.slice(0, 10).map((p) => `${p.titolo} (${p.data})`).join("; ")}`
      : "Promemoria aperti: nessuno",
  );
  righe.push(
    s.appuntamenti.length
      ? `Prossimi appuntamenti: ${s.appuntamenti.slice(0, 10).map((p) => `${p.titolo} (${p.data}${p.ora ? ` ${p.ora}` : ""})`).join("; ")}`
      : "Prossimi appuntamenti: nessuno",
  );
  if (s.note.length) righe.push(`Note: ${s.note.slice(0, 10).map((n) => `[${n.categoria}] ${n.testo}`).join(" | ")}`);
  if (s.visite.length) righe.push(`Ultime visite: ${s.visite.slice(0, 5).map((v) => `${v.data}${v.esito ? ` ${v.esito}` : ""}${v.note ? `: ${v.note}` : ""}`).join(" | ")}`);
  return righe.join("\n");
}

/** Testo dell'assistente senza segni di formattazione (grassetti, elenchi), su una riga: per le anteprime. */
export function testoSemplice(t: string): string {
  return t
    .replace(/\*\*|__/g, "")
    .replace(/^\s*(?:[-*•]|\d+\.|#{1,6})\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Ultimo messaggio per cliente, dal più recente: la lista "Conversazioni". */
export function conversazioni<T extends { cliente_id: string; created_at: string }>(messaggi: T[]): (T & { totale: number })[] {
  const perCliente = new Map<string, T & { totale: number }>();
  for (const m of messaggi) {
    const c = perCliente.get(m.cliente_id);
    if (!c) perCliente.set(m.cliente_id, { ...m, totale: 1 });
    else {
      c.totale += 1;
      if (m.created_at > c.created_at) perCliente.set(m.cliente_id, { ...m, totale: c.totale });
    }
  }
  return [...perCliente.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
}
