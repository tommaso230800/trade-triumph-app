/**
 * Report Analytics in PDF, con la stessa grafica del report Statistiche.
 *
 * Usa SOLO i numeri già calcolati dalla pagina Analytics (stessa sorgente,
 * stessi filtri, stessa regola di confronto): il PDF non ricalcola nulla e
 * quindi coincide con quello che si vede a schermo. Nessun dato inventato:
 * dove un valore manca (es. costi di acquisto) si scrive N/D e si spiega.
 */

import { formatNumber } from "@/lib/format";
import { plurale, variazione, SOGLIA_STABILE } from "@/lib/reportStatistiche/calcolo";
import { C, Documento, type FontReport, type Immagine, type Rgb } from "@/lib/reportStatistiche/pdf/motore";
import { barreMensili, barreOrizzontali, contributi, tessere, type Tessera } from "@/lib/reportStatistiche/pdf/grafici";
import { tabella, type Cella, type Colonna, type Riga } from "@/lib/reportStatistiche/pdf/tabella";
import { dataItaliana, etichettaPeriodoFile, perNomeFile, periodoItaliano } from "@/lib/reportStatistiche/nomi";
import type { DateRange } from "@/lib/productStats";

export interface ClienteAnalytics { id: string; nome: string; citta: string | null; fatturato: number; ordini: number; cartoni: number; pezzi: number }
export interface AziendaAnalytics { id: string; nome: string; fatturato: number; ordini: number; cartoni: number; prodotti: number }
export interface MarchioAnalytics { id: string; nome: string; azienda: string | null; fatturato: number; ordini: number; pezzi: number }
export interface ProdottoAnalytics { id: string; nome: string; azienda: string; marchio: string | null; fatturato: number; pezzi: number; cartoni: number; ordini: number }
export interface MeseAnalytics { mese: string; fatturato: number; ordini: number }

export interface DatiAnalyticsPdf {
  /** "Tutte le aziende" oppure il nome dell'azienda selezionata. */
  perimetro: string;
  /** Azienda unica del perimetro: il suo logo va in copertina e in testata. */
  azienda: { nome: string; logo: Immagine | null } | null;
  periodo: DateRange;
  periodoLabel: string;
  /** Stesso periodo dell'anno prima (fino allo stesso giorno se il periodo è in corso). */
  confronto: DateRange | null;
  filtriTesto: string[];
  totali: {
    fatturato: number; ordini: number; cartoni: number; pezzi: number; ordineMedio: number;
    scontoMedio: number; scontoCascataMedio: number; scontoMerceMedio: number;
    costoAcquisto: number; utileLordo: number; marginePct: number; costiMancanti: boolean;
  };
  /** Totali dell'anno prima sullo stesso periodo (null se non c'è confronto). */
  totaliPrev: { fatturato: number; ordini: number } | null;
  clienti: ClienteAnalytics[];
  /** Ordini del periodo senza cliente / senza azienda (contati dalla pagina). */
  senzaCliente: { fatturato: number; ordini: number; cartoni: number };
  senzaAzienda: { fatturato: number; ordini: number; cartoni: number };
  aziende: AziendaAnalytics[];
  marchi: MarchioAnalytics[];
  prodotti: ProdottoAnalytics[];
  /** Mesi del periodo scelto (come nel grafico della pagina). */
  mesiPeriodo: MeseAnalytics[];
  /** Anni solari a confronto mese per mese (grafico "anno su anno" della pagina). */
  annoSuAnno: { annoCurr: number; annoPrev: number; mesi: { mese: string; curr: number; prev: number; ordiniCurr: number; ordiniPrev: number }[] } | null;
  /** Valore dell'anno prima, sullo stesso periodo, per id. */
  prev: { clienti: Map<string, number>; aziende: Map<string, number>; marchi: Map<string, number>; prodotti: Map<string, number> } | null;
  /** Nomi dei clienti per chi non ha ordini nel periodo ma ne aveva l'anno prima. */
  nomiClienti: Map<string, { nome: string; citta: string | null }>;
}

export interface ControlloAnalytics { nome: string; atteso: string; ottenuto: string; ok: boolean; informativo?: boolean }

export interface EsitoPdfAnalytics {
  bytes: Uint8Array;
  nomeFile: string;
  pagine: number;
  controlli: ControlloAnalytics[];
  completo: boolean;
}

const TOLL = 0.01;
const somma = (xs: number[]) => xs.reduce((s, v) => s + (Number.isFinite(v) ? v : 0), 0);
const oggiIt = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} alle ${p(d.getHours())}:${p(d.getMinutes())}`;
};

type StatoCliente = "NUOVO" | "IN CRESCITA" | "IN CALO" | "STABILE" | "NON RIORDINATO" | null;
const COLORE_STATO: Record<Exclude<StatoCliente, null>, Rgb> = {
  NUOVO: C.accento, "IN CRESCITA": C.verde, "IN CALO": C.rosso, STABILE: C.secondario, "NON RIORDINATO": C.ambra,
};
/** Stessa regola della pagina (±5% sullo stesso periodo dell'anno prima). */
export function statoAnalytics(curr: number, prev: number | null): StatoCliente {
  if (prev == null) return null;
  if (prev <= 0.005) return curr > 0.005 ? "NUOVO" : null;
  if (curr <= 0.005) return "NON RIORDINATO";
  const pct = ((curr - prev) / prev) * 100;
  return pct > SOGLIA_STABILE ? "IN CRESCITA" : pct < -SOGLIA_STABILE ? "IN CALO" : "STABILE";
}
const cellaStato = (s: StatoCliente): Cella => (s ? { t: s, badge: COLORE_STATO[s] } : { t: "–", colore: C.secondario });

export function nomeFileAnalytics(perimetro: string, periodo: DateRange, confronto: DateRange | null): string {
  const chi = perimetro === "Tutte le aziende" ? "Tutte_le_aziende" : /^\d+ aziende$/.test(perimetro) ? "Aziende_selezionate" : perNomeFile(perimetro);
  const vs = confronto ? `_vs_${etichettaPeriodoFile(confronto)}` : "";
  return `AMG_Analisi_Vendite_${chi}_${etichettaPeriodoFile(periodo)}${vs}.pdf`;
}

/** Righe della classifica clienti: chi ha ordini nel periodo + chi li aveva solo l'anno prima. */
export function righeClienti(d: DatiAnalyticsPdf) {
  const righe = d.clienti.map((c) => {
    const prev = d.prev ? d.prev.clienti.get(c.id) ?? 0 : null;
    return { ...c, prev, stato: statoAnalytics(c.fatturato, prev) };
  });
  if (d.prev) {
    const presenti = new Set(d.clienti.map((c) => c.id));
    for (const [id, prev] of d.prev.clienti) {
      if (presenti.has(id) || prev <= 0.005) continue;
      const a = d.nomiClienti.get(id);
      righe.push({ id, nome: a?.nome ?? "Cliente non più in anagrafica", citta: a?.citta ?? null, fatturato: 0, ordini: 0, cartoni: 0, pezzi: 0, prev, stato: "NON RIORDINATO" });
    }
  }
  return righe.sort((a, b) => b.fatturato - a.fatturato || (b.prev ?? 0) - (a.prev ?? 0) || a.nome.localeCompare(b.nome, "it"));
}

/**
 * Ordini del periodo senza cliente (o senza azienda) nel CRM, ad esempio da
 * completare: sono nel totale della pagina ma in nessuna riga per cliente o
 * azienda, quindi vanno mostrati a parte invece di sparire. I valori del
 * periodo sono contati dalla pagina; quello dell'anno prima è ciò che resta del
 * totale dopo i clienti (le mappe dell'anno prima contano solo ordini con cliente).
 */
export function nonAssegnati(d: DatiAnalyticsPdf) {
  const voce = (r: { fatturato: number; ordini: number; cartoni: number }, prev: Map<string, number> | undefined) => {
    const p = d.totaliPrev && prev ? Math.round((d.totaliPrev.fatturato - somma([...prev.values()])) * 100) / 100 : null;
    return { ...r, presente: Math.abs(r.fatturato) > TOLL || r.ordini > 0, prev: p == null ? null : Math.abs(p) > TOLL ? p : 0 };
  };
  return { clienti: voce(d.senzaCliente, d.prev?.clienti), aziende: voce(d.senzaAzienda, d.prev?.aziende) };
}

export function controlliAnalytics(d: DatiAnalyticsPdf): ControlloAnalytics[] {
  const t = d.totali.fatturato;
  const eur = (v: number) => `${formatNumber(v, 2)} €`;
  const c = (nome: string, atteso: number, ottenuto: number, fmt: (v: number) => string = eur): ControlloAnalytics =>
    ({ nome, atteso: fmt(atteso), ottenuto: fmt(ottenuto), ok: Math.abs(atteso - ottenuto) <= TOLL });
  const na = nonAssegnati(d);
  const out: ControlloAnalytics[] = [
    c("Somma clienti + senza cliente = fatturato", t, somma(d.clienti.map((x) => x.fatturato)) + (na.clienti.presente ? na.clienti.fatturato : 0)),
    c("Somma aziende + senza azienda = fatturato", t, somma(d.aziende.map((x) => x.fatturato)) + (na.aziende.presente ? na.aziende.fatturato : 0)),
    c("Somma mesi = fatturato", t, somma(d.mesiPeriodo.map((x) => x.fatturato))),
    c("Somma mesi = ordini", d.totali.ordini, somma(d.mesiPeriodo.map((x) => x.ordini)), (v) => formatNumber(v, 0)),
  ];
  // I prodotti contano solo le righe d'ordine: voci da statistiche delle aziende e
  // sconti sul totale non sono attribuibili a un prodotto. È un dato informativo.
  for (const [chi, r] of [["cliente", na.clienti], ["azienda", na.aziende]] as const) {
    if (r.presente) out.push({ nome: `Ordini senza ${chi} (inclusi sopra)`, atteso: "", ottenuto: `${eur(r.fatturato)} · ${formatNumber(r.ordini, 0)} ordini`, ok: true, informativo: true });
  }
  const prodotti = somma(d.prodotti.map((x) => x.fatturato));
  out.push({ nome: "Somma prodotti (solo righe d'ordine)", atteso: eur(t), ottenuto: eur(prodotti), ok: true, informativo: true });
  return out;
}

export async function generaPdfAnalytics(d: DatiAnalyticsPdf, risorse: { font: FontReport | null; logoAmg: Immagine | null }): Promise<EsitoPdfAnalytics> {
  const titolo = "Analisi vendite";
  const doc = new Documento({ titolo, sottotitolo: `${d.perimetro} · ${periodoItaliano(d.periodo)}`, loghi: { amg: risorse.logoAmg }, font: risorse.font });
  const p = !!d.confronto && !!d.totaliPrev;
  const eCurr = d.periodo.from.slice(0, 4);
  const ePrev = d.confronto ? d.confronto.from.slice(0, 4) : "";
  const testata = d.azienda;
  const t = d.totali;
  const tp = d.totaliPrev;
  const v = (a: number, b: number | null | undefined) => variazione(a, b ?? 0, p && b != null);
  const vp = (a: number, b: number | null | undefined) => (p ? doc.varPct(v(a, b)) : undefined);
  const quota = (x: number) => (t.fatturato > 0 ? doc.pct((x / t.fatturato) * 100) : "–");
  const clienti = righeClienti(d);
  const na = nonAssegnati(d);
  const attivi = clienti.filter((c) => c.fatturato > 0.005);
  const conteggio = (s: StatoCliente) => clienti.filter((c) => c.stato === s).length;

  // ─── Copertina ─────────────────────────────────────────────────────────────
  const W = doc.larghezzaPagina;
  if (risorse.logoAmg) doc.immagine(risorse.logoAmg, doc.x0, 18, 62, 22, "left", "logo-amg");
  else { doc.font("bold", 20, C.navy); doc.testo("AMG · Agenzia Mazzi Group", doc.x0, 32); }
  if (d.azienda) {
    if (d.azienda.logo) doc.immagine(d.azienda.logo, W - doc.x0 - 62, 18, 62, 22, "right", `logo-${d.azienda.nome}`);
    else { doc.font("semi", 14, C.navy); doc.testo(doc.aCapo(d.azienda.nome, 70), W - doc.x0, 30, { align: "right" }); }
  }
  doc.linea(doc.x0, 48, W - doc.x0, 48, C.linea, 0.3);
  let y = 78;
  doc.font("semi", 10, C.accento);
  doc.testo("ANALISI VENDITE", doc.x0, y);
  y += 12;
  doc.font("display", 30, C.navy);
  const r = doc.aCapo(d.perimetro, doc.larghezza);
  doc.testo(r, doc.x0, y);
  y += r.length * 11 + 4;
  doc.font("normale", 12, C.testo);
  doc.testo(`${d.periodoLabel} · ${periodoItaliano(d.periodo)}`, doc.x0, y);
  y += 6.5;
  doc.font("normale", 11, C.secondario);
  doc.testo(d.confronto ? `Confronto con lo stesso periodo: ${periodoItaliano(d.confronto)}` : "Nessun periodo di confronto", doc.x0, y);
  y += 6;
  for (const f of d.filtriTesto) { doc.testo(doc.aCapo(f, doc.larghezza)[0], doc.x0, y); y += 5.5; }
  doc.y = Math.max(y + 14, 150);
  tessere(doc, [
    { etichetta: `Fatturato ${eCurr}`, valore: doc.euro(t.fatturato), variazione: vp(t.fatturato, tp?.fatturato), nota: p ? `vs ${doc.euro(tp!.fatturato)}` : undefined, protagonista: true },
    { etichetta: "Ordini", valore: doc.intero(t.ordini), variazione: vp(t.ordini, tp?.ordini), nota: p ? `vs ${doc.intero(tp!.ordini)}` : undefined },
    { etichetta: "Clienti con ordini", valore: doc.intero(attivi.length) },
  ], 3);
  doc.font("normale", 8.5, C.secondario);
  doc.testo(`Generato il ${oggiIt()} · Stessi numeri della pagina Analytics · Ordini annullati e in stand-by esclusi`, doc.x0, 262);

  // Pagina riservata all'indice.
  doc.nuovaPagina({ orientamento: "portrait", sezione: "Indice", azienda: testata });
  const paginaIndice = doc.pagina;

  // ─── Sintesi ───────────────────────────────────────────────────────────────
  doc.nuovaPagina({ orientamento: "portrait", sezione: "Sintesi", azienda: testata });
  doc.segna("Sintesi");
  doc.titoloSezione("Sintesi", `${periodoItaliano(d.periodo)}${d.confronto ? ` confrontato con ${periodoItaliano(d.confronto)}` : ""}`);
  const voci: Tessera[] = [
    { etichetta: `Fatturato ${eCurr}`, valore: doc.euro(t.fatturato), variazione: vp(t.fatturato, tp?.fatturato), nota: p ? `vs ${doc.euro(tp!.fatturato)}` : undefined, protagonista: true },
    { etichetta: "Ordini", valore: doc.intero(t.ordini), variazione: vp(t.ordini, tp?.ordini), nota: p ? `vs ${doc.intero(tp!.ordini)}` : undefined },
    { etichetta: "Ordine medio", valore: t.ordini > 0 ? doc.euro(t.ordineMedio) : "N/D" },
    { etichetta: "Cartoni", valore: doc.numero(t.cartoni) },
    { etichetta: "Pezzi", valore: doc.numero(t.pezzi) },
    { etichetta: "Margine lordo", valore: t.costiMancanti ? "N/D" : doc.pct(t.marginePct), nota: t.costiMancanti ? "costi di acquisto non inseriti" : `utile ${doc.euro(t.utileLordo)}` },
    { etichetta: "Clienti con ordini", valore: doc.intero(attivi.length) },
    { etichetta: "Clienti in crescita", valore: p ? doc.intero(conteggio("IN CRESCITA")) : "N/D", nota: p ? `oltre +${SOGLIA_STABILE}%` : undefined },
    { etichetta: "Clienti in calo", valore: p ? doc.intero(conteggio("IN CALO")) : "N/D", nota: p ? `oltre -${SOGLIA_STABILE}%` : undefined },
  ];
  tessere(doc, voci, 3);

  doc.sottotitolo("Punti chiave");
  for (const f of frasi(d, clienti, p, ePrev)) doc.paragrafo(f, { puntato: true });

  doc.sottotitolo("Margine e sconti", t.costiMancanti ? "costi di acquisto non disponibili" : undefined);
  tabella(doc, [{ titolo: "Voce", aCapo: true }, { titolo: "Valore", w: 40, align: "right" }], [
    { tipo: "dato", celle: ["Costo di acquisto", t.costiMancanti ? "N/D" : doc.euro(t.costoAcquisto)] },
    { tipo: "dato", celle: ["Utile lordo", t.costiMancanti ? "N/D" : { t: doc.euro(t.utileLordo), colore: t.utileLordo < 0 ? C.rosso : undefined }] },
    { tipo: "dato", celle: ["Margine", t.costiMancanti ? "N/D" : { t: doc.pct(t.marginePct), colore: t.marginePct < 0 ? C.rosso : undefined }] },
    { tipo: "dato", celle: ["Sconto a cascata medio", doc.pct(t.scontoCascataMedio)] },
    { tipo: "dato", celle: ["Sconto globale medio", doc.pct(t.scontoMedio)] },
    { tipo: "dato", celle: ["Sconto merce medio", doc.pct(t.scontoMerceMedio)] },
  ], { contestoBase: "Margine e sconti" });
  if (t.costiMancanti) doc.paragrafo("Margine non calcolabile: nei prodotti venduti mancano i costi di acquisto. Non è stimato.", { size: 8.5, colore: C.secondario });

  // ─── Andamento ─────────────────────────────────────────────────────────────
  doc.nuovaPagina({ orientamento: "portrait", sezione: "Andamento", azienda: testata });
  doc.segna("Andamento mensile");
  doc.titoloSezione("Andamento mensile", "Fatturato per mese del periodo scelto e confronto anno su anno, come nei grafici della pagina.");
  const mesiConDati = d.mesiPeriodo.filter((m) => m.fatturato > 0.005 || m.ordini > 0);
  if (d.annoSuAnno) {
    const a = d.annoSuAnno;
    barreMensili(doc, {
      titolo: `Fatturato per mese · ${a.annoCurr} e ${a.annoPrev}`, unita: "€", confronto: true, etichettaCurr: String(a.annoCurr), etichettaPrev: String(a.annoPrev), h: 62,
      mesi: a.mesi.map((m) => ({ etichetta: m.mese.slice(0, 3), curr: m.curr, prev: m.prev })),
    });
    const righe: Riga[] = a.mesi.filter((m) => m.curr > 0.005 || m.prev > 0.005).map((m) => {
      const vm = variazione(m.curr, m.prev, true);
      return { tipo: "dato", celle: [m.mese, doc.euro(m.curr), doc.euro(m.prev), { t: doc.varEuro(vm).t, colore: doc.varEuro(vm).c }, { t: doc.varPct(vm).t, colore: doc.varPct(vm).c }, doc.intero(m.ordiniCurr), doc.intero(m.ordiniPrev)] };
    });
    const tc = somma(a.mesi.map((m) => m.curr)), tpv = somma(a.mesi.map((m) => m.prev));
    const vt = variazione(tc, tpv, true);
    righe.push({ tipo: "totale", celle: ["Totale", doc.euro(tc), doc.euro(tpv), { t: doc.varEuro(vt).t, colore: doc.varEuro(vt).c }, { t: doc.varPct(vt).t, colore: doc.varPct(vt).c }, doc.intero(somma(a.mesi.map((m) => m.ordiniCurr))), doc.intero(somma(a.mesi.map((m) => m.ordiniPrev)))] });
    doc.sottotitolo("Anno su anno, mese per mese", "anni solari interi: il mese in corso è parziale");
    tabella(doc, [
      { titolo: "Mese", aCapo: true }, { titolo: `Fatturato ${a.annoCurr}`, w: 28, align: "right" }, { titolo: `Fatturato ${a.annoPrev}`, w: 28, align: "right" },
      { titolo: "Differenza", w: 26, align: "right" }, { titolo: "Var. %", w: 18, align: "right" }, { titolo: `Ordini ${a.annoCurr}`, w: 18, align: "right" }, { titolo: `Ordini ${a.annoPrev}`, w: 18, align: "right" },
    ], righe, { contestoBase: "Anno su anno", vuoto: "Nessun fatturato nei due anni." });
  } else if (mesiConDati.length) {
    barreMensili(doc, { titolo: "Fatturato per mese", unita: "€", confronto: false, etichettaCurr: eCurr, etichettaPrev: "", h: 62, mesi: d.mesiPeriodo.map((m) => ({ etichetta: m.mese.slice(0, 3), curr: m.fatturato, prev: 0 })) });
  }
  // Con il confronto anno su anno i mesi del periodo sono già nella tabella sopra.
  if (mesiConDati.length && !d.annoSuAnno) {
    doc.sottotitolo("Mesi del periodo scelto");
    const righe: Riga[] = mesiConDati.map((m) => ({ tipo: "dato", celle: [m.mese, doc.euro(m.fatturato), quota(m.fatturato), doc.intero(m.ordini), m.ordini > 0 ? doc.euro(m.fatturato / m.ordini) : "–"] }));
    righe.push({ tipo: "totale", celle: ["Totale", doc.euro(somma(d.mesiPeriodo.map((m) => m.fatturato))), t.fatturato > 0 ? "100,0%" : "–", doc.intero(somma(d.mesiPeriodo.map((m) => m.ordini))), ""] });
    tabella(doc, [{ titolo: "Mese", aCapo: true }, { titolo: "Fatturato", w: 32, align: "right" }, { titolo: "Quota", w: 18, align: "right" }, { titolo: "Ordini", w: 18, align: "right" }, { titolo: "Ordine medio", w: 26, align: "right" }], righe, { contestoBase: "Mesi del periodo" });
  }

  // ─── Aziende e marchi ──────────────────────────────────────────────────────
  // Con una sola azienda la tabella aziende ripeterebbe la copertina: restano i marchi.
  const piuAziende = d.aziende.length > 1;
  const titoloAz = piuAziende ? "Aziende e marchi" : "Marchi";
  doc.nuovaPagina({ orientamento: "portrait", sezione: titoloAz, azienda: testata });
  doc.segna(titoloAz);
  doc.titoloSezione(titoloAz, piuAziende ? `${plurale(d.aziende.length, "azienda", "aziende")} · ${plurale(d.marchi.length, "marchio", "marchi")} con fatturato nel periodo` : `${plurale(d.marchi.length, "marchio", "marchi")} con fatturato nel periodo`);
  if (d.aziende.length > 1) {
    barreOrizzontali(doc, {
      titolo: "Fatturato per azienda", nota: p ? `tacca = stesso periodo ${ePrev}` : undefined, confronto: p, etichettaCurr: eCurr, etichettaPrev: ePrev,
      voci: d.aziende.slice(0, 10).map((a) => ({ etichetta: a.nome, valore: a.fatturato, prev: d.prev?.aziende.get(a.id) ?? null, destra: `${doc.euro(a.fatturato)} · ${quota(a.fatturato)}` })),
    });
  }
  const colVar = (curr: number, prev: number | undefined): (Cella | string)[] => {
    if (!p) return [];
    const vv = variazione(curr, prev ?? 0, true);
    return [doc.euro(prev ?? 0), { t: doc.varPct(vv).t, colore: doc.varPct(vv).c }];
  };
  const colTitVar = (): Colonna[] => (p ? [{ titolo: `Fatturato ${ePrev}`, w: 26, align: "right" }, { titolo: "Var. %", w: 17, align: "right" }] : []);
  if (piuAziende || !d.marchi.length) {
  tabella(doc, [
    { titolo: "Azienda", aCapo: true }, { titolo: `Fatturato ${eCurr}`, w: 26, align: "right" }, ...colTitVar(), { titolo: "Quota", w: 15, align: "right" },
    { titolo: "Ordini", w: 14, align: "right" }, { titolo: "Cartoni", w: 16, align: "right" }, { titolo: "Prodotti venduti", w: 18, align: "right" },
  ], [
    ...d.aziende.map((a): Riga => ({ tipo: "dato", celle: [a.nome, doc.euro(a.fatturato), ...colVar(a.fatturato, d.prev?.aziende.get(a.id)), quota(a.fatturato), doc.intero(a.ordini), doc.numero(a.cartoni), doc.intero(a.prodotti)] })),
    ...(na.aziende.presente ? [{ tipo: "dato", celle: [{ t: "Ordini senza azienda", sotto: "da completare in Ordini", colore: C.ambra }, doc.euro(na.aziende.fatturato), ...colVar(na.aziende.fatturato, na.aziende.prev ?? undefined), quota(na.aziende.fatturato), doc.intero(na.aziende.ordini), doc.numero(na.aziende.cartoni), "–"] } as Riga] : []),
    { tipo: "totale", celle: ["Totale", doc.euro(t.fatturato), ...colVar(t.fatturato, p ? tp?.fatturato : undefined), t.fatturato > 0 ? "100,0%" : "–", doc.intero(t.ordini), doc.numero(t.cartoni), ""] },
  ], { contestoBase: "Aziende", vuoto: "Nessuna azienda con fatturato nel periodo." });
  }
  if (d.marchi.length) {
    if (piuAziende) doc.sottotitolo("Marchi", "ordinati per fatturato");
    tabella(doc, [
      { titolo: "Marchio", aCapo: true }, { titolo: `Fatturato ${eCurr}`, w: 26, align: "right" }, ...colTitVar(),
      { titolo: "Quota", w: 15, align: "right" }, { titolo: "Pezzi", w: 17, align: "right" },
    ], d.marchi.map((b): Riga => ({ tipo: "dato", celle: [{ t: b.nome, sotto: piuAziende ? b.azienda ?? undefined : undefined }, doc.euro(b.fatturato), ...colVar(b.fatturato, d.prev?.marchi.get(b.id)), quota(b.fatturato), doc.numero(b.pezzi)] })), { contestoBase: "Marchi" });
  }

  // ─── Clienti ───────────────────────────────────────────────────────────────
  doc.nuovaPagina({ orientamento: "landscape", sezione: "Clienti", azienda: testata });
  doc.segna("Classifica clienti");
  const persi = clienti.filter((c) => c.stato === "NON RIORDINATO");
  doc.titoloSezione("Classifica clienti", `${plurale(attivi.length, "cliente", "clienti")} con ordini nel periodo${persi.length ? ` · ${plurale(persi.length, "cliente", "clienti")} con ordini nello stesso periodo ${ePrev} e non in questo` : ""}`);
  const ordinati = attivi.map((c) => c.fatturato);
  const quotaTop = (n: number) => (t.fatturato > 0 ? (somma(ordinati.slice(0, n)) / t.fatturato) * 100 : 0);
  let cum = 0, per80 = 0;
  for (const x of ordinati) { cum += x; per80++; if (t.fatturato > 0 && cum / t.fatturato >= 0.8) break; }
  // Con un solo cliente le quote di concentrazione non dicono nulla.
  if (clienti.length > 1) tessere(doc, [
    { etichetta: "Clienti con ordini", valore: doc.intero(attivi.length) },
    { etichetta: "Quota primi 5 clienti", valore: t.fatturato > 0 ? doc.pct(quotaTop(5)) : "N/D" },
    { etichetta: "Quota primi 10 clienti", valore: t.fatturato > 0 ? doc.pct(quotaTop(10)) : "N/D" },
    { etichetta: "Clienti per l'80% del fatturato", valore: t.fatturato > 0 ? doc.intero(per80) : "N/D" },
  ], 4);
  let cumulata = 0;
  tabella(doc, [
    { titolo: "#", w: 8, align: "right" }, { titolo: "Cliente", aCapo: true }, { titolo: `Fatturato ${eCurr}`, w: 26, align: "right" },
    ...(p ? [{ titolo: `Fatturato ${ePrev}`, w: 26, align: "right" as const }, { titolo: "Differenza", w: 25, align: "right" as const }, { titolo: "Var. %", w: 17, align: "right" as const }] : []),
    { titolo: "Quota", w: 15, align: "right" }, { titolo: "Quota cumul.", w: 16, align: "right" }, { titolo: "Ordini", w: 14, align: "right" },
    { titolo: "Cartoni", w: 16, align: "right" }, { titolo: "Stato", w: 28 },
  ], clienti.map((c, i): Riga => {
    cumulata += c.fatturato;
    const vv = variazione(c.fatturato, c.prev ?? 0, p);
    return { tipo: "dato", celle: [
      String(i + 1), { t: c.nome, sotto: c.citta ?? undefined }, doc.euro(c.fatturato),
      ...(p ? [doc.euro(c.prev ?? 0), { t: doc.varEuro(vv).t, colore: doc.varEuro(vv).c }, { t: doc.varPct(vv).t, colore: doc.varPct(vv).c }] : []),
      quota(c.fatturato), c.fatturato > 0.005 ? quota(cumulata) : "–", doc.intero(c.ordini), doc.numero(c.cartoni), cellaStato(c.stato),
    ] };
  }).concat(na.clienti.presente ? [(() => {
    cumulata += na.clienti.fatturato;
    const vv = variazione(na.clienti.fatturato, na.clienti.prev ?? 0, p);
    return { tipo: "dato", celle: [
      "–", { t: "Ordini senza cliente", sotto: "da completare in Ordini", colore: C.ambra }, doc.euro(na.clienti.fatturato),
      ...(p ? [doc.euro(na.clienti.prev ?? 0), { t: doc.varEuro(vv).t, colore: doc.varEuro(vv).c }, { t: doc.varPct(vv).t, colore: doc.varPct(vv).c }] : []),
      quota(na.clienti.fatturato), quota(cumulata), doc.intero(na.clienti.ordini), doc.numero(na.clienti.cartoni), "–",
    ] } as Riga;
  })()] : []).concat([{ tipo: "totale", celle: ["", "Totale", doc.euro(t.fatturato),
    ...(p ? [doc.euro(tp?.fatturato ?? 0), "", ""] : []), t.fatturato > 0 ? "100,0%" : "–", "", doc.intero(t.ordini), doc.numero(t.cartoni), ""] }]),
  { contestoBase: "Classifica clienti", vuoto: "Nessun cliente con ordini nel periodo." });

  if (p) {
    const conDiff = clienti.map((c) => ({ c, diff: c.fatturato - (c.prev ?? 0) })).filter((x) => Math.abs(x.diff) > 0.005);
    const su = conDiff.filter((x) => x.diff > 0).sort((a, b) => b.diff - a.diff).slice(0, 8);
    const giu = conDiff.filter((x) => x.diff < 0).sort((a, b) => a.diff - b.diff).slice(0, 8);
    if (su.length + giu.length > 1) {
      doc.nuovaPagina({ orientamento: "portrait", sezione: "Clienti", azienda: testata });
      doc.segna("Clienti in crescita e in calo", 1);
      doc.titoloSezione("Clienti in crescita e in calo", `differenza di fatturato rispetto allo stesso periodo ${ePrev}`);
      contributi(doc, { titolo: "Chi ha fatto la differenza", voci: [...su, ...giu].map((x) => ({ etichetta: x.c.nome, diff: x.diff, destra: doc.varEuro(variazione(x.c.fatturato, x.c.prev ?? 0, true)).t })) });
      if (persi.length) {
        doc.sottotitolo("Clienti da recuperare", `con ordini nello stesso periodo ${ePrev}, nessuno in questo`);
        tabella(doc, [{ titolo: "Cliente", aCapo: true }, { titolo: `Fatturato ${ePrev}`, w: 32, align: "right" }], persi.sort((a, b) => (b.prev ?? 0) - (a.prev ?? 0)).map((c): Riga => ({ tipo: "dato", celle: [{ t: c.nome, sotto: c.citta ?? undefined }, doc.euro(c.prev ?? 0)] })), { contestoBase: "Clienti da recuperare" });
      }
    }
  }

  // ─── Prodotti ──────────────────────────────────────────────────────────────
  doc.nuovaPagina({ orientamento: "landscape", sezione: "Prodotti", azienda: testata });
  doc.segna("Prodotti");
  doc.titoloSezione("Prodotti", `${plurale(d.prodotti.length, "prodotto venduto", "prodotti venduti")} nel periodo, per azienda. Valori delle righe d'ordine.`);
  const perAzienda = new Map<string, ProdottoAnalytics[]>();
  for (const x of d.prodotti) perAzienda.set(x.azienda || "Senza azienda", [...(perAzienda.get(x.azienda || "Senza azienda") ?? []), x]);
  const gruppi = [...perAzienda.entries()].map(([nome, lista]) => ({ nome, lista: lista.sort((a, b) => b.fatturato - a.fatturato), tot: somma(lista.map((x) => x.fatturato)) })).sort((a, b) => b.tot - a.tot);
  const totProdotti = somma(d.prodotti.map((x) => x.fatturato));
  const qp = (x: number) => (totProdotti > 0 ? doc.pct((x / totProdotti) * 100) : "–");
  const righeProdotti: Riga[] = [];
  for (const g of gruppi) {
    if (gruppi.length > 1) righeProdotti.push({ tipo: "gruppo", celle: [], testo: g.nome, segue: { livello: 0, testo: g.nome } });
    for (const x of g.lista) {
      righeProdotti.push({ tipo: "dato", celle: [{ t: x.nome, sotto: x.marchio ?? undefined }, doc.euro(x.fatturato), ...colVar(x.fatturato, d.prev?.prodotti.get(x.id)), qp(x.fatturato), doc.numero(x.cartoni), doc.numero(x.pezzi), doc.intero(x.ordini), x.pezzi > 0 ? doc.euro(x.fatturato / x.pezzi) : "–"] });
    }
    if (gruppi.length > 1) righeProdotti.push({ tipo: "subtotale", celle: [`Totale ${g.nome}`, doc.euro(g.tot), ...colVar(g.tot, p ? somma(g.lista.map((x) => d.prev?.prodotti.get(x.id) ?? 0)) : undefined), qp(g.tot), doc.numero(somma(g.lista.map((x) => x.cartoni))), doc.numero(somma(g.lista.map((x) => x.pezzi))), "", ""] });
  }
  righeProdotti.push({ tipo: "totale", celle: ["Totale prodotti", doc.euro(totProdotti), ...colVar(totProdotti, p ? somma(d.prodotti.map((x) => d.prev?.prodotti.get(x.id) ?? 0)) : undefined), totProdotti > 0 ? "100,0%" : "–", doc.numero(somma(d.prodotti.map((x) => x.cartoni))), doc.numero(somma(d.prodotti.map((x) => x.pezzi))), "", ""] });
  tabella(doc, [
    { titolo: "Prodotto", aCapo: true }, { titolo: `Fatturato ${eCurr}`, w: 27, align: "right" }, ...colTitVar(), { titolo: "Quota", w: 15, align: "right" },
    { titolo: "Cartoni", w: 17, align: "right" }, { titolo: "Pezzi", w: 18, align: "right" }, { titolo: "Ordini", w: 15, align: "right" }, { titolo: "Prezzo medio €/pz", w: 22, align: "right" },
  ], righeProdotti, { contestoBase: "Prodotti", vuoto: "Nessun prodotto venduto nel periodo." });
  if (Math.abs(totProdotti - t.fatturato) > TOLL) {
    doc.paragrafo(`Il totale dei prodotti (${doc.euro(totProdotti)}) è diverso dal fatturato (${doc.euro(t.fatturato)}): il fatturato comprende anche i totali comunicati dalle aziende (statistiche) e gli importi degli ordini non attribuibili a un singolo prodotto.`, { size: 8.5, colore: C.secondario });
  }

  // ─── Controlli e metodo ────────────────────────────────────────────────────
  const controlli = controlliAnalytics(d);
  doc.nuovaPagina({ orientamento: "portrait", sezione: "Controlli e metodologia", azienda: testata });
  doc.segna("Controlli e metodologia");
  doc.titoloSezione("Controlli e metodologia", "Ogni totale del PDF è ricontrollato con le sue parti prima della consegna.");
  const tuttiControlli = (): ControlloAnalytics[] => [
    ...controlli,
    { nome: "Nessun valore non numerico nel PDF", atteso: "0", ottenuto: String(doc.anomalie.length), ok: doc.anomalie.length === 0 },
    { nome: "Font professionale incorporato", atteso: "sì", ottenuto: doc.fontIncorporato ? "sì" : "no", ok: doc.fontIncorporato },
  ];
  tabella(doc, [{ titolo: "Controllo", aCapo: true }, { titolo: "Atteso", w: 34, align: "right" }, { titolo: "Ottenuto", w: 34, align: "right" }, { titolo: "Esito", w: 22 }],
    tuttiControlli().map((k): Riga => ({ tipo: "dato", celle: [k.nome, k.atteso, k.ottenuto, k.informativo ? { t: "INFO", badge: C.secondario } : { t: k.ok ? "OK" : "ERRORE", badge: k.ok ? C.verde : C.rosso }] })), { contestoBase: "Controlli" });
  doc.sottotitolo("Come sono calcolati i numeri");
  for (const f of [
    "Stessa fonte e stessi filtri della pagina Analytics: periodo, aziende, clienti e marchi selezionati.",
    "Fatturato: totale degli ordini del periodo (annullati e in stand-by esclusi) più i totali comunicati dalle aziende nelle Statistiche aziende, che non contano come ordini.",
    `Confronto: stesso periodo dell'anno prima${d.confronto ? ` (${periodoItaliano(d.confronto)})` : ""}; se il periodo è in corso, fino allo stesso giorno. Il grafico anno su anno confronta invece gli anni solari interi, come nella pagina.`,
    `Stati dei clienti: IN CRESCITA / IN CALO oltre ±${SOGLIA_STABILE}%, STABILE entro ±${SOGLIA_STABILE}%, NUOVO senza fatturato nello stesso periodo dell'anno prima, NON RIORDINATO con fatturato solo l'anno prima.`,
    "Margine: calcolato solo se nei prodotti ci sono i costi di acquisto; altrimenti N/D, mai stimato.",
  ]) doc.paragrafo(f, { puntato: true, size: 8.5 });

  const finali = tuttiControlli();
  const completo = finali.every((k) => k.ok);
  doc.pdf.setPage(1);
  doc.font("semi", 8.5, completo ? C.verde : C.rosso);
  const nOk = finali.filter((k) => k.ok && !k.informativo).length, nTot = finali.filter((k) => !k.informativo).length;
  doc.testo(`Controlli superati: ${nOk} su ${nTot}${completo ? " · documento completo" : " · documento NON completo"}`, doc.x0, 268);

  doc.scriviIndice(paginaIndice, 1);
  doc.finalizza();
  const bytes = new Uint8Array(doc.pdf.output("arraybuffer"));
  return { bytes, nomeFile: nomeFileAnalytics(d.perimetro, d.periodo, d.confronto), pagine: doc.pagina, controlli: finali, completo };
}

/** Frasi di sintesi costruite solo con numeri presenti nel report. */
export function frasi(d: DatiAnalyticsPdf, clienti: ReturnType<typeof righeClienti>, p: boolean, ePrev: string): string[] {
  const out: string[] = [];
  const t = d.totali;
  const eur = (n: number) => `${formatNumber(n, 2)} €`;
  const segno = (n: number) => `${n >= 0 ? "+" : "-"}${eur(Math.abs(n))}`;
  if (p && d.totaliPrev) {
    const vv = variazione(t.fatturato, d.totaliPrev.fatturato, true);
    if (vv.tipo === "pct") out.push(`Fatturato ${eur(t.fatturato)}: ${vv.pct >= 0 ? "+" : "-"}${formatNumber(Math.abs(vv.pct), 1)}% rispetto allo stesso periodo ${ePrev} (${segno(vv.diff)}).`);
    else if (vv.tipo === "nuovo") out.push(`Fatturato ${eur(t.fatturato)}: nello stesso periodo ${ePrev} non risultano vendite di questa selezione.`);
    else out.push(`Fatturato ${eur(t.fatturato)} in ${plurale(t.ordini, "ordine", "ordini")}.`);
  } else out.push(`Fatturato ${eur(t.fatturato)} in ${plurale(t.ordini, "ordine", "ordini")}.`);
  const conDati = d.mesiPeriodo.filter((m) => m.fatturato > 0.005);
  if (conDati.length > 1) {
    const rec = conDati.reduce((a, b) => (b.fatturato > a.fatturato ? b : a));
    out.push(`Mese migliore del periodo: ${rec.mese} con ${eur(rec.fatturato)}.`);
  }
  if (p) {
    const su = clienti.filter((c) => c.stato === "IN CRESCITA").sort((a, b) => (b.fatturato - (b.prev ?? 0)) - (a.fatturato - (a.prev ?? 0)));
    const giu = clienti.filter((c) => c.stato === "IN CALO").sort((a, b) => (a.fatturato - (a.prev ?? 0)) - (b.fatturato - (b.prev ?? 0)));
    const persi = clienti.filter((c) => c.stato === "NON RIORDINATO");
    const nuovi = clienti.filter((c) => c.stato === "NUOVO");
    if (su.length) out.push(`${plurale(su.length, "cliente in crescita", "clienti in crescita")}: ${su.slice(0, 3).map((c) => `${c.nome} (${segno(c.fatturato - (c.prev ?? 0))})`).join(", ")}.`);
    if (giu.length) out.push(`${plurale(giu.length, "cliente in calo", "clienti in calo")}: ${giu.slice(0, 3).map((c) => `${c.nome} (${segno(c.fatturato - (c.prev ?? 0))})`).join(", ")}.`);
    if (nuovi.length) out.push(`${plurale(nuovi.length, "cliente senza fatturato", "clienti senza fatturato")} nello stesso periodo ${ePrev}: ${eur(nuovi.reduce((s, c) => s + c.fatturato, 0))} in questo.`);
    if (persi.length) out.push(`${persi.length === 1 ? "1 cliente non ha" : `${formatNumber(persi.length, 0)} clienti non hanno`} ordini in questo periodo: nello stesso periodo ${ePrev} ${persi.length === 1 ? "valeva" : "valevano"} ${eur(persi.reduce((s, c) => s + (c.prev ?? 0), 0))}.`);
  }
  const attivi = clienti.filter((c) => c.fatturato > 0.005);
  if (t.fatturato > 0 && attivi.length >= 5) out.push(`I primi 5 clienti valgono il ${formatNumber((somma(attivi.slice(0, 5).map((c) => c.fatturato)) / t.fatturato) * 100, 1)}% del fatturato.`);
  const top = d.aziende[0];
  if (top && t.fatturato > 0 && d.aziende.length > 1) out.push(`Azienda principale: ${top.nome}, ${eur(top.fatturato)} (${formatNumber((top.fatturato / t.fatturato) * 100, 1)}% del totale).`);
  const na = nonAssegnati(d);
  const quanti = (n: number) => (n === 1 ? "1 ordine" : `${formatNumber(n, 0)} ordini`);
  if (na.clienti.presente && na.aziende.presente && Math.abs(na.clienti.fatturato - na.aziende.fatturato) <= TOLL && na.clienti.ordini === na.aziende.ordini) {
    out.push(`${eur(na.clienti.fatturato)} in ${quanti(na.clienti.ordini)} senza cliente né azienda: sono nel totale, completali in Ordini.`);
  } else {
    if (na.clienti.presente) out.push(`${eur(na.clienti.fatturato)} in ${quanti(na.clienti.ordini)} senza cliente: sono nel totale, completali in Ordini.`);
    if (na.aziende.presente) out.push(`${eur(na.aziende.fatturato)} in ${quanti(na.aziende.ordini)} senza azienda: sono nel totale, completali in Ordini.`);
  }
  if (t.costiMancanti) out.push("Margine non disponibile: mancano i costi di acquisto dei prodotti.");
  else if (t.fatturato > 0) out.push(`Margine lordo ${formatNumber(t.marginePct, 1)}% (utile ${eur(t.utileLordo)}).`);
  return out;
}

export const _interni = { dataItaliana };
