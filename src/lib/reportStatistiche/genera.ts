/**
 * Report Statistiche — composizione del PDF per tipo di report e controlli
 * finali. Funziona sia nel browser sia nei test (font e loghi sono passati
 * dall'esterno).
 */

import { formatNumber } from "@/lib/format";
import {
  plurale, controlliQuadratura, controlloCompletezza, controlloPagina, type Controllo, type Modello, type RigaPagina,
} from "./calcolo";
import { TIPI_REPORT, dataItaliana, nomeFileReport, periodoItaliano, type TipoReport } from "./nomi";
import { Documento, type FontReport, type Immagine } from "./pdf/motore";
import {
  aperturaAzienda, andamento, classifiche, classificaClienti, controlliEMetodo, copertina, esitoInCopertina, etichettePeriodi,
  gerarchiaClienti, maiVenduti, opportunita, sintesi, tabellaEconomica, tabellaVolumi, type Contesto,
} from "./pdf/sezioni";

export interface RichiestaPdf {
  tipo: TipoReport;
  modello: Modello;
  /** Numeri della pagina Statistiche (stessa funzione SQL) per il controllo incrociato. */
  pagina: { curr: RigaPagina[]; prev: RigaPagina[] | null };
  /** Prodotti venduti secondo la pagina. */
  idsPagina: Set<string>;
  /** Il catalogo mai venduto è stato incluso (entra nei prodotti attesi). */
  includiMaiVenduti: boolean;
  font: FontReport | null;
  loghi: { amg: Immagine | null; aziende: Map<string, Immagine | null> };
  /** Report di una sola azienda (pacchetto mandanti o filtro azienda). */
  aziendaSingola: boolean;
  filtriTesto: string[];
  adesso?: Date;
  avanzamento?: (fase: string, percentuale: number) => void;
}

export interface EsitoPdf {
  bytes: Uint8Array;
  nomeFile: string;
  pagine: number;
  controlli: Controllo[];
  /** Tutti i controlli superati: solo allora il PDF è dichiarato completo. */
  completo: boolean;
  mancanti: string[];
  conteggi: [string, string, string][];
}

const pausa = () => new Promise<void>((r) => setTimeout(r, 0));
const pad = (n: number) => String(n).padStart(2, "0");
const dataOra = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} alle ${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Sezioni incluse in ciascun tipo di report. */
export const PIANO: Record<TipoReport, { sintesi: boolean; andamento: boolean; classifiche: boolean; classifica: boolean | number; opportunita: boolean; apertura: boolean; prodotti: boolean; clienti: boolean }> = {
  completo: { sintesi: true, andamento: true, classifiche: true, classifica: true, opportunita: true, apertura: true, prodotti: true, clienti: true },
  mandanti: { sintesi: true, andamento: true, classifiche: true, classifica: true, opportunita: true, apertura: true, prodotti: true, clienti: true },
  sintesi: { sintesi: true, andamento: true, classifiche: true, classifica: 20, opportunita: false, apertura: false, prodotti: false, clienti: false },
  azienda: { sintesi: false, andamento: false, classifiche: false, classifica: false, opportunita: false, apertura: true, prodotti: true, clienti: true },
  clienti: { sintesi: false, andamento: false, classifiche: false, classifica: true, opportunita: false, apertura: false, prodotti: false, clienti: true },
  prodotti: { sintesi: false, andamento: false, classifiche: false, classifica: false, opportunita: false, apertura: false, prodotti: true, clienti: false },
  opportunita: { sintesi: false, andamento: false, classifiche: false, classifica: false, opportunita: true, apertura: false, prodotti: false, clienti: false },
};

export async function generaPdf(r: RichiestaPdf): Promise<EsitoPdf> {
  const m = r.modello;
  const adesso = r.adesso ?? new Date();
  const info = TIPI_REPORT.find((t) => t.id === r.tipo)!;
  const singola = r.aziendaSingola && m.aziende.length === 1 ? m.aziende[0] : null;
  const chi = singola?.nome ?? "Tutte le aziende";
  const titolo = r.tipo === "mandanti" ? "Report commerciale" : info.titolo;
  const doc = new Documento({ titolo, sottotitolo: `${chi} · ${periodoItaliano(m.filtri.periodo)}`, loghi: { amg: r.loghi.amg }, font: r.font });
  const { eCurr, ePrev } = etichettePeriodi(m);
  const c: Contesto = {
    doc, m, tipo: r.tipo, titolo, eCurr, ePrev, loghi: r.loghi, mandante: singola, esportati: new Set(), clientiEsportati: new Set(),
    filtriTesto: r.filtriTesto, generatoIl: dataOra(adesso),
  };
  const piano = PIANO[r.tipo];
  const avanza = r.avanzamento ?? (() => {});

  copertina(c);
  // Pagine riservate all'indice (scritto alla fine, quando i numeri di pagina sono noti).
  const vociIndice = 8 + (singola ? 4 : m.aziende.length);
  const pagineIndice = Math.max(1, Math.ceil(vociIndice / 34));
  const primaIndice = doc.pagina + 1;
  for (let i = 0; i < pagineIndice; i++) doc.nuovaPagina({ orientamento: "portrait", sezione: "Indice", azienda: singola ? { nome: singola.nome, logo: r.loghi.aziende.get(singola.id) ?? null } : null });

  avanza("Impaginazione sintesi", 60);
  if (piano.sintesi) sintesi(c);
  if (piano.andamento) andamento(c);
  if (piano.classifiche) classifiche(c);
  if (piano.classifica) classificaClienti(c, { limite: typeof piano.classifica === "number" ? piano.classifica : undefined });
  if (piano.opportunita) opportunita(c, { conSintesi: !piano.sintesi });
  await pausa();

  if (piano.apertura || piano.prodotti || piano.clienti) {
    const aziende = m.aziende;
    for (let i = 0; i < aziende.length; i++) {
      const a = aziende[i];
      avanza(`Impaginazione ${a.nome}`, 62 + Math.round((i / Math.max(1, aziende.length)) * 30));
      if (i === 0 && !singola) {
        // Voce di primo livello che raccoglie le aziende nell'indice.
        doc.nuovaPagina({ orientamento: "portrait", sezione: "Dettaglio per azienda" });
        doc.segna("Dettaglio per azienda");
        doc.titoloSezione("Dettaglio per azienda", `${plurale(aziende.length, "azienda", "aziende")}, ognuna su pagine proprie.`);
        for (const [k, az] of aziende.entries()) doc.paragrafo(`${k + 1}. ${az.nome} — ${doc.euro(az.curr.valore)}${m.periodoPrev ? ` (${doc.euro(az.prev.valore)} nel ${ePrev})` : ""}`, { size: 9.5 });
      }
      const posIndice = doc.indice.length;
      const primaPagina = doc.pagina + 1;
      if (piano.apertura) aperturaAzienda(c, a, i + 1);
      if (piano.prodotti) {
        tabellaEconomica(c, a);
        maiVenduti(c, a);
        tabellaVolumi(c, a);
      }
      if (piano.clienti) gerarchiaClienti(c, a);
      // Senza pagina di apertura, l'azienda entra comunque nell'indice alla sua prima pagina.
      if (!piano.apertura && !singola) doc.indice.splice(posIndice, 0, { titolo: a.nome, livello: 1, pagina: primaPagina, segnalibro: true });
      await pausa();
    }
  }

  // ─── Controlli ─────────────────────────────────────────────────────────────
  avanza("Controlli di quadratura", 94);
  const controlli: Controllo[] = [...controlliQuadratura(m), ...controlloPagina(m, r.pagina)];
  let mancanti: string[] = [];
  const conteggi: [string, string, string][] = [];
  if (piano.prodotti) {
    const attesi = new Set<string>(r.idsPagina);
    if (r.includiMaiVenduti) for (const a of m.aziende) for (const p of a.maiVenduti) attesi.add(p.id);
    const k = controlloCompletezza(attesi, c.esportati);
    controlli.push(k);
    mancanti = k.mancanti;
    conteggi.push(["Prodotti nelle tabelle (venduti + mai venduti)", String(attesi.size), String(c.esportati.size)]);
    conteggi.push(["di cui venduti in almeno un periodo (pagina Statistiche)", String(r.idsPagina.size), String([...r.idsPagina].filter((id) => c.esportati.has(id)).length)]);
  }
  if (piano.clienti) {
    const attesi = m.aziende.reduce((s, a) => s + a.clienti.length, 0);
    const ok = attesi === c.clientiEsportati.size;
    controlli.push({ nome: "Completezza clienti nel dettaglio (per id)", atteso: plurale(attesi, "cliente", "clienti"), ottenuto: `${formatNumber(c.clientiEsportati.size)} esportati`, ok });
    conteggi.push(["Clienti nel dettaglio (per azienda)", String(attesi), String(c.clientiEsportati.size)]);
  }
  conteggi.push(["Aziende", String(m.aziende.length), String(m.aziende.length)]);
  // Tutti gli ordini inclusi, anche quelli registrati solo come totale (le tessere KPI contano solo quelli con prodotti).
  const ordiniTesto = (o: { ordini: number; ordiniSenzaRighe: number }, quando: string) =>
    `Ordini ${quando}${o.ordiniSenzaRighe > 0 ? `, di cui ${o.ordiniSenzaRighe} senza dettaglio prodotto` : ""}`;
  conteggi.push([ordiniTesto(m.copertura.curr, `del periodo (${eCurr})`), String(m.copertura.curr.ordini), String(m.copertura.curr.ordini)]);
  if (m.periodoPrev) conteggi.push([ordiniTesto(m.copertura.prev, `del periodo di confronto (${ePrev})`), String(m.copertura.prev.ordini), String(m.copertura.prev.ordini)]);
  controlli.push({ nome: "Nessun valore non numerico nel PDF", atteso: "0", ottenuto: String(doc.anomalie.length), ok: doc.anomalie.length === 0 });
  controlli.push({ nome: "Font professionale incorporato", atteso: "sì", ottenuto: doc.fontIncorporato ? "sì" : "no (font di sistema)", ok: doc.fontIncorporato });

  controlliEMetodo(c, { controlli, conteggi });
  const completo = controlli.every((k) => k.ok) && doc.anomalie.length === 0;
  const nonOk = controlli.filter((k) => !k.ok).length;
  esitoInCopertina(c, completo, completo
    ? `Controlli superati: ${controlli.length} su ${controlli.length} · documento completo`
    : `Attenzione: ${nonOk} controlli non superati su ${controlli.length} (dettaglio nella sezione Controlli) · documento NON dichiarato completo`);

  doc.scriviIndice(primaIndice, pagineIndice);
  doc.finalizza();
  avanza("Salvataggio", 99);
  const bytes = new Uint8Array(doc.pdf.output("arraybuffer"));
  return {
    bytes,
    nomeFile: nomeFileReport({ tipo: r.tipo, azienda: singola?.nome ?? null, periodo: m.filtri.periodo, confronto: m.periodoPrev }),
    pagine: doc.pagina,
    controlli,
    completo,
    mancanti,
    conteggi,
  };
}

/** Testo dei filtri attivi per la copertina. */
export function descriviFiltri(o: { cliente?: string | null; prodotto?: string | null; ricerca?: string; ordinaProdotti: string; ordinaClienti: string }): string[] {
  const out: string[] = [];
  if (o.cliente) out.push(`Cliente: ${o.cliente}`);
  if (o.prodotto) out.push(`Prodotto: ${o.prodotto}`);
  if (o.ricerca?.trim()) out.push(`Ricerca prodotti: "${o.ricerca.trim()}"`);
  return out;
}

export { dataItaliana };
