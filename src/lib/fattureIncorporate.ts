/**
 * Fatture Zuegg 2026 incorporate nell'app (src/data/fattureZuegg2026.ts).
 *
 * Finché la migrazione 0037 non è applicata al database, l'app usa queste
 * fatture in sola lettura, come se fossero state importate: entrano nelle
 * statistiche al mese di emissione e, in memoria, sostituiscono i progressivi
 * Zuegg che tornano al centesimo. Niente viene scritto nel database.
 * Le fatture già presenti nel database (stessa azienda + tipo + numero)
 * hanno sempre la precedenza: queste vengono ignorate, mai contate due volte.
 *
 * Regole di abbinamento prudenti (le stesse della migrazione 0037): nome
 * normalizzato uguale; nome più lungo o troncato solo con un candidato
 * unico; omonimi risolti solo da chi ha già progressivi Zuegg. Se resta un
 * dubbio la fattura NON viene usata (si importa a mano scegliendo il cliente).
 */
import { normalizzaNome, type StatisticaEsterna } from "@/lib/statisticheEsterne";
import { gruppiStatistiche } from "@/lib/statisticheEsterne";
import { centesimi, type FatturaEsterna, type ImportFatture } from "@/lib/fattureEsterne";
import { ZUEGG_2026_FATTURE, ZUEGG_2026_PAGAMENTI, ZUEGG_2026_PERIODO } from "@/data/fattureZuegg2026";

export const IMPORT_INCORPORATO = "incorporato-zuegg-2026";
export const NOTA_INCORPORATO = "Sostituito dalle fatture Zuegg 2026 incorporate nell'app";

type Anagrafica = { id: string; nome: string };

/** Abbinamento prudente: restituisce l'id solo se non c'è dubbio. */
export function abbinaPrudente(nomeDoc: string, clienti: Anagrafica[], conProgressivi: Set<string>): string | null {
  const n = normalizzaNome(nomeDoc);
  if (!n) return null;
  const norm = clienti.map((c) => ({ ...c, n: normalizzaNome(c.nome) })).filter((c) => c.n);
  const unico = (xs: typeof norm) => (xs.length === 1 ? xs[0].id : null);
  const esatti = norm.filter((c) => c.n === n);
  if (esatti.length >= 1) return unico(esatti) ?? unico(esatti.filter((c) => conProgressivi.has(c.id)));
  const simili = norm.filter((c) => n.startsWith(`${c.n} `) || c.n.startsWith(n));
  return unico(simili) ?? unico(simili.filter((c) => conProgressivi.has(c.id)));
}

export type DatiStatistiche = {
  statistiche: StatisticaEsterna[];
  fatture: FatturaEsterna[];
  importi: ImportFatture[];
};

/**
 * Aggiunge le fatture incorporate mancanti e segna (in memoria) come
 * sostituiti i progressivi Zuegg che tornano al centesimo.
 */
export function conFattureIncorporate(
  dati: DatiStatistiche,
  aziende: Anagrafica[],
  clienti: Anagrafica[],
): DatiStatistiche & { nonAbbinate: string[] } {
  const zuegg = aziende.filter((a) => normalizzaNome(a.nome).startsWith("zuegg"));
  if (zuegg.length !== 1) return { ...dati, nonAbbinate: [] };
  const aziendaId = zuegg[0].id;

  const giaNelDb = new Set(dati.fatture.filter((f) => f.azienda_id === aziendaId && f.tipo_documento === "fattura").map((f) => f.numero));
  const mancanti = ZUEGG_2026_FATTURE.filter(([, numero]) => !giaNelDb.has(numero));
  if (mancanti.length === 0) return { ...dati, nonAbbinate: [] };

  const conProgressivi = new Set(dati.statistiche.filter((s) => s.azienda_id === aziendaId).map((s) => s.cliente_id));
  const abbinamento = new Map<string, string | null>();
  const nonAbbinate: string[] = [];
  const nuove: FatturaEsterna[] = [];
  for (const [data, numero, cliente, cent, scadenza, pag] of mancanti) {
    if (!abbinamento.has(cliente)) abbinamento.set(cliente, abbinaPrudente(cliente, clienti, conProgressivi));
    const clienteId = abbinamento.get(cliente);
    if (!clienteId) {
      if (!nonAbbinate.includes(cliente)) nonAbbinate.push(cliente);
      continue;
    }
    nuove.push({
      id: `inc-${numero}`,
      azienda_id: aziendaId,
      cliente_id: clienteId,
      import_id: IMPORT_INCORPORATO,
      tipo_documento: "fattura",
      codice_documento: "FH",
      numero,
      data_documento: data,
      importo: cent / 100,
      scadenza,
      pagamento: ZUEGG_2026_PAGAMENTI[pag] ?? null,
      stato: "Pagata",
      nome_cliente_documento: cliente,
    });
  }
  if (nuove.length === 0) return { ...dati, nonAbbinate };

  const fatture = [...dati.fatture, ...nuove];
  const importi = dati.importi.some((i) => i.azienda_id === aziendaId && i.periodo_dal === ZUEGG_2026_PERIODO.dal && i.periodo_al === ZUEGG_2026_PERIODO.al)
    ? dati.importi
    : [...dati.importi, { id: IMPORT_INCORPORATO, azienda_id: aziendaId, periodo_dal: ZUEGG_2026_PERIODO.dal, periodo_al: ZUEGG_2026_PERIODO.al, sostituisce_ordini: true, fonte: "incorporato" }];

  // Progressivi Zuegg attivi: sostituiti solo se uguali al centesimo alle fatture del loro periodo.
  const daSostituire = new Set<string>();
  const attivi = dati.statistiche.filter((s) => s.azienda_id === aziendaId && (s.stato ?? "attiva") === "attiva");
  const perCliente = new Map<string, StatisticaEsterna[][]>();
  gruppiStatistiche(attivi).forEach((g) => perCliente.set(g[0].cliente_id, [...(perCliente.get(g[0].cliente_id) ?? []), g]));
  for (const [clienteId, gruppi] of perCliente) {
    const ultimo = gruppi.sort((a, b) => a[a.length - 1].periodo_al.localeCompare(b[b.length - 1].periodo_al))[gruppi.length - 1];
    const finale = ultimo[ultimo.length - 1];
    if (finale.periodo_dal > ZUEGG_2026_PERIODO.al || finale.periodo_al < ZUEGG_2026_PERIODO.dal) continue;
    const somma = fatture
      .filter((f) => f.azienda_id === aziendaId && f.cliente_id === clienteId && f.data_documento >= finale.periodo_dal && f.data_documento <= finale.periodo_al)
      .reduce((t, f) => t + (centesimi(f.importo) ?? 0), 0);
    if (somma === centesimi(finale.fatturato)) ultimo.forEach((s) => daSostituire.add(s.id));
  }
  const statistiche = dati.statistiche.map((s) =>
    daSostituire.has(s.id) ? { ...s, stato: "sostituita", sostituita_da_import: IMPORT_INCORPORATO, nota_sostituzione: NOTA_INCORPORATO } : s,
  );
  return { statistiche, fatture, importi, nonAbbinate };
}
