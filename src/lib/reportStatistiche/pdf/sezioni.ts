/**
 * Sezioni del report Statistiche. Ogni funzione riceve il modello già
 * calcolato e si limita a impaginarlo: nessun calcolo di business qui.
 */

import {
  plurale, variazione, type BloccoAzienda, type BloccoCliente, type Misure, type Modello, type RigaCliente, type RigaClienteProdotto,
  type RigaProdotto, type StatoCliente,
} from "../calcolo";
import { formatNumber } from "@/lib/format";
import { dataItaliana, periodoItaliano, type TipoReport } from "../nomi";
import { frasiSintesi, valoreMedioOrdine } from "../testi";
import { barreMensili, barreOrizzontali, contributi, tessere, type Tessera } from "./grafici";
import { C, Documento, type Immagine, type Rgb } from "./motore";
import { tabella, type Cella, type Colonna, type Riga } from "./tabella";

export interface Contesto {
  doc: Documento;
  m: Modello;
  tipo: TipoReport;
  titolo: string;
  /** Etichette dei due periodi nelle colonne (es. "2026" e "2025"). */
  eCurr: string;
  ePrev: string;
  loghi: { amg: Immagine | null; aziende: Map<string, Immagine | null> };
  /** Nome dell'azienda se il report riguarda una sola mandante. */
  mandante: BloccoAzienda | null;
  /** Prodotti effettivamente scritti nelle tabelle (controllo di completezza). */
  esportati: Set<string>;
  /** Coppie azienda|cliente scritte nel dettaglio clienti. */
  clientiEsportati: Set<string>;
  filtriTesto: string[];
  generatoIl: string;
}

const vend = (m: Misure) => m.valore > 0.005 || m.cartoni > 0 || m.sfusi > 0;
const conf = (c: Contesto) => c.m.confronto;

/** Etichetta della colonna di un periodo. */
export function etichettePeriodi(m: Modello): { eCurr: string; ePrev: string } {
  const p = m.filtri.periodo, q = m.periodoPrev;
  const stessoAnno = (r: { from: string; to: string }) => r.from.slice(0, 4) === r.to.slice(0, 4);
  const eCurr = stessoAnno(p) ? p.from.slice(0, 4) : "Periodo";
  const ePrev = q ? (stessoAnno(q) ? q.from.slice(0, 4) : "Confronto") : "";
  return { eCurr: eCurr === ePrev ? "Periodo" : eCurr, ePrev: eCurr === ePrev ? "Confronto" : ePrev };
}

function cellaVar(c: Contesto, curr: number, prev: number, tipo: "pct" | "euro" | "num"): Cella {
  const v = variazione(curr, prev, conf(c));
  const r = tipo === "pct" ? c.doc.varPct(v) : tipo === "euro" ? c.doc.varEuro(v) : c.doc.varNumero(v);
  return { t: r.t, colore: r.c };
}

function cellaStato(stato: RigaProdotto["stato"]): Cella {
  return stato ? { t: stato, badge: Documento.coloreStato(stato) } : { t: "" };
}

const ETICHETTA_STATO_CLIENTE: Record<StatoCliente, { t: string; c: Rgb } | null> = {
  nuovo: { t: "NUOVO", c: C.accento },
  riattivato: { t: "RIATTIVATO", c: C.accento },
  perso: { t: "NON RIORDINA", c: C.ambra },
  "in crescita": { t: "IN CRESCITA", c: C.verde },
  "in calo": { t: "IN CALO", c: C.rosso },
  stabile: { t: "STABILE", c: C.secondario },
  attivo: { t: "ATTIVO", c: C.secondario },
  inattivo: null,
};
const cellaStatoCliente = (s: StatoCliente): Cella => {
  const e = ETICHETTA_STATO_CLIENTE[s];
  return e ? { t: e.t, badge: e.c } : { t: "–", colore: C.secondario };
};

const prezzoPezzo = (c: Contesto, m: Misure) => (m.pezzi > 0 && m.righeSenzaConfezione === 0 ? c.doc.euro(m.valore / m.pezzi) : "–");
const prezzoCartone = (c: Contesto, m: Misure) => (m.cartoni > 0 && m.sfusi === 0 ? c.doc.euro(m.valore / m.cartoni) : "–");

// ─── Copertina ───────────────────────────────────────────────────────────────

export function copertina(c: Contesto) {
  const { doc, m } = c;
  doc.pdf.setPage(1);
  const W = doc.larghezzaPagina;
  // Fascia alta con i due loghi.
  if (c.loghi.amg) doc.immagine(c.loghi.amg, doc.x0, 18, 62, 22, "left", "logo-amg");
  else { doc.font("bold", 20, C.navy); doc.testo("AMG · Agenzia Mazzi Group", doc.x0, 32); }
  if (c.mandante) {
    const logo = c.loghi.aziende.get(c.mandante.id) ?? null;
    if (logo) doc.immagine(logo, W - doc.x0 - 62, 18, 62, 22, "right", `logo-${c.mandante.nome}`);
    else { doc.font("semi", 14, C.navy); doc.testo(doc.aCapo(c.mandante.nome, 70), W - doc.x0, 30, { align: "right" }); }
  }
  doc.linea(doc.x0, 48, W - doc.x0, 48, C.linea, 0.3);

  let y = 78;
  doc.font("semi", 10, C.accento);
  doc.testo(c.titolo.toUpperCase(), doc.x0, y);
  y += 12;
  doc.font("display", 30, C.navy);
  const titolo = c.mandante ? c.mandante.nome : "Tutte le aziende";
  const r = doc.aCapo(titolo, doc.larghezza);
  doc.testo(r, doc.x0, y);
  y += r.length * 11 + 4;
  doc.font("normale", 12, C.testo);
  doc.testo(`Periodo ${periodoItaliano(m.filtri.periodo)}`, doc.x0, y);
  y += 6.5;
  doc.font("normale", 11, C.secondario);
  doc.testo(m.periodoPrev ? `Confronto con lo stesso periodo: ${periodoItaliano(m.periodoPrev)}` : "Nessun periodo di confronto", doc.x0, y);
  y += 6;
  for (const f of c.filtriTesto) { doc.testo(f, doc.x0, y); y += 5.5; }

  // Dato protagonista.
  doc.y = Math.max(y + 14, 150);
  const v = variazione(m.totale.curr.valore, m.totale.prev.valore, m.confronto);
  tessere(doc, [
    { etichetta: `Valore ordini ${c.eCurr}`, valore: doc.euro(m.totale.curr.valore), variazione: m.periodoPrev ? doc.varPct(v) : undefined, nota: m.periodoPrev ? `vs ${doc.euro(m.totale.prev.valore)}` : undefined, protagonista: true },
    { etichetta: "Cartoni venduti", valore: doc.numero(m.totale.curr.cartoni), variazione: m.periodoPrev ? doc.varPct(variazione(m.totale.curr.cartoni, m.totale.prev.cartoni, m.confronto)) : undefined },
    { etichetta: "Clienti attivi", valore: doc.intero(m.conteggiClienti.attivi), nota: m.periodoPrev ? `${doc.intero(m.conteggiClienti.attiviPrev)} nel ${c.ePrev}` : undefined },
  ], 3);
  doc.font("normale", 8.5, C.secondario);
  doc.testo(`Generato il ${c.generatoIl} · Valori da ordini (non fatture), al netto dell'IVA · Ordini annullati e in stand-by esclusi`, doc.x0, 262);
}

/** Esito dei controlli sulla copertina (scritto alla fine, quando è noto). */
export function esitoInCopertina(c: Contesto, ok: boolean, testo: string) {
  const { doc } = c;
  doc.pdf.setPage(1);
  doc.font("semi", 8.5, ok ? C.verde : C.rosso);
  doc.testo(testo, doc.x0, 268);
}

// ─── Sintesi ────────────────────────────────────────────────────────────────

export function sintesi(c: Contesto) {
  const { doc, m } = c;
  doc.nuovaPagina({ orientamento: "portrait", sezione: "Sintesi", azienda: aziendaTestata(c) });
  doc.segna("Sintesi direzionale");
  doc.titoloSezione("Sintesi direzionale", `${periodoItaliano(m.filtri.periodo)}${m.periodoPrev ? ` confrontato con ${periodoItaliano(m.periodoPrev)}` : ""}`);
  const t = m.totale;
  const p = !!m.periodoPrev;
  const vm = (x: Misure) => valoreMedioOrdine(x);
  const vmC = vm(t.curr), vmP = vm(t.prev);
  const refC = m.prodotti.filter((x) => vend(x.curr)).length;
  const refP = m.prodotti.filter((x) => vend(x.prev)).length;
  const k = m.conteggiClienti;
  const varP = (a: number, b: number) => (p ? doc.varPct(variazione(a, b, m.confronto)) : undefined);
  const voci: Tessera[] = [
    { etichetta: `Valore ordini ${c.eCurr}`, valore: doc.euro(t.curr.valore), variazione: varP(t.curr.valore, t.prev.valore), nota: p ? `vs ${doc.euro(t.prev.valore)}` : undefined, protagonista: true },
    { etichetta: "Cartoni venduti", valore: doc.numero(t.curr.cartoni), variazione: varP(t.curr.cartoni, t.prev.cartoni), nota: p ? `vs ${doc.numero(t.prev.cartoni)}` : undefined },
    { etichetta: "Pezzi venduti", valore: doc.numero(t.curr.pezzi), variazione: varP(t.curr.pezzi, t.prev.pezzi), nota: t.curr.omaggioPezzi > 0 ? `+ ${doc.numero(t.curr.omaggioPezzi)} in omaggio` : undefined },
    { etichetta: "Ordini", valore: doc.intero(t.curr.ordini), variazione: varP(t.curr.ordini, t.prev.ordini), nota: p ? `vs ${doc.intero(t.prev.ordini)}` : undefined },
    { etichetta: "Valore medio ordine", valore: vmC == null ? "N/D" : doc.euro(vmC), variazione: p && vmC != null && vmP != null ? varP(vmC, vmP) : undefined, nota: p && vmP != null ? `vs ${doc.euro(vmP)}` : undefined },
    { etichetta: "Referenze vendute", valore: doc.intero(refC), variazione: varP(refC, refP), nota: p ? `vs ${doc.intero(refP)}` : undefined },
    { etichetta: "Clienti attivi", valore: doc.intero(k.attivi), variazione: varP(k.attivi, k.attiviPrev), nota: p ? `vs ${doc.intero(k.attiviPrev)}` : undefined },
    { etichetta: "Nuovi clienti", valore: doc.intero(k.nuovo), nota: "primo ordine nel periodo" },
    { etichetta: "Clienti riattivati", valore: p ? doc.intero(k.riattivato) : "N/D", nota: "assenti nel periodo di confronto" },
    { etichetta: "Clienti che non hanno riordinato", valore: p ? doc.intero(k.perso) : "N/D", nota: p ? `attivi nel ${c.ePrev}` : undefined },
    { etichetta: "Clienti in crescita", valore: p ? doc.intero(k["in crescita"]) : "N/D", nota: "oltre +5%" },
    { etichetta: "Clienti in calo", valore: p ? doc.intero(k["in calo"]) : "N/D", nota: "oltre -5%" },
  ];
  tessere(doc, voci, 3);
  if (m.nonAttribuitoCurr > 0.005) {
    doc.paragrafo(`Valore complessivo degli ordini del periodo: ${doc.euro(m.copertura.curr.valoreOrdini)}, di cui ${doc.euro(m.nonAttribuitoCurr)} in ordini registrati solo come totale (senza dettaglio prodotto, quindi non ripartibili sui prodotti).`, { size: 8.5, colore: C.secondario });
  }
  doc.sottotitolo("Sintesi commerciale", undefined, 20);
  for (const f of frasiSintesi(m, c.ePrev)) doc.paragrafo(f, { puntato: true });
  avvisi(c);
}

function avvisi(c: Contesto) {
  const { doc, m } = c;
  if (!m.avvisi.length) return;
  doc.y += 2;
  doc.sottotitolo("Qualità dei dati", undefined, 12);
  for (const a of m.avvisi) doc.paragrafo(a, { puntato: true, colore: C.ambra, size: 8.5 });
}

// ─── Andamento mensile ───────────────────────────────────────────────────────

export function andamento(c: Contesto) {
  const { doc, m } = c;
  doc.nuovaPagina({ orientamento: "portrait", sezione: "Andamento mensile", azienda: aziendaTestata(c) });
  doc.segna("Andamento mensile");
  doc.titoloSezione("Andamento mensile", "Valore ordini e cartoni per mese, confrontati con gli stessi mesi del periodo precedente.");
  const p = !!m.periodoPrev && m.confronto;
  barreMensili(doc, { titolo: "Valore ordini per mese", mesi: m.mesi.map((x) => ({ etichetta: x.etichetta, curr: x.curr.valore, prev: x.prev.valore })), unita: "€", confronto: p, etichettaCurr: c.eCurr, etichettaPrev: c.ePrev });
  barreMensili(doc, { titolo: "Cartoni venduti per mese", mesi: m.mesi.map((x) => ({ etichetta: x.etichetta, curr: x.curr.cartoni, prev: x.prev.cartoni })), unita: "", confronto: p, etichettaCurr: c.eCurr, etichettaPrev: c.ePrev, h: 52 });
  tabellaMensile(c, m.mesi, m.totale);
}

function tabellaMensile(c: Contesto, mesi: Modello["mesi"], tot: Modello["totale"]) {
  const { doc } = c;
  const p = !!c.m.periodoPrev;
  const col: Colonna[] = p
    ? [{ titolo: "Mese", w: 22 }, { titolo: `Valore ${c.eCurr}`, align: "right" }, { titolo: `Valore ${c.ePrev}`, align: "right" }, { titolo: "Differenza", align: "right" }, { titolo: "Var. %", align: "right", w: 18 }, { titolo: `Cartoni ${c.eCurr}`, align: "right", w: 20 }, { titolo: `Cartoni ${c.ePrev}`, align: "right", w: 20 }, { titolo: "Var. %", align: "right", w: 17 }, { titolo: "Ordini", align: "right", w: 14 }]
    : [{ titolo: "Mese", w: 30 }, { titolo: `Valore ${c.eCurr}`, align: "right" }, { titolo: "Cartoni", align: "right" }, { titolo: "Pezzi", align: "right" }, { titolo: "Ordini", align: "right" }];
  const riga = (et: string, cu: Misure, pr: Misure, tipo: "dato" | "totale"): Riga => ({
    tipo,
    celle: p
      ? [et, doc.euro(cu.valore), doc.euro(pr.valore), cellaVar(c, cu.valore, pr.valore, "euro"), cellaVar(c, cu.valore, pr.valore, "pct"), doc.numero(cu.cartoni), doc.numero(pr.cartoni), cellaVar(c, cu.cartoni, pr.cartoni, "pct"), doc.intero(cu.ordini)]
      : [et, doc.euro(cu.valore), doc.numero(cu.cartoni), doc.numero(cu.pezzi), doc.intero(cu.ordini)],
  });
  doc.sottotitolo("Dettaglio mensile", undefined, 40);
  tabella(doc, col, [...mesi.map((x) => riga(`${x.etichetta} ${x.anno}`.replace(/ (\d{2}) (\d{4})$/, " $2"), x.curr, x.prev, "dato")), riga("Totale", tot.curr, tot.prev, "totale")], { contestoBase: "Dettaglio mensile" });
}

// ─── Classifiche e grafici ───────────────────────────────────────────────────

export function classifiche(c: Contesto) {
  const { doc, m } = c;
  doc.nuovaPagina({ orientamento: "portrait", sezione: "Mix e classifiche", azienda: aziendaTestata(c) });
  doc.segna("Mix e classifiche");
  doc.titoloSezione("Mix e classifiche");
  const p = m.confronto;
  const tot = m.totale.curr.valore;
  const quota = (v: number) => (tot > 0 ? ` · ${doc.pct((v / tot) * 100)}` : "");
  if (!c.mandante && m.aziende.length > 1) {
    barreOrizzontali(doc, {
      titolo: "Mix per azienda", nota: "Quota del valore ordini del periodo; la tacca indica il valore del periodo di confronto.", confronto: p, etichettaCurr: c.eCurr, etichettaPrev: c.ePrev,
      voci: m.aziende.filter((a) => vend(a.curr) || vend(a.prev)).map((a) => ({ etichetta: a.nome, valore: a.curr.valore, prev: a.prev.valore, destra: `${doc.euro(a.curr.valore)}${quota(a.curr.valore)}` })),
    });
  }
  barreOrizzontali(doc, {
    titolo: "Primi 10 clienti", confronto: p, etichettaCurr: c.eCurr, etichettaPrev: c.ePrev,
    voci: [...m.clienti].sort((a, b) => b.curr.valore - a.curr.valore).filter((x) => x.curr.valore > 0).slice(0, 10).map((x) => ({ etichetta: x.nome, valore: x.curr.valore, prev: x.prev.valore, destra: `${doc.euro(x.curr.valore)}${quota(x.curr.valore)}` })),
  });
  barreOrizzontali(doc, {
    titolo: "Primi 10 prodotti", confronto: p, etichettaCurr: c.eCurr, etichettaPrev: c.ePrev,
    voci: [...m.prodotti].sort((a, b) => b.curr.valore - a.curr.valore).filter((x) => x.curr.valore > 0).slice(0, 10).map((x) => ({ etichetta: x.formato ? `${x.nome} · ${x.formato}` : x.nome, valore: x.curr.valore, prev: x.prev.valore, destra: doc.euro(x.curr.valore) })),
  });
  if (p) {
    const d = (x: RigaCliente) => x.curr.valore - x.prev.valore;
    const su = m.clienti.filter((x) => d(x) > 0.005).sort((a, b) => d(b) - d(a)).slice(0, 8);
    const giu = m.clienti.filter((x) => d(x) < -0.005).sort((a, b) => d(a) - d(b)).slice(0, 8).reverse();
    const diffTot = m.totale.curr.valore - m.totale.prev.valore;
    contributi(doc, {
      titolo: "Contributi alla variazione (clienti)",
      nota: `Variazione totale ${doc.varEuro(variazione(m.totale.curr.valore, m.totale.prev.valore, true)).t}: i clienti che hanno spostato di più il risultato${Math.abs(diffTot) < 0.005 ? "" : ""}.`,
      voci: [...su, ...giu].map((x) => ({ etichetta: x.nome, diff: d(x), destra: doc.varEuro(variazione(x.curr.valore, x.prev.valore, true)).t })),
    });
  }
}

// ─── Classifica clienti ──────────────────────────────────────────────────────

export function classificaClienti(c: Contesto, opz: { limite?: number } = {}) {
  const { doc, m } = c;
  doc.nuovaPagina({ orientamento: "landscape", sezione: "Classifica clienti", azienda: aziendaTestata(c) });
  doc.segna("Classifica clienti");
  const tutti = [...m.clienti].sort((a, b) => b.curr.valore - a.curr.valore || b.prev.valore - a.prev.valore || a.nome.localeCompare(b.nome, "it"));
  doc.titoloSezione("Classifica clienti", opz.limite && tutti.length > opz.limite
    ? `Primi ${opz.limite} di ${tutti.length} clienti. La classifica completa è nel Report commerciale completo e nel Dettaglio clienti.`
    : `Tutti i ${tutti.length} clienti con ordini in almeno uno dei due periodi${tutti.some((x) => !vend(x.curr) && !vend(x.prev) && x.nonAttribuitoCurr + x.nonAttribuitoPrev === 0) ? ", più l'anagrafica completa" : ""}, compresi quelli senza ordini nel periodo corrente.`);
  const p = !!m.periodoPrev;
  tessere(doc, [
    { etichetta: "Clienti attivi", valore: doc.intero(m.conteggiClienti.attivi), nota: p ? `vs ${doc.intero(m.conteggiClienti.attiviPrev)} nel ${c.ePrev}` : undefined },
    { etichetta: "Quota primi 5 clienti", valore: doc.pct(m.quote.top5) },
    { etichetta: "Quota primi 10 clienti", valore: doc.pct(m.quote.top10) },
    { etichetta: "Clienti per l'80% del valore", valore: doc.intero(m.quote.clientiPer80) },
  ], 4);
  const tot = m.totale.curr.valore;
  const conNa = m.nonAttribuitoCurr > 0.005 || m.nonAttribuitoPrev > 0.005;
  const col: Colonna[] = [
    { titolo: "#", w: 7, align: "right" },
    { titolo: "Cliente", aCapo: true },
    { titolo: `Valore ${c.eCurr}`, w: 23, align: "right" },
    ...(p ? [{ titolo: `Valore ${c.ePrev}`, w: 23, align: "right" as const }, { titolo: "Differenza", w: 23, align: "right" as const }, { titolo: "Var. %", w: 15, align: "right" as const }] : []),
    { titolo: "Quota", w: 13, align: "right" },
    { titolo: "Quota cumul.", w: 15, align: "right" },
    { titolo: `Cartoni ${c.eCurr}`, w: 15, align: "right" },
    { titolo: "Ordini", w: 12, align: "right" },
    { titolo: "Refe- renze", w: 13, align: "right" },
    ...(conNa ? [{ titolo: "Ordini solo totale", w: 20, align: "right" as const }] : []),
    { titolo: "Ultimo ordine", w: 23, align: "right" },
    { titolo: "Stato", w: 25 },
  ];
  let cum = 0;
  const lista = opz.limite ? tutti.slice(0, opz.limite) : tutti;
  const righe: Riga[] = lista.map((x, i) => {
    cum += x.curr.valore;
    const ultima = [x.curr.ultimaData, x.prev.ultimaData].filter(Boolean).sort().pop();
    return {
      tipo: "dato",
      celle: [
        String(i + 1),
        { t: x.nome, sotto: x.citta ?? undefined },
        doc.euro(x.curr.valore),
        ...(p ? [doc.euro(x.prev.valore), cellaVar(c, x.curr.valore, x.prev.valore, "euro"), cellaVar(c, x.curr.valore, x.prev.valore, "pct")] : []),
        tot > 0 ? doc.pct((x.curr.valore / tot) * 100) : "–",
        tot > 0 ? doc.pct((cum / tot) * 100) : "–",
        doc.numero(x.curr.cartoni),
        doc.intero(x.curr.ordini),
        doc.intero(x.referenzeCurr),
        ...(conNa ? [x.nonAttribuitoCurr > 0.005 ? doc.euro(x.nonAttribuitoCurr) : "–"] : []),
        ultima ? dataItaliana(ultima) : "–",
        cellaStatoCliente(x.stato),
      ],
    };
  });
  if (!opz.limite || tutti.length <= opz.limite) {
    righe.push({
      tipo: "totale",
      celle: ["", `Totale (${plurale(tutti.length, "cliente", "clienti")})`, doc.euro(m.totale.curr.valore),
        ...(p ? [doc.euro(m.totale.prev.valore), cellaVar(c, m.totale.curr.valore, m.totale.prev.valore, "euro"), cellaVar(c, m.totale.curr.valore, m.totale.prev.valore, "pct")] : []),
        tot > 0 ? "100,0%" : "–", "", doc.numero(m.totale.curr.cartoni), doc.intero(m.totale.curr.ordini), "", ...(conNa ? [doc.euro(m.nonAttribuitoCurr)] : []), "", ""],
    });
  }
  tabella(doc, col, righe, { contestoBase: "Classifica clienti" });
}

// ─── Opportunità ─────────────────────────────────────────────────────────────

export function opportunita(c: Contesto, opz: { conSintesi?: boolean } = {}) {
  const { doc, m } = c;
  doc.nuovaPagina({ orientamento: "portrait", sezione: "Opportunità commerciali", azienda: aziendaTestata(c) });
  doc.segna("Opportunità commerciali");
  doc.titoloSezione("Opportunità commerciali", "Elenchi costruiti solo sui dati degli ordini: chi recuperare, cosa riproporre, dove allargare l'assortimento. Nessuna stima di potenziale.");
  if (opz.conSintesi) {
    doc.sottotitolo("Sintesi commerciale", undefined, 20);
    for (const f of frasiSintesi(m, c.ePrev)) doc.paragrafo(f, { puntato: true });
    avvisi(c);
  }
  if (!m.periodoPrev || !m.confronto) {
    doc.paragrafo("Senza un periodo di confronto con dati di dettaglio non è possibile individuare clienti e prodotti da recuperare. Sono riportati solo gli spazi di sviluppo.", { colore: C.secondario });
  } else {
    // Recupero: clienti che non hanno riordinato.
    const persi = m.clienti.filter((x) => x.stato === "perso").sort((a, b) => b.prev.valore - a.prev.valore);
    doc.sottotitolo("Clienti da recuperare", `${plurale(persi.length, "cliente", "clienti")} · ${doc.euro(persi.reduce((s, x) => s + x.prev.valore, 0))} nel ${c.ePrev}`, 20);
    const prodottiPrima = new Map<string, string>();
    for (const a of m.aziende) for (const cl of a.clienti) {
      const top = cl.prodotti.filter((r) => r.prev.valore > 0).sort((x, y) => y.prev.valore - x.prev.valore).slice(0, 3).map((r) => r.nome);
      if (top.length) prodottiPrima.set(cl.id, [prodottiPrima.get(cl.id), ...top].filter(Boolean).join(", "));
    }
    tabella(doc, [
      { titolo: "Cliente", aCapo: true, w: 52 }, { titolo: `Valore ${c.ePrev}`, w: 26, align: "right" }, { titolo: "Ultimo ordine", w: 22, align: "right" }, { titolo: `Prodotti acquistati nel ${c.ePrev}`, aCapo: true },
    ], persi.map((x) => ({ tipo: "dato", celle: [{ t: x.nome, sotto: x.citta ?? undefined }, doc.euro(x.prev.valore), x.prev.ultimaData ? dataItaliana(x.prev.ultimaData) : "–", prodottiPrima.get(x.id) ?? "–"] })),
    { vuoto: "Nessun cliente da recuperare: tutti i clienti del periodo di confronto hanno riordinato.", contestoBase: "Clienti da recuperare" });

    const calo = m.clienti.filter((x) => x.stato === "in calo").sort((a, b) => (a.curr.valore - a.prev.valore) - (b.curr.valore - b.prev.valore));
    doc.sottotitolo("Clienti in calo", `${plurale(calo.length, "cliente", "clienti")} · ${doc.euro(calo.reduce((s, x) => s + x.curr.valore - x.prev.valore, 0))}`, 20);
    tabella(doc, [
      { titolo: "Cliente", aCapo: true }, { titolo: `Valore ${c.eCurr}`, w: 26, align: "right" }, { titolo: `Valore ${c.ePrev}`, w: 26, align: "right" }, { titolo: "Differenza", w: 26, align: "right" }, { titolo: "Var. %", w: 17, align: "right" },
    ], calo.map((x) => ({ tipo: "dato", celle: [{ t: x.nome, sotto: x.citta ?? undefined }, doc.euro(x.curr.valore), doc.euro(x.prev.valore), cellaVar(c, x.curr.valore, x.prev.valore, "euro"), cellaVar(c, x.curr.valore, x.prev.valore, "pct")] })),
    { vuoto: "Nessun cliente in calo oltre il 5%.", contestoBase: "Clienti in calo" });

    // Prodotti non riordinati dai singoli clienti.
    const coppie: { cliente: string; prodotto: RigaClienteProdotto }[] = [];
    for (const a of m.aziende) for (const cl of a.clienti) for (const r of cl.prodotti) if (r.stato === "NON RIORDINATO") coppie.push({ cliente: cl.nome, prodotto: r });
    coppie.sort((a, b) => b.prodotto.prev.valore - a.prodotto.prev.valore);
    const MAX = 40;
    doc.sottotitolo("Prodotti non riordinati dai clienti", `${plurale(coppie.length, "combinazione", "combinazioni")} cliente-prodotto${coppie.length > MAX ? ` · prime ${MAX} per valore` : ""}`, 20);
    tabella(doc, [
      { titolo: "Cliente", aCapo: true, w: 58 }, { titolo: "Prodotto", aCapo: true }, { titolo: `Valore ${c.ePrev}`, w: 26, align: "right" }, { titolo: `Cartoni ${c.ePrev}`, w: 20, align: "right" }, { titolo: "Ultimo acquisto", w: 22, align: "right" },
    ], coppie.slice(0, MAX).map((x) => ({ tipo: "dato", celle: [x.cliente, { t: x.prodotto.nome, sotto: [x.prodotto.codice, x.prodotto.formato].filter(Boolean).join(" · ") || undefined }, doc.euro(x.prodotto.prev.valore), doc.numero(x.prodotto.prev.cartoni), x.prodotto.prev.ultimaData ? dataItaliana(x.prodotto.prev.ultimaData) : "–"] })),
    { vuoto: "Nessun prodotto smesso dai clienti.", contestoBase: "Prodotti non riordinati" });
    if (coppie.length > MAX) doc.paragrafo(`Le altre ${coppie.length - MAX} combinazioni sono segnate NON RIORDINATO nel dettaglio clienti di ogni azienda.`, { size: 8.5, colore: C.secondario });
  }

  // Sviluppo: prodotti più venduti non ancora presenti presso i clienti attivi dell'azienda.
  doc.sottotitolo("Spazi di sviluppo dell'assortimento", "prodotti più venduti × clienti attivi che non li acquistano", 24);
  const righe: Riga[] = [];
  for (const a of m.aziende) {
    const attivi = a.clienti.filter((x) => x.curr.ordini > 0);
    if (attivi.length < 2) continue;
    const top = a.prodotti.filter((x) => x.curr.valore > 0).slice().sort((x, y) => y.curr.valore - x.curr.valore).slice(0, 5);
    // Solo i prodotti che qualche cliente attivo non compra ancora: gli altri non sono uno spazio di sviluppo.
    const conSpazio = top
      .map((pr) => ({ pr, senza: attivi.filter((cl) => !cl.prodotti.some((r) => r.id === pr.id && vend(r.curr))) }))
      .filter((x) => x.senza.length > 0);
    if (!conSpazio.length) continue;
    righe.push({ tipo: "gruppo", celle: [], testo: `${a.nome} · ${plurale(attivi.length, "cliente attivo", "clienti attivi")}`, segue: { livello: 0, testo: a.nome } });
    for (const { pr, senza } of conSpazio) {
      righe.push({ tipo: "dato", celle: [
        { t: pr.nome, sotto: [pr.codice, pr.formato].filter(Boolean).join(" · ") || undefined },
        `${pr.clientiCurr} di ${attivi.length}`,
        `${senza.slice(0, 6).map((x) => x.nome).join(", ")}${senza.length > 6 ? ` e altri ${senza.length - 6}` : ""}`,
      ] });
    }
  }
  tabella(doc, [{ titolo: "Prodotto", aCapo: true, w: 66 }, { titolo: "Clienti che lo acquistano", w: 30, align: "right" }, { titolo: "Clienti attivi che non lo acquistano", aCapo: true }], righe,
    { vuoto: "Nessuno spazio: i prodotti più venduti sono già presso tutti i clienti attivi (servono almeno due clienti attivi per azienda).", contestoBase: "Spazi di sviluppo" });

  const nuovi = m.clienti.filter((x) => x.stato === "nuovo").sort((a, b) => b.curr.valore - a.curr.valore);
  if (nuovi.length) {
    doc.sottotitolo("Nuovi clienti del periodo", `${plurale(nuovi.length, "cliente", "clienti")} · ${doc.euro(nuovi.reduce((s, x) => s + x.curr.valore, 0))}`, 16);
    tabella(doc, [{ titolo: "Cliente", aCapo: true }, { titolo: `Valore ${c.eCurr}`, w: 28, align: "right" }, { titolo: "Ordini", w: 16, align: "right" }, { titolo: "Referenze", w: 18, align: "right" }, { titolo: "Ultimo ordine", w: 24, align: "right" }],
      nuovi.map((x) => ({ tipo: "dato", celle: [{ t: x.nome, sotto: x.citta ?? undefined }, doc.euro(x.curr.valore), doc.intero(x.curr.ordini), doc.intero(x.referenzeCurr), x.curr.ultimaData ? dataItaliana(x.curr.ultimaData) : "–"] })),
      { contestoBase: "Nuovi clienti" });
  }
}

// ─── Sezione azienda ─────────────────────────────────────────────────────────

const aziendaTestata = (c: Contesto) => (c.mandante ? { nome: c.mandante.nome, logo: c.loghi.aziende.get(c.mandante.id) ?? null } : null);
const testataDi = (c: Contesto, a: BloccoAzienda) => ({ nome: a.nome, logo: c.loghi.aziende.get(a.id) ?? null });

export function aperturaAzienda(c: Contesto, a: BloccoAzienda, indice: number) {
  const { doc, m } = c;
  doc.nuovaPagina({ orientamento: "portrait", sezione: "Azienda", azienda: testataDi(c, a) });
  doc.segna(a.nome, c.mandante ? 0 : 1);
  const logo = c.loghi.aziende.get(a.id) ?? null;
  doc.font("semi", 9, C.accento);
  doc.testo(c.mandante ? "AZIENDA" : `AZIENDA ${indice}`, doc.x0, doc.y + 4);
  if (logo) doc.immagine(logo, doc.x1 - 50, doc.y - 2, 50, 18, "right");
  doc.font("display", 20, C.navy);
  const r = doc.aCapo(a.nome, doc.larghezza - 56);
  doc.testo(r, doc.x0, doc.y + 12);
  doc.y += 12 + (r.length - 1) * 8 + 8;
  const p = !!m.periodoPrev;
  const refC = a.prodotti.filter((x) => vend(x.curr)).length;
  const refP = a.prodotti.filter((x) => vend(x.prev)).length;
  const attivi = a.clienti.filter((x) => x.curr.ordini > 0).length;
  const attiviP = a.clienti.filter((x) => x.prev.ordini > 0).length;
  const varP = (x: number, y: number) => (p ? doc.varPct(variazione(x, y, m.confronto)) : undefined);
  const quota = m.totale.curr.valore > 0 && !c.mandante ? `${doc.pct((a.curr.valore / m.totale.curr.valore) * 100)} del totale` : undefined;
  tessere(doc, [
    { etichetta: `Valore ordini ${c.eCurr}`, valore: doc.euro(a.curr.valore), variazione: varP(a.curr.valore, a.prev.valore), nota: p ? `vs ${doc.euro(a.prev.valore)}` : quota, protagonista: true },
    { etichetta: "Cartoni venduti", valore: doc.numero(a.curr.cartoni), variazione: varP(a.curr.cartoni, a.prev.cartoni), nota: p ? `vs ${doc.numero(a.prev.cartoni)}` : undefined },
    { etichetta: "Pezzi venduti", valore: doc.numero(a.curr.pezzi), variazione: varP(a.curr.pezzi, a.prev.pezzi) },
    { etichetta: "Ordini", valore: doc.intero(a.curr.ordini), variazione: varP(a.curr.ordini, a.prev.ordini) },
    { etichetta: "Clienti attivi", valore: doc.intero(attivi), variazione: varP(attivi, attiviP), nota: p ? `vs ${doc.intero(attiviP)}` : undefined },
    { etichetta: "Referenze vendute", valore: doc.intero(refC), variazione: varP(refC, refP), nota: `${a.prodotti.length + a.maiVenduti.length} in elenco` },
  ], 3);
  if (a.nonAttribuitoCurr > 0.005) doc.paragrafo(`Ordini registrati solo come totale (senza dettaglio prodotto): ${doc.euro(a.nonAttribuitoCurr)} nel periodo. Sono nei totali dei clienti come voce separata, non nei prodotti.`, { size: 8.5, colore: C.secondario });
  barreMensili(doc, { titolo: "Valore ordini per mese", mesi: a.mesi.map((x) => ({ etichetta: x.etichetta, curr: x.curr.valore, prev: x.prev.valore })), unita: "€", confronto: p && m.confronto, etichettaCurr: c.eCurr, etichettaPrev: c.ePrev, h: 54 });
  barreOrizzontali(doc, {
    titolo: "Primi 10 clienti dell'azienda", confronto: p && m.confronto, etichettaCurr: c.eCurr, etichettaPrev: c.ePrev,
    voci: [...a.clienti].sort((x, y) => y.curr.valore - x.curr.valore).filter((x) => x.curr.valore > 0).slice(0, 10).map((x) => ({ etichetta: x.nome, valore: x.curr.valore, prev: x.prev.valore, destra: doc.euro(x.curr.valore) })),
  });
}

/** Raggruppa per linea (brand) mantenendo l'ordine scelto dentro ogni linea. */
function perLinea<T extends { linea: string; curr: Misure }>(righe: T[]): [string, T[]][] {
  const g = new Map<string, T[]>();
  for (const r of righe) { const l = g.get(r.linea) ?? []; l.push(r); g.set(r.linea, l); }
  return [...g.entries()].sort((a, b) => (a[0] === "Senza linea" ? 1 : b[0] === "Senza linea" ? -1 : 0) || b[1].reduce((s, r) => s + r.curr.valore, 0) - a[1].reduce((s, r) => s + r.curr.valore, 0) || a[0].localeCompare(b[0], "it"));
}

function somma(righe: { curr: Misure; prev: Misure }[]) {
  const z = (): Misure => ({ valore: 0, cartoni: 0, sfusi: 0, pezzi: 0, omaggioCartoni: 0, omaggioPezzi: 0, righe: 0, righeSenzaConfezione: 0, ordini: 0, ultimaData: null });
  const s = { curr: z(), prev: z() };
  for (const r of righe) for (const p of ["curr", "prev"] as const) {
    const a = s[p], b = r[p];
    a.valore += b.valore; a.cartoni += b.cartoni; a.sfusi += b.sfusi; a.pezzi += b.pezzi; a.omaggioPezzi += b.omaggioPezzi; a.omaggioCartoni += b.omaggioCartoni;
    a.righe += b.righe; a.righeSenzaConfezione += b.righeSenzaConfezione;
    if (b.ultimaData && (!a.ultimaData || b.ultimaData > a.ultimaData)) a.ultimaData = b.ultimaData;
  }
  return s;
}

const nomeProdotto = (x: { nome: string; codice: string | null; formato: string | null; attivo: boolean; curr?: Misure }): Cella => ({
  t: x.nome,
  sotto: [x.codice, x.formato, x.attivo ? null : "non più a catalogo", x.curr && x.curr.omaggioPezzi > 0 ? `omaggio ${formatNumber(x.curr.omaggioPezzi)} pz` : null].filter(Boolean).join(" · ") || undefined,
});

/** Tabella A — economica: tutti i prodotti dell'azienda, per linea. */
export function tabellaEconomica(c: Contesto, a: BloccoAzienda) {
  const { doc, m } = c;
  doc.nuovaPagina({ orientamento: "landscape", sezione: "Prodotti · valori economici", azienda: testataDi(c, a) });
  doc.segna("Prodotti · valori economici", c.mandante ? 1 : 2, !!c.mandante);
  doc.titoloSezione(`Prodotti · valori economici`, `${a.nome} · ${plurale(a.prodotti.length, "prodotto venduto", "prodotti venduti")} in almeno uno dei due periodi${a.maiVenduti.length ? ` · ${plurale(a.maiVenduti.length, "mai venduto", "mai venduti")} in fondo alla sezione` : ""}. Valori da ordini, netti, al prezzo storico di ogni riga.`);
  const p = !!m.periodoPrev;
  const tot = a.curr.valore;
  const col: Colonna[] = [
    { titolo: "Prodotto", aCapo: true },
    { titolo: `Valore ${c.eCurr}`, w: 25, align: "right" },
    ...(p ? [{ titolo: `Valore ${c.ePrev}`, w: 25, align: "right" as const }, { titolo: "Differenza", w: 25, align: "right" as const }, { titolo: "Var. %", w: 16, align: "right" as const }] : []),
    { titolo: "Quota", w: 14, align: "right" },
    { titolo: `Prezzo medio €/ct ${c.eCurr}`, w: 21, align: "right" },
    ...(p ? [{ titolo: `Prezzo medio €/ct ${c.ePrev}`, w: 21, align: "right" as const }] : []),
    { titolo: `Clienti ${c.eCurr}`, w: 15, align: "right" },
    ...(p ? [{ titolo: `Clienti ${c.ePrev}`, w: 15, align: "right" as const }] : []),
    { titolo: "Stato", w: 27 },
  ];
  const riga = (x: RigaProdotto): Riga => ({
    tipo: "dato",
    celle: [nomeProdotto(x), doc.euro(x.curr.valore),
      ...(p ? [doc.euro(x.prev.valore), cellaVar(c, x.curr.valore, x.prev.valore, "euro"), cellaVar(c, x.curr.valore, x.prev.valore, "pct")] : []),
      tot > 0 ? doc.pct((x.curr.valore / tot) * 100) : "–",
      prezzoCartone(c, x.curr), ...(p ? [prezzoCartone(c, x.prev)] : []),
      doc.intero(x.clientiCurr), ...(p ? [doc.intero(x.clientiPrev)] : []),
      cellaStato(x.stato)],
    disegnata: () => c.esportati.add(x.id),
  });
  const tot2 = (et: string, s: { curr: Misure; prev: Misure }, tipo: "subtotale" | "totale"): Riga => ({
    tipo, celle: [et, doc.euro(s.curr.valore), ...(p ? [doc.euro(s.prev.valore), cellaVar(c, s.curr.valore, s.prev.valore, "euro"), cellaVar(c, s.curr.valore, s.prev.valore, "pct")] : []),
      tot > 0 ? doc.pct((s.curr.valore / tot) * 100) : "–", "", ...(p ? [""] : []), "", ...(p ? [""] : []), ""],
  });
  tabella(doc, col, righeConLinee(a.prodotti, riga, (l, s) => tot2(`Totale ${l}`, s, "subtotale"), tot2(`Totale ${a.nome}`, { curr: a.curr, prev: a.prev }, "totale")), { contestoBase: `${a.nome} · Prodotti economico`, vuoto: "Nessun prodotto venduto nei due periodi." });
}

function righeConLinee<T extends { linea: string; curr: Misure; prev: Misure }>(lista: T[], riga: (x: T) => Riga, sub: (linea: string, s: { curr: Misure; prev: Misure }) => Riga, totale: Riga): Riga[] {
  const gruppi = perLinea(lista);
  const conLinee = gruppi.length > 1 || (gruppi.length === 1 && gruppi[0][0] !== "Senza linea");
  const out: Riga[] = [];
  for (const [l, righe] of gruppi) {
    if (conLinee) out.push({ tipo: "gruppo", celle: [], testo: l, segue: { livello: 0, testo: l } });
    out.push(...righe.map(riga));
    if (conLinee) out.push(sub(l, somma(righe)));
  }
  if (lista.length) out.push(totale);
  return out;
}

/** Tabella B — volumi. */
export function tabellaVolumi(c: Contesto, a: BloccoAzienda) {
  const { doc, m } = c;
  doc.nuovaPagina({ orientamento: "landscape", sezione: "Prodotti · volumi", azienda: testataDi(c, a) });
  doc.segna("Prodotti · volumi", c.mandante ? 1 : 2, !!c.mandante);
  doc.titoloSezione("Prodotti · volumi", `${a.nome} · cartoni e pezzi venduti (omaggi esclusi e indicati a parte). Pezzi = cartoni × pezzi per cartone salvati nella riga + pezzi sfusi.`);
  const p = !!m.periodoPrev;
  const col: Colonna[] = [
    { titolo: "Prodotto", aCapo: true },
    { titolo: `Cartoni ${c.eCurr}`, w: 19, align: "right" },
    ...(p ? [{ titolo: `Cartoni ${c.ePrev}`, w: 19, align: "right" as const }, { titolo: "Diff. cartoni", w: 17, align: "right" as const }, { titolo: "Var. %", w: 16, align: "right" as const }] : []),
    { titolo: `Pezzi ${c.eCurr}`, w: 19, align: "right" },
    ...(p ? [{ titolo: `Pezzi ${c.ePrev}`, w: 19, align: "right" as const }, { titolo: "Var. %", w: 16, align: "right" as const }] : []),
    { titolo: "di cui sfusi", w: 15, align: "right" },
    { titolo: "Omaggi pz", w: 15, align: "right" },
    { titolo: "Ordini", w: 13, align: "right" },
    { titolo: "Prezzo medio €/pz", w: 21, align: "right" },
  ];
  const riga = (x: RigaProdotto): Riga => ({
    tipo: "dato",
    celle: [nomeProdotto(x), doc.numero(x.curr.cartoni),
      ...(p ? [doc.numero(x.prev.cartoni), cellaVar(c, x.curr.cartoni, x.prev.cartoni, "num"), cellaVar(c, x.curr.cartoni, x.prev.cartoni, "pct")] : []),
      x.curr.righeSenzaConfezione > 0 ? { t: `${doc.numero(x.curr.pezzi)}*`, colore: C.ambra } : doc.numero(x.curr.pezzi),
      ...(p ? [x.prev.righeSenzaConfezione > 0 ? { t: `${doc.numero(x.prev.pezzi)}*`, colore: C.ambra } : doc.numero(x.prev.pezzi), cellaVar(c, x.curr.pezzi, x.prev.pezzi, "pct")] : []),
      x.curr.sfusi > 0 ? doc.numero(x.curr.sfusi) : "–", x.curr.omaggioPezzi > 0 ? doc.numero(x.curr.omaggioPezzi) : "–", doc.intero(x.curr.ordini), prezzoPezzo(c, x.curr)],
  });
  const tot = (et: string, s: { curr: Misure; prev: Misure }, tipo: "subtotale" | "totale"): Riga => ({
    tipo, celle: [et, doc.numero(s.curr.cartoni), ...(p ? [doc.numero(s.prev.cartoni), cellaVar(c, s.curr.cartoni, s.prev.cartoni, "num"), cellaVar(c, s.curr.cartoni, s.prev.cartoni, "pct")] : []),
      doc.numero(s.curr.pezzi), ...(p ? [doc.numero(s.prev.pezzi), cellaVar(c, s.curr.pezzi, s.prev.pezzi, "pct")] : []),
      s.curr.sfusi > 0 ? doc.numero(s.curr.sfusi) : "–", s.curr.omaggioPezzi > 0 ? doc.numero(s.curr.omaggioPezzi) : "–", tipo === "totale" ? doc.intero(s.curr.ordini) : "", ""],
  });
  tabella(doc, col, righeConLinee(a.prodotti, riga, (l, s) => tot(`Totale ${l}`, s, "subtotale"), tot(`Totale ${a.nome}`, { curr: a.curr, prev: a.prev }, "totale")), { contestoBase: `${a.nome} · Prodotti volumi`, vuoto: "Nessun prodotto venduto nei due periodi." });
  if (a.prodotti.some((x) => x.curr.righeSenzaConfezione + x.prev.righeSenzaConfezione > 0)) doc.paragrafo("* Pezzi incompleti: alcune righe hanno cartoni senza pezzi per cartone registrati.", { size: 8, colore: C.ambra });
}

/** Prodotti del catalogo senza vendite in nessuno dei due periodi. */
export function maiVenduti(c: Contesto, a: BloccoAzienda) {
  const { doc } = c;
  if (!a.maiVenduti.length) return;
  doc.sottotitolo(`Prodotti a catalogo mai venduti nei due periodi · ${a.maiVenduti.length}`, undefined, 16);
  const righe: Riga[] = [];
  for (const [l, lista] of perLinea(a.maiVenduti)) {
    if (perLinea(a.maiVenduti).length > 1 || l !== "Senza linea") righe.push({ tipo: "gruppo", celle: [], testo: l, segue: { livello: 0, testo: l } });
    for (const x of lista) righe.push({ tipo: "dato", celle: [x.nome, x.codice ?? "–", x.formato ?? "–", "Nessuna vendita"], disegnata: () => c.esportati.add(x.id) });
  }
  tabella(doc, [{ titolo: "Prodotto", aCapo: true }, { titolo: "Codice", w: 34 }, { titolo: "Formato", w: 40, aCapo: true }, { titolo: "Stato", w: 32 }], righe, { contestoBase: `${a.nome} · Mai venduti` });
}

/** Gerarchia: cliente → linea → prodotto con subtotali, totale cliente e totale azienda. */
export function gerarchiaClienti(c: Contesto, a: BloccoAzienda) {
  const { doc, m } = c;
  doc.nuovaPagina({ orientamento: "landscape", sezione: "Dettaglio clienti", azienda: testataDi(c, a) });
  doc.segna("Dettaglio clienti", c.mandante ? 1 : 2, !!c.mandante);
  doc.titoloSezione("Dettaglio clienti", `${a.nome} · ${plurale(a.clienti.length, "cliente", "clienti")}. Per ogni cliente tutti i prodotti acquistati in almeno uno dei due periodi, anche quelli non riordinati${a.clienti.some((x) => x.prodotti.some((r) => r.daCatalogo)) ? ", più il resto del catalogo" : ""}.`);
  const p = !!m.periodoPrev;
  const col: Colonna[] = [
    { titolo: "Prodotto", aCapo: true },
    { titolo: `Valore ${c.eCurr}`, w: 24, align: "right" },
    ...(p ? [{ titolo: `Valore ${c.ePrev}`, w: 24, align: "right" as const }, { titolo: "Differenza", w: 24, align: "right" as const }, { titolo: "Var. %", w: 16, align: "right" as const }] : []),
    { titolo: `Cartoni ${c.eCurr}`, w: 17, align: "right" },
    ...(p ? [{ titolo: `Cartoni ${c.ePrev}`, w: 17, align: "right" as const }] : []),
    { titolo: `Pezzi ${c.eCurr}`, w: 17, align: "right" },
    { titolo: "Prezzo medio €/pz", w: 21, align: "right" },
    { titolo: "Ultimo acquisto", w: 22, align: "right" },
    { titolo: "Stato", w: 27 },
  ];
  const valori = (s: { curr: Misure; prev: Misure }): (Cella | string)[] => [
    doc.euro(s.curr.valore), ...(p ? [doc.euro(s.prev.valore), cellaVar(c, s.curr.valore, s.prev.valore, "euro"), cellaVar(c, s.curr.valore, s.prev.valore, "pct")] : []),
    doc.numero(s.curr.cartoni), ...(p ? [doc.numero(s.prev.cartoni)] : []), doc.numero(s.curr.pezzi),
  ];
  const righe: Riga[] = [];
  a.clienti.forEach((cl: BloccoCliente, i) => {
    const v = variazione(cl.curr.valore, cl.prev.valore, m.confronto);
    righe.push({
      tipo: "banda", celle: [], testo: `${i + 1}. ${cl.nome}${cl.citta ? ` — ${cl.citta}` : ""}`,
      destra: `${doc.euro(cl.curr.valore)}${p ? ` · ${doc.varPct(v).t}` : ""}${cl.nonAttribuitoCurr > 0.005 ? ` · + ${doc.euro(cl.nonAttribuitoCurr)} senza dettaglio` : ""}`,
      segue: { livello: 0, testo: cl.nome },
      disegnata: (pag) => {
        c.clientiEsportati.add(`${a.id}|${cl.id}`);
        doc.indice.push({ titolo: cl.nome, livello: (c.mandante ? 2 : 3) + 10, pagina: pag, segnalibro: true });
      },
    });
    const ultima = [cl.curr.ultimaData, cl.prev.ultimaData].filter(Boolean).sort().pop();
    const conSoloTotale = cl.nonAttribuitoCurr > 0.005 || cl.nonAttribuitoPrev > 0.005;
    const soloTotale = conSoloTotale && cl.curr.righe + cl.prev.righe === 0;
    const etichettaSintesi = soloTotale
      ? "Solo ordini senza dettaglio prodotto"
      : `${plurale(cl.referenzeCurr, "referenza", "referenze")} · ${plurale(cl.curr.ordini, "ordine", "ordini")}${conSoloTotale ? " con prodotti" : ""}${p ? ` (${cl.prev.ordini} nel ${c.ePrev})` : ""}`;
    righe.push({ tipo: "sintesi", celle: [etichettaSintesi, ...valori(cl), "", ultima ? dataItaliana(ultima) : "–", cellaStatoCliente(cl.stato)] });
    const gruppi = perLinea(cl.prodotti);
    const conLinee = gruppi.length > 1 || (gruppi.length === 1 && gruppi[0][0] !== "Senza linea");
    for (const [l, lista] of gruppi) {
      if (conLinee) righe.push({ tipo: "gruppo", celle: [], testo: l, segue: { livello: 1, testo: l } });
      for (const r of lista) {
        righe.push({
          tipo: "dato",
          celle: r.daCatalogo
            ? [nomeProdotto(r), ...valori(r).map(() => ({ t: "–", colore: C.secondario })), "–", "–", { t: "MAI ACQUISTATO", badge: C.secondario }]
            : [nomeProdotto(r), ...valori(r), prezzoPezzo(c, r.curr), (r.curr.ultimaData ?? r.prev.ultimaData) ? dataItaliana((r.curr.ultimaData ?? r.prev.ultimaData)!) : "–", cellaStato(r.stato)],
        });
      }
      if (conLinee) righe.push({ tipo: "subtotale", celle: [`Totale ${l}`, ...valori(somma(lista)), "", "", ""] });
    }
    if (cl.nonAttribuitoCurr > 0.005 || cl.nonAttribuitoPrev > 0.005) {
      righe.push({ tipo: "nota", celle: [], testo: `Ordini registrati solo come totale, senza dettaglio prodotto: ${doc.euro(cl.nonAttribuitoCurr)}${p ? ` (${doc.euro(cl.nonAttribuitoPrev)} nel ${c.ePrev})` : ""}. Non sono ripartibili sui prodotti e restano fuori dai totali qui sotto.` });
    }
    righe.push({ tipo: "totale", celle: [`Totale ${cl.nome}`, ...valori(cl), "", "", ""] });
  });
  righe.push({ tipo: "totale", celle: [`TOTALE ${a.nome.toUpperCase()} (${plurale(a.clienti.length, "cliente", "clienti")})`, ...valori(a), "", "", ""] });
  tabella(doc, col, righe, { contestoBase: a.nome, vuoto: "Nessun cliente con ordini nei due periodi." });
}

// ─── Controlli e metodologia ─────────────────────────────────────────────────

export interface Riepilogo { controlli: { nome: string; atteso: string; ottenuto: string; ok: boolean }[]; conteggi: [string, string, string][] }

export function controlliEMetodo(c: Contesto, r: Riepilogo) {
  const { doc } = c;
  doc.nuovaPagina({ orientamento: "portrait", sezione: "Controlli e metodologia", azienda: aziendaTestata(c) });
  doc.segna("Controlli e metodologia");
  doc.titoloSezione("Controlli e metodologia", "Ogni PDF ricontrolla i propri numeri prima di essere consegnato. Un controllo non superato è indicato in rosso e il PDF non è dichiarato completo.");
  doc.sottotitolo("Conteggi attesi ed esportati", undefined, 20);
  tabella(doc, [{ titolo: "Voce", aCapo: true }, { titolo: "Attesi", w: 40, align: "right" }, { titolo: "Nel PDF", w: 40, align: "right" }], r.conteggi.map(([a, b, x]) => ({ tipo: "dato", celle: [a, b, { t: x, colore: b === x ? C.testo : C.rosso }] })));
  doc.sottotitolo("Controlli di quadratura", undefined, 20);
  tabella(doc, [{ titolo: "Controllo", aCapo: true }, { titolo: "Atteso", w: 36, align: "right" }, { titolo: "Ottenuto", w: 36, align: "right" }, { titolo: "Esito", w: 20 }],
    r.controlli.map((k) => ({ tipo: "dato", celle: [k.nome, k.atteso, k.ottenuto, { t: k.ok ? "OK" : "ERRORE", badge: k.ok ? C.verde : C.rosso }] })), { contestoBase: "Controlli" });
  doc.sottotitolo("Come sono calcolati i numeri", undefined, 30);
  for (const t of [
    "Fonte: ordini registrati nel CRM (non fatture), al netto dell'IVA. Sono esclusi gli ordini nel cestino, annullati e in stand-by; un ordine in stand-by entra quando torna disponibile. La data usata è la data dell'ordine (in mancanza, la data di conferma o di inserimento).",
    "Valore per prodotto: il totale di ogni ordine è ripartito sulle sue righe in proporzione al valore netto della riga (prezzo storico della riga × quantità × sconti a cascata). Così la somma dei prodotti coincide con il totale degli ordini con dettaglio e con la pagina Statistiche. Gli omaggi valgono zero e sono indicati a parte.",
    "Prezzi medi: ponderati sulle quantità (valore ÷ pezzi, valore ÷ cartoni); il €/ct è indicato solo quando non ci sono pezzi sfusi, il €/pz solo quando tutti i cartoni hanno i pezzi per cartone registrati.",
    "Confronto: stesso intervallo di giorni dell'anno di confronto (il 29 febbraio diventa 28 negli anni non bisestili), mai un periodo parziale contro un anno intero. NUOVO = nessuna vendita nel periodo di confronto; -100% = nessuna vendita nel periodo; – = nessuna vendita in entrambi.",
    `Stati: IN CRESCITA / IN CALO oltre ±5% di valore, STABILE entro ±5%, NON RIORDINATO = acquistato nel periodo di confronto ma non nel periodo. Clienti: nuovo = primo ordine nel periodo; riattivato = assente nel periodo di confronto ma con ordini precedenti.`,
    "Limiti: resi e note di credito non sono registrati negli ordini e non sono sottratti. Gli ordini registrati solo come totale restano al cliente ma non sono attribuibili ai prodotti. I fatturati comunicati dalle aziende (Statistiche esterne) non hanno dettaglio prodotto e non sono inclusi in questo report.",
  ]) doc.paragrafo(t, { puntato: true, size: 8.5 });
}
