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
};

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
  id: string; // "stat-<id statistica>"
  statistica: true;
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

/** Voci di fatturato ricavate dalle statistiche (vedi regola in testa al file). */
export function vociDaStatistiche(stat: StatisticaEsterna[], ordini: OrdineBase[]): VoceStatistica[] {
  const ordiniPerCoppia = new Map<string, OrdineBase[]>();
  for (const o of ordini) {
    if (!o.cliente_id || !o.azienda_id || !o.data_ordine) continue;
    if (ESCLUSI.has((o.status || "").toLowerCase())) continue;
    const k = `${o.cliente_id}|${o.azienda_id}`;
    if (!ordiniPerCoppia.has(k)) ordiniPerCoppia.set(k, []);
    ordiniPerCoppia.get(k)!.push(o);
  }

  const voci: VoceStatistica[] = [];
  for (const gruppo of gruppiStatistiche(stat)) {
    let precedente = 0;
    let dal = gruppo[0].periodo_dal;
    for (const s of gruppo) {
      const progressivo = num(s.fatturato);
      const incremento = cent(progressivo - precedente);
      const ordiniTratto = (ordiniPerCoppia.get(`${s.cliente_id}|${s.azienda_id}`) ?? []).filter((o) => {
        const d = o.data_ordine!.slice(0, 10);
        return d >= dal && d <= s.periodo_al;
      });
      const ordiniApp = cent(ordiniTratto.reduce((t, o) => t + num(o.totale), 0));
      voci.push({
        id: `stat-${s.id}`,
        statistica: true,
        statistica_id: s.id,
        cliente_id: s.cliente_id,
        azienda_id: s.azienda_id,
        dal,
        al: s.periodo_al,
        data_ordine: s.periodo_al,
        incremento,
        ordini_app: ordiniApp,
        totale: cent(incremento - ordiniApp),
        status: "statistica",
        ordini_righe: [],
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
