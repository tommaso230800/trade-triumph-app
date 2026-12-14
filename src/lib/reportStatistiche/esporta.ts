/**
 * Report Statistiche — esportazione dal browser: legge i dati, costruisce il
 * modello, genera il PDF (o un PDF per azienda in uno ZIP) e restituisce il
 * file con l'esito dei controlli. Solo lettura sul database.
 */

import { costruisciModello, SENZA_AZIENDA, type FiltriReport, type OpzioniModello } from "./calcolo";
import { caricaGrezzi, datiPerimetro, type Avanzamento } from "./dati";
import { generaPdf, type EsitoPdf } from "./genera";
import { etichettaPeriodoFile, type TipoReport } from "./nomi";
import type { Immagine } from "./pdf/motore";
import { caricaFont, logoAmg, logoAzienda, type EsitoLogo } from "./risorse";
import { scaricaFile } from "./consegna";
import { creaZip } from "./zip";

export interface RichiestaEsportazione {
  tipo: TipoReport;
  filtri: FiltriReport;
  opzioni: OpzioniModello;
  filtriTesto: string[];
}

export interface RisultatoEsportazione {
  file: Blob;
  nome: string;
  esiti: EsitoPdf[];
  /** Tutti i PDF hanno superato tutti i controlli. */
  completo: boolean;
}

const cacheLoghi = new Map<string, Promise<EsitoLogo>>();

/** Legge (una sola volta per sessione) il logo di ogni azienda. */
export function verificaLogo(id: string, url: string | null): Promise<EsitoLogo> {
  const k = `${id}|${url ?? ""}`;
  if (!cacheLoghi.has(k)) cacheLoghi.set(k, logoAzienda(url));
  return cacheLoghi.get(k)!;
}

export async function esportaReport(r: RichiestaEsportazione, avanzamento: Avanzamento = () => {}): Promise<RisultatoEsportazione> {
  const grezzi = await caricaGrezzi(r.filtri, avanzamento);
  avanzamento("Font e loghi", 52);
  const [font, amg] = await Promise.all([caricaFont(), logoAmg()]);
  const loghiPer = async (ids: string[]) => {
    const out = new Map<string, Immagine | null>();
    await Promise.all(ids.map(async (id) => out.set(id, (await verificaLogo(id, grezzi.aziende.get(id)?.logo_url ?? null)).immagine)));
    return out;
  };

  if (r.tipo !== "mandanti") {
    avanzamento("Numeri della pagina Statistiche", 55);
    const dati = await datiPerimetro(grezzi, r.filtri);
    const m = costruisciModello(dati.fatti, r.filtri, dati.prodotti, dati.anagrafiche, r.opzioni);
    const esito = await generaPdf({
      tipo: r.tipo, modello: m, pagina: dati.pagina, idsPagina: dati.idsPagina, includiMaiVenduti: r.opzioni.includiMaiVenduti,
      font, loghi: { amg, aziende: await loghiPer(m.aziende.map((a) => a.id)) }, aziendaSingola: !!r.filtri.aziendaId,
      filtriTesto: r.filtriTesto, avanzamento,
    });
    return { file: new Blob([esito.bytes as BlobPart], { type: "application/pdf" }), nome: esito.nomeFile, esiti: [esito], completo: esito.completo };
  }

  // Un PDF per azienda, ciascuno costruito solo sugli ordini di quell'azienda.
  const generale = await datiPerimetro(grezzi, r.filtri);
  const mg = costruisciModello(generale.fatti, r.filtri, generale.prodotti, generale.anagrafiche, { ...r.opzioni, includiMaiVenduti: false });
  // Gli ordini senza azienda non sono di nessuna mandante: restano nel report completo,
  // non generano un PDF a sé (la funzione SQL della pagina non sa filtrarli).
  const aziende = mg.aziende
    .filter((a) => a.id !== SENZA_AZIENDA && (a.curr.righe + a.prev.righe > 0 || a.nonAttribuitoCurr + a.nonAttribuitoPrev > 0))
    .map((a) => a.id);
  const loghi = await loghiPer(aziende);
  const esiti: EsitoPdf[] = [];
  for (const [i, id] of aziende.entries()) {
    const f: FiltriReport = { ...r.filtri, aziendaId: id };
    avanzamento(`PDF ${i + 1} di ${aziende.length}: ${grezzi.aziende.get(id)?.nome ?? "azienda"}`, 58 + Math.round((i / Math.max(1, aziende.length)) * 38));
    const dati = await datiPerimetro(grezzi, f);
    const m = costruisciModello(dati.fatti, f, dati.prodotti, dati.anagrafiche, r.opzioni);
    esiti.push(await generaPdf({
      tipo: "mandanti", modello: m, pagina: dati.pagina, idsPagina: dati.idsPagina, includiMaiVenduti: r.opzioni.includiMaiVenduti,
      font, loghi: { amg, aziende: new Map([[id, loghi.get(id) ?? null]]) }, aziendaSingola: true, filtriTesto: r.filtriTesto,
    }));
  }
  avanzamento("Creazione dello ZIP", 98);
  const zip = creaZip(esiti.map((e) => ({ nome: e.nomeFile, dati: e.bytes })));
  const prev = r.filtri.annoConfronto != null ? `_vs_${r.filtri.annoConfronto}` : "";
  return {
    file: new Blob([zip as BlobPart], { type: "application/zip" }),
    nome: `AMG_Report_Commerciale_Aziende_${etichettaPeriodoFile(r.filtri.periodo)}${prev}.zip`,
    esiti,
    completo: esiti.length > 0 && esiti.every((e) => e.completo),
  };
}

/** Download classico (resta per compatibilità: la consegna sta in consegna.ts). */
export function scarica(file: Blob, nome: string) {
  scaricaFile(file, nome);
}
