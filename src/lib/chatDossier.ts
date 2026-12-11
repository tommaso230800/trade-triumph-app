/**
 * Dossier del cliente per l'assistente della chat.
 *
 * L'assistente risponde SOLO con questi dati: sono gli stessi del CRM,
 * calcolati con le stesse regole delle altre pagine:
 * - fatturato = ordini contati (src/lib/metricsEngine.ts: niente annullati,
 *   stand-by o cestino) + voci da statistiche delle aziende
 *   (src/lib/statisticheEsterne.ts), per anno della data d'ordine;
 * - prodotti: fatturato dell'ordine ripartito sulle righe (allocateRevenueByRiga),
 *   cartoni e pezzi dalle righe; omaggi a parte.
 * Ciò che manca resta assente o "N/D": nessun numero stimato.
 */
import { allocateRevenueByRiga, isCounted, orderDate, type OrdineLike } from "./metricsEngine";
import { filtraVoci, vociDaStatistiche, type StatisticaEsterna } from "./statisticheEsterne";
import { formatEuro } from "./format";

export type RigaDossier = {
  prodotto_id: string | null;
  quantita_cartoni: number | string | null;
  quantita_pezzi: number | string | null;
  pezzi_per_cartone: number | string | null;
  prezzo_unitario: number | string | null;
  sc1?: number | string | null;
  sc2?: number | string | null;
  sc3?: number | string | null;
  is_omaggio: boolean | null;
  prodotti: { nome: string; formato?: string | null; codice?: string | null; pezzi_per_cartone?: number | string | null } | null;
};

export type OrdineDossier = {
  id: string;
  codice: string | null;
  azienda_id: string | null;
  cliente_id?: string | null;
  data_ordine: string | null;
  data_conferma?: string | null;
  created_at: string | null;
  totale: number | string | null;
  status: string | null;
  deleted_at?: string | null;
  provvigione_prevista?: number | string | null;
  aziende: { nome: string } | null;
  ordini_righe: RigaDossier[] | null;
};

export interface DossierInput {
  oggi: string; // YYYY-MM-DD
  cliente: {
    id: string;
    nome: string;
    azienda?: string | null;
    citta?: string | null;
    provincia?: string | null;
    indirizzo?: string | null;
    cap?: string | null;
    telefono?: string | null;
    email?: string | null;
    pec?: string | null;
    partita_iva?: string | null;
    codice_sdi?: string | null;
    tipologia_cliente?: string | null;
    consorzio?: string | null;
    condizioni_attive?: string[] | null;
  };
  aziende: { id: string; nome: string }[];
  ordini: OrdineDossier[];
  statistiche: StatisticaEsterna[];
  riordino?: { azienda: string; ultimo_ordine_data: string | null; media_giorni: number | null; prossimo: string | null }[] | null;
  scadenze?: { numero: string | null; azienda: string | null; data_fattura: string | null; data_scadenza: string | null; importo: number | string | null; stato: string | null }[] | null;
  prezzi?: { prodotto: string; azienda: string | null; prezzo: number | string; dal: string | null }[] | null;
  contratti?: { azienda: string | null; anno: number; premio: number | string | null; soglia: number | string | null; note: string | null }[] | null;
  /** Prodotti della concorrenza registrati sul cliente (Visite → Concorrenza). */
  concorrenza?: {
    nome: string;
    marca: string | null;
    formato: string | null;
    prezzo: number | string | null;
    condizioni: string | null;
    fornitore: string | null;
    stato: string | null;
    nostro: string | null;
    nostro_prezzo: number | string | null;
    note: string | null;
    aggiornato: string | null;
  }[] | null;
  /** Promo e omaggi già concessi al cliente. */
  promoConcesse?: { data: string | null; tipo: string | null; descrizione: string | null; prodotto: string | null; valore: number | string | null; costo: number | string | null; contropartita: string | null }[] | null;
  promemoria?: { titolo: string; data: string; fatto: boolean }[];
  appuntamenti?: { titolo: string; data: string; ora: string | null }[];
  note?: { testo: string; categoria: string }[];
  visite?: { data: string; esito: string | null; note: string | null }[];
}

const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};
const cent = (n: number) => Math.round(n * 100) / 100;
const euro = (n: number) => formatEuro(cent(n));
const intIt = (n: number) => Math.round(n).toLocaleString("it-IT");

/** Pezzi totali di una riga: cartoni × pezzi per cartone + pezzi sfusi. */
export function pezziRiga(r: RigaDossier): { cartoni: number; pezzi: number } {
  const ppc = num(r.pezzi_per_cartone) || num(r.prodotti?.pezzi_per_cartone) || 1;
  const cartoni = num(r.quantita_cartoni);
  return { cartoni, pezzi: cartoni * ppc + num(r.quantita_pezzi) };
}

/** Nome con il formato, senza ripeterlo se il nome contiene già una misura ("Succo 200ml"). */
export function nomeConFormato(nome: string, formato?: string | null): string {
  if (!formato || /\d\s*(ml|cl|l|lt|g|gr|kg)\b/i.test(nome)) return nome;
  return `${nome} ${formato}`;
}

const nomeProdotto = (r: RigaDossier) => nomeConFormato(r.prodotti?.nome ?? "Prodotto senza nome", r.prodotti?.formato);

const STATO_CONCORRENZA: Record<string, string> = {
  da_attaccare: "da attaccare",
  da_monitorare: "da monitorare",
  difficile: "difficile",
  sostituito: "sostituito con il nostro",
  perso: "perso",
};

const STATO: Record<string, string> = {
  in_attesa: "in attesa",
  spedito: "spedito",
  completato: "completato",
  annullato: "annullato (non contato)",
  stand_by: "stand-by (non contato)",
};

type Cella = { ordini: number; importoOrdini: number; statistiche: number; provvigione: number };
const cellaVuota = (): Cella => ({ ordini: 0, importoOrdini: 0, statistiche: 0, provvigione: 0 });

/** Fatturato per anno e azienda: ordini contati + voci da statistiche. */
export function fatturatoPerAnnoAzienda(input: Pick<DossierInput, "ordini" | "statistiche" | "aziende">, fino?: { mese: number; giorno: number }) {
  const nomeAzienda = new Map(input.aziende.map((a) => [a.id, a.nome]));
  const celle = new Map<string, Cella>();
  const prendi = (anno: string, azienda: string) => {
    const k = `${anno}|${azienda}`;
    if (!celle.has(k)) celle.set(k, cellaVuota());
    return celle.get(k)!;
  };
  const dentro = (iso: string) => {
    if (!fino) return true;
    const m = Number(iso.slice(5, 7));
    const g = Number(iso.slice(8, 10));
    return m < fino.mese || (m === fino.mese && g <= fino.giorno);
  };

  for (const o of input.ordini) {
    if (!isCounted(o)) continue;
    const d = orderDate(o as OrdineLike);
    if (!d || !dentro(d.slice(0, 10))) continue;
    const az = o.aziende?.nome ?? (o.azienda_id ? nomeAzienda.get(o.azienda_id) : null) ?? "Azienda N/D";
    const c = prendi(d.slice(0, 4), az);
    c.ordini += 1;
    c.importoOrdini += num(o.totale);
    c.provvigione += num(o.provvigione_prevista);
  }

  const ordiniBase = input.ordini
    .filter((o) => !o.deleted_at)
    .map((o) => ({ id: o.id, cliente_id: o.cliente_id ?? null, azienda_id: o.azienda_id, data_ordine: orderDate(o as OrdineLike), totale: o.totale, status: o.status }));
  const voci = filtraVoci(vociDaStatistiche(input.statistiche, ordiniBase), {});
  for (const v of voci) {
    if (!dentro(v.data_ordine)) continue;
    const c = prendi(v.data_ordine.slice(0, 4), nomeAzienda.get(v.azienda_id) ?? "Azienda N/D");
    c.statistiche += v.totale;
  }

  return [...celle.entries()]
    .map(([k, c]) => {
      const [anno, azienda] = k.split("|");
      return { anno, azienda, ...c, totale: cent(c.importoOrdini + c.statistiche) };
    })
    .sort((a, b) => b.anno.localeCompare(a.anno) || b.totale - a.totale);
}

/** Prodotti acquistati per anno: cartoni, pezzi, fatturato ripartito, ultimo acquisto e prezzo. */
export function prodottiPerAnno(ordini: OrdineDossier[]) {
  type P = { anno: string; prodotto: string; azienda: string; cartoni: number; pezzi: number; importo: number; omaggio: number; ultimo: string; prezzo: number | null; sconti: string };
  const mappa = new Map<string, P>();
  for (const o of ordini) {
    if (!isCounted(o)) continue;
    const d = orderDate(o as OrdineLike)?.slice(0, 10);
    if (!d) continue;
    const righe = o.ordini_righe ?? [];
    const alloc = allocateRevenueByRiga({ ...o, ordini_righe: righe.map((r) => ({ ...r, prodotti: r.prodotti ? { ...r.prodotti, pezzi_per_cartone: r.pezzi_per_cartone ?? r.prodotti.pezzi_per_cartone } : null })) } as OrdineLike);
    righe.forEach((r, i) => {
      const nome = nomeProdotto(r);
      const azienda = o.aziende?.nome ?? "Azienda N/D";
      const k = `${d.slice(0, 4)}|${azienda}|${nome}`;
      const p = mappa.get(k) ?? { anno: d.slice(0, 4), prodotto: nome, azienda, cartoni: 0, pezzi: 0, importo: 0, omaggio: 0, ultimo: "", prezzo: null, sconti: "" };
      const q = pezziRiga(r);
      if (r.is_omaggio) p.omaggio += q.pezzi;
      else {
        p.cartoni += q.cartoni;
        p.pezzi += q.pezzi;
        p.importo += alloc[i] ?? 0;
        if (d >= p.ultimo) {
          p.ultimo = d;
          p.prezzo = r.prezzo_unitario == null ? null : num(r.prezzo_unitario);
          p.sconti = [r.sc1, r.sc2, r.sc3].map(num).filter((s) => s > 0).map((s) => `${String(s).replace(".", ",")}%`).join("+");
        }
      }
      if (!p.ultimo) p.ultimo = d;
      mappa.set(k, p);
    });
  }
  return [...mappa.values()].sort((a, b) => b.anno.localeCompare(a.anno) || b.importo - a.importo);
}

const nd = (v: string | null | undefined) => (v && String(v).trim() ? String(v).trim() : "N/D");

/** Testo del dossier: sezioni brevi, una riga per dato, numeri in formato italiano. */
export function dossierCliente(input: DossierInput): string {
  const s: string[] = [];
  const c = input.cliente;
  const annoCorr = Number(input.oggi.slice(0, 4));
  const fino = { mese: Number(input.oggi.slice(5, 7)), giorno: Number(input.oggi.slice(8, 10)) };

  s.push("== ANAGRAFICA");
  s.push(`Nome: ${c.nome}${c.azienda && c.azienda !== c.nome ? ` (ragione sociale: ${c.azienda})` : ""}`);
  s.push(`Indirizzo: ${nd([c.indirizzo, c.cap, c.citta, c.provincia && `(${c.provincia})`].filter(Boolean).join(" "))}`);
  s.push(`Telefono: ${nd(c.telefono)} · Email: ${nd(c.email)} · PEC: ${nd(c.pec)}`);
  s.push(`P.IVA: ${nd(c.partita_iva)} · SDI: ${nd(c.codice_sdi)} · Tipologia: ${nd(c.tipologia_cliente)}${c.consorzio ? ` · Consorzio: ${c.consorzio}` : ""}`);
  if (c.condizioni_attive?.length) s.push(`Condizioni attive: ${c.condizioni_attive.join("; ")}`);

  const tutti = fatturatoPerAnnoAzienda(input);
  s.push("", "== FATTURATO PER ANNO E AZIENDA (anno intero; ordini contati + voci da statistiche aziende)");
  if (!tutti.length) s.push("Nessun fatturato registrato.");
  const anni = [...new Set(tutti.map((r) => r.anno))];
  for (const anno of anni) {
    const righe = tutti.filter((r) => r.anno === anno);
    const tot = righe.reduce((t, r) => t + r.totale, 0);
    const nOrd = righe.reduce((t, r) => t + r.ordini, 0);
    s.push(`${anno}: totale ${euro(tot)} · ${nOrd} ordini${Number(anno) === annoCorr ? " (anno in corso)" : ""}`);
    for (const r of righe) {
      const parti = [`${r.ordini} ordini ${euro(r.importoOrdini)}`];
      if (r.statistiche) parti.push(`da statistiche ${euro(r.statistiche)}`);
      if (r.provvigione) parti.push(`provvigione prevista ${euro(r.provvigione)}`);
      s.push(`  - ${r.azienda}: ${euro(r.totale)} (${parti.join(", ")})`);
    }
  }

  const periodo = fatturatoPerAnnoAzienda(input, fino);
  const gg = `${String(fino.giorno).padStart(2, "0")}/${String(fino.mese).padStart(2, "0")}`;
  s.push("", `== STESSO PERIODO (1/1 → ${gg}): ${annoCorr} contro ${annoCorr - 1}`);
  const aziendePeriodo = [...new Set(periodo.filter((r) => Number(r.anno) >= annoCorr - 1).map((r) => r.azienda))];
  const val = (anno: number, az?: string) =>
    periodo.filter((r) => Number(r.anno) === anno && (!az || r.azienda === az)).reduce((t, r) => t + r.totale, 0);
  const riga = (etichetta: string, att: number, prec: number) => {
    const delta = prec > 0 ? `${att >= prec ? "+" : "−"}${Math.abs(((att - prec) / prec) * 100).toFixed(1).replace(".", ",")}%` : prec === 0 && att > 0 ? "nuovo (anno scorso 0)" : "—";
    return `${etichetta}: ${annoCorr} ${euro(att)} · ${annoCorr - 1} ${euro(prec)} · variazione ${delta}`;
  };
  s.push(riga("Totale", val(annoCorr), val(annoCorr - 1)));
  for (const az of aziendePeriodo) s.push(`  - ${riga(az, val(annoCorr, az), val(annoCorr - 1, az))}`);

  const ordinati = [...input.ordini]
    .filter((o) => !o.deleted_at)
    .sort((a, b) => (orderDate(b as OrdineLike) ?? "").localeCompare(orderDate(a as OrdineLike) ?? ""));
  s.push("", `== ORDINI (${ordinati.length} in totale, dal più recente${ordinati.length > 60 ? "; qui i 60 più recenti" : ""})`);
  if (!ordinati.length) s.push("Nessun ordine.");
  for (const o of ordinati.slice(0, 60)) {
    const righe = (o.ordini_righe ?? []).map((r) => {
      const q = pezziRiga(r);
      return `${nomeProdotto(r)} ${intIt(q.cartoni)} ct = ${intIt(q.pezzi)} pz${r.is_omaggio ? " omaggio" : r.prezzo_unitario != null ? ` a ${formatEuro(num(r.prezzo_unitario))}/pz` : ""}`;
    });
    s.push(
      `${(orderDate(o as OrdineLike) ?? "data N/D").slice(0, 10)} · ${o.codice ?? "senza codice"} · ${o.aziende?.nome ?? "Azienda N/D"} · ${STATO[o.status ?? ""] ?? o.status ?? "stato N/D"} · ${euro(num(o.totale))}${righe.length ? ` · ${righe.join("; ")}` : ""}`,
    );
  }

  const prodotti = prodottiPerAnno(input.ordini);
  s.push("", "== PRODOTTI ACQUISTATI PER ANNO (ordini contati; importo = quota del totale ordine)");
  if (!prodotti.length) s.push("Nessun prodotto.");
  for (const p of prodotti.slice(0, 120)) {
    s.push(
      `${p.anno} · ${p.azienda} · ${p.prodotto}: ${intIt(p.cartoni)} ct, ${intIt(p.pezzi)} pz, ${euro(p.importo)}${p.omaggio ? `, omaggio ${intIt(p.omaggio)} pz` : ""} · ultimo ${p.ultimo}${p.prezzo != null ? ` a ${formatEuro(p.prezzo)}/pz${p.sconti ? ` sc. ${p.sconti}` : ""}` : ""}`,
    );
  }

  if (input.riordino) {
    s.push("", "== RIORDINO PER AZIENDA");
    if (!input.riordino.length) s.push("Storico insufficiente.");
    for (const r of input.riordino) {
      const ritardo = r.prossimo && r.prossimo < input.oggi ? ` · IN RITARDO di ${Math.round((Date.parse(input.oggi) - Date.parse(r.prossimo)) / 86_400_000)} giorni` : "";
      s.push(`${r.azienda}: ultimo ordine ${nd(r.ultimo_ordine_data)} · ogni ${r.media_giorni ? `${Math.round(r.media_giorni)} giorni circa` : "N/D"} · prossimo previsto ${nd(r.prossimo)}${ritardo}`);
    }
  }

  if (input.scadenze) {
    s.push("", "== FATTURE E SCADENZE");
    if (!input.scadenze.length) s.push("Nessuna fattura in scadenziario.");
    for (const f of input.scadenze.slice(0, 40)) {
      const scaduta = f.stato !== "pagata" && f.stato !== "incassata" && f.data_scadenza && f.data_scadenza < input.oggi ? " · SCADUTA" : "";
      s.push(`Fatt. ${nd(f.numero)} del ${nd(f.data_fattura)} · ${nd(f.azienda)} · ${euro(num(f.importo))} · scadenza ${nd(f.data_scadenza)} · ${nd(f.stato)}${scaduta}`);
    }
  }

  if (input.prezzi?.length) {
    s.push("", "== PREZZI PERSONALIZZATI");
    for (const p of input.prezzi.slice(0, 60)) s.push(`${p.prodotto}${p.azienda ? ` (${p.azienda})` : ""}: ${formatEuro(num(p.prezzo))}/pz${p.dal ? ` dal ${p.dal}` : ""}`);
  }

  if (input.contratti?.length) {
    s.push("", "== CONTRATTI / PREMI");
    for (const k of input.contratti) {
      s.push(`${k.anno} · ${nd(k.azienda)}: premio ${k.premio != null ? `${String(k.premio).replace(".", ",")}%` : "N/D"} oltre ${k.soglia != null ? euro(num(k.soglia)) : "N/D"}${k.note ? ` · ${k.note}` : ""}`);
    }
  }

  if (input.concorrenza) {
    s.push("", "== CONCORRENZA (prodotti di altri fornitori che il cliente compra)");
    if (!input.concorrenza.length) s.push("Nessuna scheda concorrenza.");
    for (const c of input.concorrenza.slice(0, 40)) {
      const parti = [
        [c.marca, c.nome, c.formato].filter(Boolean).join(" "),
        num(c.prezzo) > 0 ? `paga ${formatEuro(num(c.prezzo))}/pz` : "prezzo N/D",
        c.condizioni ? `condizioni: ${c.condizioni}` : null,
        c.fornitore ? `fornitore: ${c.fornitore}` : null,
        c.stato ? `stato: ${STATO_CONCORRENZA[c.stato] ?? c.stato}` : null,
        c.nostro ? `nostra alternativa: ${c.nostro}${num(c.nostro_prezzo) > 0 ? ` a ${formatEuro(num(c.nostro_prezzo))}` : ""}` : null,
        c.note ? `note: ${c.note}` : null,
        c.aggiornato ? `aggiornato ${c.aggiornato.slice(0, 10)}` : null,
      ];
      s.push(parti.filter(Boolean).join(" · "));
    }
  }

  if (input.promoConcesse?.length) {
    s.push("", "== PROMO E OMAGGI GIÀ CONCESSI");
    for (const p of input.promoConcesse.slice(0, 30)) {
      s.push(
        [
          nd(p.data),
          p.tipo,
          p.prodotto,
          p.descrizione,
          num(p.valore) > 0 ? `valore ${String(p.valore).replace(".", ",")}` : null,
          num(p.costo) > 0 ? `costo ${formatEuro(num(p.costo))}` : null,
          p.contropartita ? `contropartita: ${p.contropartita}` : null,
        ].filter(Boolean).join(" · "),
      );
    }
  }

  const aperti = (input.promemoria ?? []).filter((p) => !p.fatto);
  s.push("", "== PROMEMORIA APERTI");
  s.push(aperti.length ? aperti.slice(0, 20).map((p) => `${p.data} ${p.titolo}`).join("\n") : "Nessuno.");
  s.push("", "== APPUNTAMENTI");
  s.push(input.appuntamenti?.length ? input.appuntamenti.slice(0, 20).map((a) => `${a.data}${a.ora ? ` ${a.ora}` : ""} ${a.titolo}`).join("\n") : "Nessuno.");
  if (input.note?.length) {
    s.push("", "== NOTE");
    s.push(input.note.slice(0, 20).map((n) => `[${n.categoria}] ${n.testo}`).join("\n"));
  }
  if (input.visite?.length) {
    s.push("", "== ULTIME VISITE");
    s.push(input.visite.slice(0, 10).map((v) => `${v.data}${v.esito ? ` · ${v.esito}` : ""}${v.note ? ` · ${v.note}` : ""}`).join("\n"));
  }

  s.push("", "== AZIENDE MANDANTI NEL CRM (per gli ordini)");
  s.push(input.aziende.map((a) => a.nome).join(", ") || "Nessuna.");
  return s.join("\n");
}

/* ───────────────────────── Ordine dalla chat ───────────────────────── */

export type ProdottoCatalogo = {
  id: string;
  nome: string;
  codice?: string | null;
  formato?: string | null;
  pezzi_per_cartone?: number | null;
  azienda_id: string;
};

/** "Nettare di Mela-Verde 1L" → ["nettare", "mela", "verde", "1l"] (senza parole vuote). */
const VUOTE = new Set(["di", "da", "del", "della", "dei", "delle", "e", "al", "alla", "allo", "con", "il", "la", "lo", "le", "gli", "i", "un", "una"]);
export function paroleChiave(t: string): string[] {
  return t
    .toLocaleLowerCase("it-IT")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/(\d)[,.](\d)/g, "$1$2")
    .replace(/(\d)\s+(l|lt|ml|cl|cc|kg|g|gr)\b/g, "$1$2")
    .split(/[^a-z0-9]+/)
    .filter((p) => p && !VUOTE.has(p));
}

const normAzienda = (t: string) => paroleChiave(t.replace(/\b(s\.?r\.?l\.?s?|s\.?p\.?a\.?|s\.?n\.?c\.?|s\.?a\.?s\.?|spa|srl|snc|sas)\b/gi, "")).join(" ");

/** Azienda indicata a parole → azienda del CRM (uguale, oppure contenuta senza ambiguità). */
export function abbinaAzienda(testo: string, aziende: { id: string; nome: string }[]): { id: string; nome: string } | null {
  const q = normAzienda(testo);
  if (!q) return null;
  const esatta = aziende.filter((a) => normAzienda(a.nome) === q);
  if (esatta.length === 1) return esatta[0];
  const contiene = aziende.filter((a) => {
    const n = normAzienda(a.nome);
    return n && (n.includes(q) || q.includes(n));
  });
  return contiene.length === 1 ? contiene[0] : null;
}

/**
 * Prodotto detto a parole → prodotto del catalogo. Vince il codice esatto;
 * altrimenti tutte le parole dette devono stare nel nome+formato, e tra più
 * candidati vince quello già acquistato dal cliente o con meno parole in più.
 * Se resta un pareggio non si sceglie (lo farà l'agente nel modulo).
 */
export function abbinaProdotto(testo: string, catalogo: ProdottoCatalogo[], acquistati: Set<string> = new Set()): ProdottoCatalogo | null {
  const q = paroleChiave(testo);
  if (!q.length) return null;
  const codice = catalogo.filter((p) => p.codice && paroleChiave(p.codice).join("") === q.join(""));
  if (codice.length === 1) return codice[0];
  const candidati = catalogo
    .map((p) => {
      const parole = paroleChiave(`${p.nome} ${p.formato ?? ""} ${p.codice ?? ""}`);
      const tutte = q.every((w) => parole.some((x) => x === w || (w.length >= 4 && x.startsWith(w))));
      return tutte ? { p, extra: parole.length - q.length, gia: acquistati.has(p.id) } : null;
    })
    .filter((x): x is { p: ProdottoCatalogo; extra: number; gia: boolean } => !!x)
    .sort((a, b) => Number(b.gia) - Number(a.gia) || a.extra - b.extra);
  if (!candidati.length) return null;
  if (candidati.length > 1 && candidati[0].gia === candidati[1].gia && candidati[0].extra === candidati[1].extra) return null;
  return candidati[0].p;
}

export type RigaOrdineChat = { prodotto_id: string; nome: string; cartoni: number; pezzi_sfusi: number };

export type OrdineChat = {
  tipo: "ordine";
  azienda_id: string;
  azienda_nome: string;
  righe: RigaOrdineChat[];
  non_trovati: string[];
  note: string | null;
};

/** Righe proposte dall'AI → righe del modulo ordine (quantità in cartoni + sfusi). */
export function risolviOrdine(
  raw: { azienda?: unknown; righe?: unknown; testo?: unknown },
  aziende: { id: string; nome: string }[],
  catalogo: ProdottoCatalogo[],
  acquistati: Set<string> = new Set(),
): { ok: true; ordine: OrdineChat } | { ok: false; motivo: string } {
  const righeRaw = Array.isArray(raw.righe) ? raw.righe.slice(0, 40) : [];
  if (!righeRaw.length) return { ok: false, motivo: "Nessun prodotto indicato" };

  let azienda = typeof raw.azienda === "string" && raw.azienda.trim() ? abbinaAzienda(raw.azienda, aziende) : null;
  if (typeof raw.azienda === "string" && raw.azienda.trim() && !azienda) return { ok: false, motivo: `Azienda "${raw.azienda.trim()}" non trovata` };

  const voci = righeRaw.map((r) => {
    const o = (r ?? {}) as { prodotto?: unknown; cartoni?: unknown; pezzi?: unknown };
    return {
      testo: typeof o.prodotto === "string" ? o.prodotto.trim().slice(0, 160) : "",
      cartoni: Number.isFinite(Number(o.cartoni)) && Number(o.cartoni) > 0 ? Math.round(Number(o.cartoni)) : 0,
      pezzi: Number.isFinite(Number(o.pezzi)) && Number(o.pezzi) > 0 ? Math.round(Number(o.pezzi)) : 0,
    };
  }).filter((v) => v.testo);
  if (!voci.length) return { ok: false, motivo: "Nessun prodotto indicato" };

  // Senza azienda detta: quella in cui si trovano tutti i prodotti riconosciuti.
  if (!azienda) {
    const trovate = new Set<string>();
    for (const v of voci) {
      const p = abbinaProdotto(v.testo, catalogo, acquistati);
      if (p) trovate.add(p.azienda_id);
    }
    if (trovate.size !== 1) return { ok: false, motivo: "Indica l'azienda dell'ordine" };
    const id = [...trovate][0];
    azienda = aziende.find((a) => a.id === id) ?? null;
    if (!azienda) return { ok: false, motivo: "Indica l'azienda dell'ordine" };
  }

  const delCatalogo = catalogo.filter((p) => p.azienda_id === azienda!.id);
  const righe: RigaOrdineChat[] = [];
  const nonTrovati: string[] = [];
  for (const v of voci) {
    const p = abbinaProdotto(v.testo, delCatalogo, acquistati);
    if (!p) {
      nonTrovati.push(v.testo);
      continue;
    }
    const ppc = p.pezzi_per_cartone && p.pezzi_per_cartone > 0 ? p.pezzi_per_cartone : 1;
    const cartoni = v.cartoni + (v.pezzi && ppc > 1 ? Math.floor(v.pezzi / ppc) : ppc === 1 ? v.pezzi : 0);
    const sfusi = v.pezzi && ppc > 1 ? v.pezzi % ppc : 0;
    const gia = righe.find((r) => r.prodotto_id === p.id);
    if (gia) {
      gia.cartoni += cartoni;
      gia.pezzi_sfusi += sfusi;
    } else righe.push({ prodotto_id: p.id, nome: nomeConFormato(p.nome, p.formato), cartoni, pezzi_sfusi: sfusi });
  }
  if (!righe.length) return { ok: false, motivo: `Prodotti non trovati nel catalogo di ${azienda.nome}: ${nonTrovati.join(", ")}` };
  const note = typeof raw.testo === "string" && raw.testo.trim() ? raw.testo.trim().slice(0, 500) : null;
  return { ok: true, ordine: { tipo: "ordine", azienda_id: azienda.id, azienda_nome: azienda.nome, righe, non_trovati: nonTrovati, note } };
}

/** Vero se l'errore dice che la tabella dei messaggi non c'è (migrazione 0053 non applicata). */
export function erroreTabellaChat(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  return e.code === "42P01" || e.code === "PGRST205" || /chat_cliente_messaggi|relation .* does not exist|schema cache/i.test(e.message ?? "");
}
