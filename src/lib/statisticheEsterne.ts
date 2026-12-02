/**
 * Statistiche importate dalle aziende (tabella `statistiche_esterne`).
 *
 * Ogni statistica è il fatturato PROGRESSIVO di un cliente con un'azienda
 * dal `periodo_dal` fino al `periodo_al` (es. dal 1/1 al 30/6: 12.400 €).
 * Non sono ordini e non ne creano: da qui si ricavano solo, in memoria, le
 * "voci da statistiche" che entrano negli aggregati di fatturato e
 * provvigioni.
 *
 * Regola "vince la statistica": per ogni tratto coperto, la voce vale
 *   (progressivo attuale − progressivo precedente) − ordini dell'app dello
 *   stesso cliente e azienda in quel tratto.
 * Così il totale (ordini app + voci) coincide sempre con la statistica
 * dell'azienda, gli ordini restano intatti con le loro provvigioni e nulla
 * viene contato due volte. La voce è datata al `periodo_al`: è il giorno a
 * cui l'azienda riferisce il dato (nessuna ripartizione stimata sui mesi).
 *
 * Fatture storiche (tabella `fatture_esterne`, vedi lib/fattureEsterne):
 * - ogni fattura è una voce datata al giorno di emissione;
 * - un progressivo "sostituito" dalle fatture non conta più (resta salvato
 *   per tracciabilità); uno ancora attivo vale solo per la parte che
 *   fatture e ordini non coprono già;
 * - se l'import "sostituisce gli ordini", gli ordini dell'app dello stesso
 *   cliente+azienda nel perimetro ricevono una rettifica uguale e contraria
 *   alla stessa data: restano salvati e visibili, ma non contano due volte.
 */

export type FonteStatistica = "manuale" | "pdf" | "excel";

export type StatisticaEsterna = {
  id: string;
  azienda_id: string;
  cliente_id: string;
  periodo_dal: string; // YYYY-MM-DD
  periodo_al: string; // YYYY-MM-DD
  fatturato: number | string;
  fonte?: string | null;
  import_id?: string | null;
  nome_cliente_documento?: string | null;
  note?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  /** "attiva" (conta) o "sostituita" dalle fatture datate (non conta). */
  stato?: string | null;
  sostituita_da_import?: string | null;
  sostituita_il?: string | null;
  nota_sostituzione?: string | null;
};

/** Forma minima di una fattura storica per il calcolo delle voci. */
export type FatturaPerVoci = {
  id: string;
  azienda_id: string;
  cliente_id: string;
  import_id?: string | null;
  numero: string;
  data_documento: string;
  importo: number | string;
  tipo_documento?: string | null;
  codice_documento?: string | null;
  scadenza?: string | null;
  pagamento?: string | null;
  stato?: string | null;
};
export type ImportPerVoci = { id: string; azienda_id: string; periodo_dal: string; periodo_al: string; sostituisce_ordini: boolean };

export type TipoVoce = "progressivo" | "fattura" | "rettifica_ordine";

export type OrdineBase = {
  id: string;
  cliente_id: string | null;
  azienda_id: string | null;
  data_ordine: string | null;
  totale: number | string | null;
  status?: string | null;
};

/** Voce di fatturato ricavata da una statistica. Ha la forma minima di un
 *  ordine per entrare negli stessi aggregati, ma `statistica: true` e nessuna
 *  riga prodotto: non è un ordine, non va mai contata come tale. */
export type VoceStatistica = {
  id: string; // "stat-<id statistica>", "fatt-<id fattura>", "rett-<id ordine>"
  statistica: true;
  tipo: TipoVoce;
  statistica_id: string;
  cliente_id: string;
  azienda_id: string;
  /** Primo e ultimo giorno del tratto coperto da questa voce. */
  dal: string;
  al: string;
  data_ordine: string; // = al
  /** Crescita del progressivo nel tratto (dato dell'azienda). */
  incremento: number;
  /** Ordini dell'app dello stesso cliente+azienda nel tratto. */
  ordini_app: number;
  /** Fatture storiche dello stesso cliente+azienda nel tratto (solo progressivi). */
  fatture_app?: number;
  /** Dati del documento (solo fatture storiche). */
  documento?: { numero: string; tipo: string; codice: string | null; scadenza: string | null; pagamento: string | null; stato: string | null };
  /** Ordine compensato (solo rettifiche). */
  ordine_id?: string;
  /** Quota che manca agli ordini dell'app per arrivare alla statistica
   *  (può essere negativa se gli ordini superano il dato dell'azienda). */
  totale: number;
  status: "statistica";
  ordini_righe: [];
};

const ESCLUSI = new Set(["annullato", "stand_by"]);
const cent = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** Giorno successivo a una data YYYY-MM-DD (senza fusi orari). */
export function giornoDopo(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return dt.toISOString().slice(0, 10);
}

/** 1 gennaio dell'anno della data. */
export const inizioAnno = (iso: string) => `${iso.slice(0, 4)}-01-01`;

const chiaveGruppo = (s: Pick<StatisticaEsterna, "cliente_id" | "azienda_id" | "periodo_dal">) =>
  `${s.cliente_id}|${s.azienda_id}|${s.periodo_dal}`;

/** Statistiche raggruppate per cliente+azienda+inizio periodo, in ordine di data. */
export function gruppiStatistiche(stat: StatisticaEsterna[]): StatisticaEsterna[][] {
  const map = new Map<string, StatisticaEsterna[]>();
  for (const s of stat) {
    const k = chiaveGruppo(s);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(s);
  }
  return [...map.values()].map((g) => g.sort((a, b) => a.periodo_al.localeCompare(b.periodo_al)));
}

/** Voci di fatturato ricavate da progressivi e fatture (vedi regole in testa al file). */
export function vociDaStatistiche(
  stat: StatisticaEsterna[],
  ordini: OrdineBase[],
  extra: { fatture?: FatturaPerVoci[]; importi?: ImportPerVoci[]; ordiniNonRettificabili?: Set<string> } = {},
): VoceStatistica[] {
  const fatture = extra.fatture ?? [];
  const importi = extra.importi ?? [];
  const cents = (v: unknown) => Math.round(num(v) * 100);
  const coppia = (c: string, a: string) => `${c}|${a}`;

  const ordiniPerCoppia = new Map<string, OrdineBase[]>();
  for (const o of ordini) {
    if (!o.cliente_id || !o.azienda_id || !o.data_ordine) continue;
    if (ESCLUSI.has((o.status || "").toLowerCase())) continue;
    const k = coppia(o.cliente_id, o.azienda_id);
    if (!ordiniPerCoppia.has(k)) ordiniPerCoppia.set(k, []);
    ordiniPerCoppia.get(k)!.push(o);
  }
  const fatturePerCoppia = new Map<string, FatturaPerVoci[]>();
  for (const f of fatture) {
    const k = coppia(f.cliente_id, f.azienda_id);
    if (!fatturePerCoppia.has(k)) fatturePerCoppia.set(k, []);
    fatturePerCoppia.get(k)!.push(f);
  }

  const voci: VoceStatistica[] = [];

  // 1. Ordini coperti da fatture (import che sostituisce gli ordini): rettifica.
  const neutralizzati = new Set<string>();
  for (const imp of importi.filter((i) => i.sostituisce_ordini)) {
    const coppie = new Set(
      fatture
        .filter((f) => f.azienda_id === imp.azienda_id && f.data_documento >= imp.periodo_dal && f.data_documento <= imp.periodo_al)
        .map((f) => coppia(f.cliente_id, f.azienda_id)),
    );
    for (const k of coppie) {
      for (const o of ordiniPerCoppia.get(k) ?? []) {
        const d = o.data_ordine!.slice(0, 10);
        if (d < imp.periodo_dal || d > imp.periodo_al || neutralizzati.has(o.id) || extra.ordiniNonRettificabili?.has(o.id)) continue;
        neutralizzati.add(o.id);
        voci.push({
          id: `rett-${o.id}`, statistica: true, tipo: "rettifica_ordine", statistica_id: imp.id,
          cliente_id: o.cliente_id!, azienda_id: o.azienda_id!, dal: d, al: d, data_ordine: d,
          incremento: 0, ordini_app: cents(o.totale) / 100, totale: -cents(o.totale) / 100,
          ordine_id: o.id, status: "statistica", ordini_righe: [],
        });
      }
    }
  }

  // 2. Fatture storiche: una voce per documento, al giorno di emissione.
  for (const f of fatture) {
    const c = cents(f.importo);
    voci.push({
      id: `fatt-${f.id}`, statistica: true, tipo: "fattura", statistica_id: f.id,
      cliente_id: f.cliente_id, azienda_id: f.azienda_id, dal: f.data_documento, al: f.data_documento,
      data_ordine: f.data_documento, incremento: c / 100, ordini_app: 0, totale: c / 100,
      documento: { numero: f.numero, tipo: f.tipo_documento ?? "fattura", codice: f.codice_documento ?? null, scadenza: f.scadenza ?? null, pagamento: f.pagamento ?? null, stato: f.stato ?? null },
      status: "statistica", ordini_righe: [],
    });
  }

  // 3. Progressivi ancora attivi: solo la quota non coperta da ordini e fatture.
  const attivi = stat.filter((s) => (s.stato ?? "attiva") !== "sostituita");
  for (const gruppo of gruppiStatistiche(attivi)) {
    let precedente = 0;
    let dal = gruppo[0].periodo_dal;
    for (const s of gruppo) {
      const k = coppia(s.cliente_id, s.azienda_id);
      const progressivo = cents(s.fatturato);
      const incremento = progressivo - precedente;
      const nelTratto = (d: string) => d >= dal && d <= s.periodo_al;
      const ordiniApp = (ordiniPerCoppia.get(k) ?? [])
        .filter((o) => !neutralizzati.has(o.id) && nelTratto(o.data_ordine!.slice(0, 10)))
        .reduce((t, o) => t + cents(o.totale), 0);
      const fattureApp = (fatturePerCoppia.get(k) ?? []).filter((f) => nelTratto(f.data_documento)).reduce((t, f) => t + cents(f.importo), 0);
      voci.push({
        id: `stat-${s.id}`, statistica: true, tipo: "progressivo", statistica_id: s.id,
        cliente_id: s.cliente_id, azienda_id: s.azienda_id, dal, al: s.periodo_al, data_ordine: s.periodo_al,
        incremento: incremento / 100, ordini_app: ordiniApp / 100, fatture_app: fattureApp / 100,
        totale: (incremento - ordiniApp - fattureApp) / 100,
        status: "statistica", ordini_righe: [],
      });
      precedente = progressivo;
      dal = giornoDopo(s.periodo_al);
    }
  }
  return voci;
}

export type FiltroVoci = {
  start?: Date | string | null;
  end?: Date | string | null;
  clienteIds?: string[];
  aziendaIds?: string[];
  brandIds?: string[];
};

const isoLocale = (d: Date | string) => {
  if (typeof d === "string") return d.slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const g = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${g}`;
};

/** Voci che rientrano in periodo/cliente/azienda. Con un filtro marchio
 *  attivo non ne entra nessuna: le statistiche non dicono quali prodotti. */
export function filtraVoci(voci: VoceStatistica[], f: FiltroVoci): VoceStatistica[] {
  if (f.brandIds && f.brandIds.length > 0) return [];
  const da = f.start ? isoLocale(f.start) : null;
  const a = f.end ? isoLocale(f.end) : null;
  return voci.filter((v) => {
    if (v.totale === 0) return false;
    if (da && v.data_ordine < da) return false;
    if (a && v.data_ordine > a) return false;
    if (f.clienteIds && f.clienteIds.length > 0 && !f.clienteIds.includes(v.cliente_id)) return false;
    if (f.aziendaIds && f.aziendaIds.length > 0 && !f.aziendaIds.includes(v.azienda_id)) return false;
    return true;
  });
}

/** Vero per le voci da statistiche (da non contare come ordini). */
export const isVoceStatistica = (o: unknown): o is VoceStatistica =>
  !!o && typeof o === "object" && (o as { statistica?: unknown }).statistica === true;

/** Ultima statistica (progressivo più recente) per cliente+azienda. */
export function ultimaPerCoppia(stat: StatisticaEsterna[]): Map<string, StatisticaEsterna> {
  const out = new Map<string, StatisticaEsterna>();
  for (const s of stat) {
    const k = `${s.cliente_id}|${s.azienda_id}`;
    const prev = out.get(k);
    if (!prev || s.periodo_al > prev.periodo_al || (s.periodo_al === prev.periodo_al && s.periodo_dal < prev.periodo_dal)) {
      out.set(k, s);
    }
  }
  return out;
}

/** Normalizza un nome di cliente per il confronto (minuscole, senza forme
 *  societarie, punteggiatura e spazi doppi). */
export function normalizzaNome(nome: string): string {
  return nome
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " e ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\b(s ?r ?l ?s?|s ?n ?c|s ?a ?s|s ?p ?a|srls|snc|sas|spa|srl|di|del|della|dei|da|ditta|soc|societa|coop|cooperativa)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type ClienteMatch = { id: string; nome: string; citta?: string | null };
export type EsitoAbbinamento = { cliente: ClienteMatch | null; sicurezza: "esatto" | "probabile" | "nessuno"; punteggio: number };

/** Abbina il nome letto nel documento a un cliente dell'app. Non crea mai
 *  clienti: se non è sicuro propone, e l'utente conferma in revisione. */
export function abbinaCliente(nomeDocumento: string, clienti: ClienteMatch[], citta?: string | null): EsitoAbbinamento {
  const n = normalizzaNome(nomeDocumento);
  if (!n) return { cliente: null, sicurezza: "nessuno", punteggio: 0 };
  const esatti = clienti.filter((c) => normalizzaNome(c.nome) === n);
  if (esatti.length === 1) return { cliente: esatti[0], sicurezza: "esatto", punteggio: 1 };
  if (esatti.length > 1 && citta) {
    const nc = normalizzaNome(citta);
    const perCitta = esatti.filter((c) => c.citta && normalizzaNome(c.citta) === nc);
    if (perCitta.length === 1) return { cliente: perCitta[0], sicurezza: "esatto", punteggio: 1 };
  }
  const tok = new Set(n.split(" ").filter((t) => t.length > 1));
  let best: ClienteMatch | null = null;
  let bestScore = 0;
  for (const c of clienti) {
    const ct = new Set(normalizzaNome(c.nome).split(" ").filter((t) => t.length > 1));
    if (ct.size === 0 || tok.size === 0) continue;
    let comuni = 0;
    tok.forEach((t) => ct.has(t) && comuni++);
    let score = comuni / Math.max(tok.size, ct.size);
    if (citta && c.citta && normalizzaNome(c.citta) === normalizzaNome(citta)) score += 0.1;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  if (best && bestScore >= 0.6) return { cliente: best, sicurezza: "probabile", punteggio: Math.min(1, bestScore) };
  return { cliente: null, sicurezza: "nessuno", punteggio: bestScore };
}

/** Legge un importo scritto all'italiana ("12.450,80", "12450.8", "€ 1.200"). */
export function leggiImporto(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  let s = v.replace(/[€\s]/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Statistica dello stesso cliente+azienda con un inizio periodo diverso che
 *  si sovrappone a [dal, al]: salvarle entrambe conterebbe due volte lo
 *  stesso fatturato. Restituisce la prima in conflitto, o null. */
export function periodoSovrapposto(
  stat: StatisticaEsterna[],
  clienteId: string,
  aziendaId: string,
  dal: string,
  al: string,
): StatisticaEsterna | null {
  return (
    stat.find(
      (s) =>
        s.cliente_id === clienteId &&
        s.azienda_id === aziendaId &&
        s.periodo_dal !== dal &&
        s.periodo_dal <= al &&
        s.periodo_al >= dal,
    ) ?? null
  );
}

/** Ultimo progressivo dello stesso periodo prima di `al` (per confronto). */
export function progressivoPrecedente(
  stat: StatisticaEsterna[],
  clienteId: string,
  aziendaId: string,
  dal: string,
  al: string,
): StatisticaEsterna | null {
  return (
    stat
      .filter((s) => s.cliente_id === clienteId && s.azienda_id === aziendaId && s.periodo_dal === dal && s.periodo_al < al)
      .sort((a, b) => b.periodo_al.localeCompare(a.periodo_al))[0] ?? null
  );
}
