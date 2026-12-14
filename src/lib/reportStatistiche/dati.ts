/**
 * Report Statistiche — lettura dei dati (sola lettura, nessuna scrittura).
 *
 * Carica a blocchi (mai totali troncati a 1.000 righe) ordini, righe e
 * anagrafiche con le stesse regole delle funzioni SQL della pagina, più i
 * numeri della pagina stessa (product_sales_stats / product_sales_coverage)
 * per il controllo incrociato.
 */

import { supabase } from "@/integrations/supabase/client";
import { leggiTutto } from "@/lib/ordiniContabili";
import {
  STATI_ESCLUSI_REPORT, costruisciFatti, dataContabile, ordineIncluso, periodoConfronto,
  type Anagrafiche, type AziendaInfo, type BrandInfo, type ClienteInfo, type FiltriReport, type OrdineRaw,
  type ProdottoInfo, type RigaPagina, type RigaRaw, type RisultatoFatti,
} from "./calcolo";

export type Avanzamento = (fase: string, percentuale: number) => void;

const ORDINE_SELECT = "id, cliente_id, azienda_id, user_id, data_ordine, data_conferma, created_at, totale, status";
const RIGA_SELECT = "id, ordine_id, prodotto_id, quantita_cartoni, quantita_pezzi, pezzi_per_cartone, prezzo_unitario, sc1, sc2, sc3, is_omaggio";
const FILTRO_STATI = `(${STATI_ESCLUSI_REPORT.join(",")})`;

type OrdineConUtente = OrdineRaw & { user_id: string | null };

// Le tabelle sono lette con colonne esplicite: il client tipizzato non serve qui.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

function baseOrdini(f: FiltriReport, select = ORDINE_SELECT) {
  let q = db.from("ordini").select(select).is("deleted_at", null).not("status", "in", FILTRO_STATI);
  if (f.aziendaId) q = q.eq("azienda_id", f.aziendaId);
  if (f.clienteId) q = q.eq("cliente_id", f.clienteId);
  return q;
}

async function ordiniTra(f: FiltriReport, dal: string, al: string): Promise<OrdineConUtente[]> {
  return leggiTutto<OrdineConUtente>((a, b) => baseOrdini(f).gte("data_ordine", dal).lte("data_ordine", al).order("id").range(a, b));
}

/**
 * Filtro dell'agenzia delle funzioni SQL: un membro dell'agenzia vede negli
 * aggregati solo gli ordini dei membri dell'agenzia.
 */
async function filtroAgenzia(ordini: OrdineConUtente[]): Promise<(o: OrdineConUtente) => boolean> {
  const { data: u } = await supabase.auth.getUser();
  const me = u?.user?.id;
  if (!me) return () => true;
  const membro = async (uid: string) => {
    const { data, error } = await db.rpc("is_agency_member", { _uid: uid });
    if (error) throw error;
    return !!data;
  };
  if (!(await membro(me))) return () => true;
  const utenti = [...new Set(ordini.map((o) => o.user_id).filter(Boolean) as string[])];
  const esiti = new Map<string, boolean>();
  for (const uid of utenti) esiti.set(uid, uid === me ? true : await membro(uid));
  return (o) => !!o.user_id && esiti.get(o.user_id) === true;
}

async function righeDi(ids: string[], avanz?: (fatti: number) => void): Promise<RigaRaw[]> {
  const out: RigaRaw[] = [];
  const BLOCCO = 150;
  for (let i = 0; i < ids.length; i += BLOCCO) {
    const parte = ids.slice(i, i + BLOCCO);
    out.push(...(await leggiTutto<RigaRaw>((a, b) => db.from("ordini_righe").select(RIGA_SELECT).in("ordine_id", parte).order("id").range(a, b))));
    avanz?.(Math.min(ids.length, i + BLOCCO));
  }
  return out;
}

export interface GrezziReport {
  filtri: FiltriReport;
  /** Ordini inclusi dei due periodi (già filtrati per agenzia). */
  ordini: OrdineConUtente[];
  /** Ordini precedenti al periodo di confronto (solo date, cliente e azienda). */
  precedenti: OrdineConUtente[];
  /**
   * Data del primo ordine registrato nel CRM, senza filtri di azienda o cliente:
   * dice da quando esiste lo storico. Un'azienda arrivata dopo non ha "storico incompleto".
   */
  inizioStorico?: string | null;
  righe: RigaRaw[];
  prodotti: Map<string, ProdottoInfo>;
  aziende: Map<string, AziendaInfo>;
  clienti: Map<string, ClienteInfo>;
  brands: Map<string, BrandInfo>;
}

export interface DatiReport {
  fatti: RisultatoFatti;
  prodotti: Map<string, ProdottoInfo>;
  anagrafiche: Anagrafiche;
  pagina: { curr: RigaPagina[]; prev: RigaPagina[] | null };
  /** Prodotti venduti secondo la pagina (per il controllo di completezza). */
  idsPagina: Set<string>;
}

const n = (v: unknown) => Number(v ?? 0) || 0;

function matchesRicerca(r: { nome: string | null; codice: string | null }, t: string) {
  const s = t.trim().toLocaleLowerCase("it");
  return (r.nome ?? "").toLocaleLowerCase("it").includes(s) || (r.codice ?? "").toLocaleLowerCase("it").includes(s);
}

/** Numeri della pagina Statistiche (stessa funzione SQL, stessi filtri). */
export async function statsPagina(f: FiltriReport, dal: string, al: string): Promise<RigaPagina[]> {
  const { data, error } = await db.rpc("product_sales_stats", {
    p_from: dal, p_to: al, p_azienda_id: f.aziendaId ?? undefined, p_cliente_id: f.clienteId ?? undefined, p_prodotto_id: f.prodottoId ?? undefined,
  });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[])
    .map((r) => ({ prodotto_id: String(r.prodotto_id), fatturato: n(r.fatturato), cartoni: n(r.cartoni), pezzi: n(r.pezzi), nome: r.nome as string | null, codice: r.codice as string | null }))
    .filter((r) => !f.ricerca.trim() || matchesRicerca(r, f.ricerca));
}

/** Carica ordini, righe e anagrafiche con i filtri della pagina (sola lettura). */
export async function caricaGrezzi(f: FiltriReport, avanzamento: Avanzamento = () => {}): Promise<GrezziReport> {
  const prev = periodoConfronto(f);
  avanzamento("Lettura ordini", 3);
  const [corr, conf, senzaData, precedenti, primoCrm] = await Promise.all([
    ordiniTra(f, f.periodo.from, f.periodo.to),
    prev ? ordiniTra(f, prev.from, prev.to) : Promise.resolve([]),
    // Ordini senza data_ordine: la data contabile viene da data_conferma o created_at.
    leggiTutto<OrdineConUtente>((a, b) => baseOrdini(f).is("data_ordine", null).order("id").range(a, b)),
    // Storico precedente (solo date e cliente) per nuovi/riattivati e storico incompleto.
    leggiTutto<OrdineConUtente>((a, b) => baseOrdini(f, "id, cliente_id, azienda_id, user_id, data_ordine, data_conferma, created_at, status").lt("data_ordine", (prev ?? f.periodo).from).order("id").range(a, b)),
    // Inizio dello storico nel CRM (un solo record, nessun filtro di azienda o cliente).
    db.from("ordini").select("data_ordine").is("deleted_at", null).not("data_ordine", "is", null).order("data_ordine", { ascending: true }).limit(1),
  ]);
  const tutti = [...corr, ...conf, ...senzaData];
  const agenzia = await filtroAgenzia([...tutti, ...precedenti]);
  const inPeriodo = (d: string | null) => !!d && ((d >= f.periodo.from && d <= f.periodo.to) || (!!prev && d >= prev.from && d <= prev.to));
  const visti = new Set<string>();
  const ordini = tutti.filter((o) => {
    if (visti.has(o.id) || !agenzia(o) || !ordineIncluso(o) || !inPeriodo(dataContabile(o))) return false;
    visti.add(o.id);
    return true;
  });
  avanzamento("Lettura righe ordine", 12);
  const righe = await righeDi(ordini.map((o) => o.id), (k) => avanzamento("Lettura righe ordine", 12 + Math.round((k / Math.max(1, ordini.length)) * 28)));

  avanzamento("Lettura anagrafiche", 42);
  const [prodottiL, brandsL, clientiL, aziendeL] = await Promise.all([
    leggiTutto<ProdottoInfo>((a, b) => db.from("prodotti").select("id, nome, codice, formato, azienda_id, brand_id, pezzi_per_cartone, deleted_at").order("id").range(a, b)),
    leggiTutto<BrandInfo>((a, b) => db.from("brands").select("id, name").order("id").range(a, b)),
    leggiTutto<ClienteInfo>((a, b) => db.from("clienti").select("id, nome, citta, provincia, deleted_at").order("id").range(a, b)),
    leggiTutto<AziendaInfo>((a, b) => db.from("aziende").select("id, nome, logo_url, deleted_at").order("id").range(a, b)),
  ]);
  return {
    filtri: f,
    ordini,
    precedenti: precedenti.filter((o) => agenzia(o) && ordineIncluso(o)),
    inizioStorico: [
      (primoCrm.data?.[0] as { data_ordine: string | null } | undefined)?.data_ordine ?? null,
      ...[...tutti, ...precedenti].map(dataContabile),
    ].filter((d): d is string => !!d).sort()[0] ?? null,
    righe,
    prodotti: new Map(prodottiL.map((p) => [p.id, p])),
    aziende: new Map(aziendeL.map((a) => [a.id, a])),
    clienti: new Map(clientiL.map((c) => [c.id, c])),
    brands: new Map(brandsL.map((b) => [b.id, b])),
  };
}

/**
 * Prepara i dati del report per un perimetro (tutta la selezione o una sola
 * azienda) a partire dai dati già letti: nessun dato di altre aziende entra
 * nel perimetro di una mandante.
 */
export function preparaPerimetro(g: GrezziReport, f: FiltriReport): Omit<DatiReport, "pagina" | "idsPagina"> {
  const dentro = (o: OrdineRaw) => (!f.aziendaId || o.azienda_id === f.aziendaId) && (!f.clienteId || o.cliente_id === f.clienteId);
  const ordini = g.ordini.filter(dentro);
  const primoOrdineCliente = new Map<string, string>();
  let primoOrdine: string | null = null;
  for (const o of [...g.precedenti.filter(dentro), ...ordini]) {
    const d = dataContabile(o);
    if (!d) continue;
    if (!primoOrdine || d < primoOrdine) primoOrdine = d;
    if (o.cliente_id && (!primoOrdineCliente.has(o.cliente_id) || d < primoOrdineCliente.get(o.cliente_id)!)) primoOrdineCliente.set(o.cliente_id, d);
  }
  if (g.inizioStorico && (!primoOrdine || g.inizioStorico < primoOrdine)) primoOrdine = g.inizioStorico;
  const catalogo = [...g.prodotti.values()].filter((p) => !p.deleted_at && (!f.aziendaId || p.azienda_id === f.aziendaId));
  return {
    fatti: costruisciFatti({ filtri: f, ordini, righe: g.righe, prodotti: g.prodotti }),
    prodotti: g.prodotti,
    anagrafiche: { aziende: g.aziende, clienti: g.clienti, brands: g.brands, catalogo, primoOrdineCliente, primoOrdine },
  };
}

/** Perimetro completo + numeri della pagina per il controllo incrociato. */
export async function datiPerimetro(g: GrezziReport, f: FiltriReport): Promise<DatiReport> {
  const prev = periodoConfronto(f);
  const [pCurr, pPrev] = await Promise.all([
    statsPagina(f, f.periodo.from, f.periodo.to),
    prev ? statsPagina(f, prev.from, prev.to) : Promise.resolve(null),
  ]);
  const base = preparaPerimetro(g, f);
  return {
    ...base,
    pagina: { curr: pCurr, prev: pPrev },
    idsPagina: new Set<string>([...pCurr.map((r) => r.prodotto_id), ...(pPrev ?? []).map((r) => r.prodotto_id)]),
  };
}
