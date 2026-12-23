// Cruscotto Aziende: indicatori per mandante nel periodo scelto.
// Fatturato: arriva da useKPIYoY (stesso motore di Dashboard e Analytics),
// qui si contano solo clienti attivi, ordini e ultimo ordine, con le stesse
// regole (ordini contabili + voci delle statistiche esterne, che portano
// fatturato ma non contano come ordini).

export type OrdineCruscotto = { azienda_id: string | null; cliente_id: string | null; totale: number | string | null; data_ordine?: string | null; data_conferma?: string | null; created_at?: string | null };
export type VoceCruscotto = { azienda_id: string; cliente_id: string; totale: number };

export type MetricheAzienda = {
  ordini: number;
  /** Clienti con fatturato positivo nel periodo (ordini o statistiche). */
  clientiAttivi: number;
  /** Data (YYYY-MM-DD) dell'ultimo ordine nel periodo caricato; null = nessuno. */
  ultimoOrdine: string | null;
};

const dataDi = (o: OrdineCruscotto) => (o.data_ordine || o.data_conferma || o.created_at || "").slice(0, 10) || null;

export function metricheAziende(ordini: OrdineCruscotto[], voci: VoceCruscotto[]): Map<string, MetricheAzienda> {
  const perCliente = new Map<string, Map<string, number>>();
  const out = new Map<string, MetricheAzienda>();
  const voce = (id: string) => {
    let m = out.get(id);
    if (!m) out.set(id, (m = { ordini: 0, clientiAttivi: 0, ultimoOrdine: null }));
    return m;
  };
  const somma = (az: string, cl: string, v: number) => {
    let c = perCliente.get(az);
    if (!c) perCliente.set(az, (c = new Map()));
    c.set(cl, (c.get(cl) ?? 0) + v);
  };
  for (const o of ordini) {
    if (!o.azienda_id) continue;
    const m = voce(o.azienda_id);
    m.ordini += 1;
    const d = dataDi(o);
    if (d && (!m.ultimoOrdine || d > m.ultimoOrdine)) m.ultimoOrdine = d;
    if (o.cliente_id) somma(o.azienda_id, o.cliente_id, Number(o.totale) || 0);
  }
  for (const v of voci) {
    voce(v.azienda_id);
    somma(v.azienda_id, v.cliente_id, v.totale);
  }
  for (const [az, clienti] of perCliente) voce(az).clientiAttivi = [...clienti.values()].filter((t) => t > 0.005).length;
  return out;
}

/**
 * Variazione percentuale con denominatore protetto: senza base (0 o dato
 * mancante) non c'è una percentuale da mostrare → null (N/D), mai ±∞ o 0%.
 */
export function variazionePct(corrente: number | null | undefined, precedente: number | null | undefined): number | null {
  if (corrente == null || precedente == null || !Number.isFinite(corrente) || !Number.isFinite(precedente)) return null;
  if (Math.abs(precedente) < 0.005) return null;
  return ((corrente - precedente) / Math.abs(precedente)) * 100;
}

export type OrdinamentoAziende = "fatturato" | "crescita" | "clienti" | "ordini" | "provvigioni" | "nome";

export type RigaAzienda = { id: string; nome: string; fatturato: number | null; precedente: number | null; variazione: number | null; clientiAttivi: number | null; ordini: number | null; provvigioni: number | null; ultimoOrdine: string | null };

/** Ordina mettendo sempre in fondo i valori N/D, qualunque sia il criterio. */
export function ordinaAziende(righe: RigaAzienda[], per: OrdinamentoAziende): RigaAzienda[] {
  if (per === "nome") return [...righe].sort((a, b) => a.nome.localeCompare(b.nome, "it"));
  const chiave: Record<Exclude<OrdinamentoAziende, "nome">, keyof RigaAzienda> = { fatturato: "fatturato", crescita: "variazione", clienti: "clientiAttivi", ordini: "ordini", provvigioni: "provvigioni" };
  const k = chiave[per];
  return [...righe].sort((a, b) => {
    const va = a[k] as number | null, vb = b[k] as number | null;
    if (va == null && vb == null) return a.nome.localeCompare(b.nome, "it");
    if (va == null) return 1;
    if (vb == null) return -1;
    return vb - va || a.nome.localeCompare(b.nome, "it");
  });
}

export type RigaProvvigione = { companyId: string | null; competence: string | null; gross: number | null; fiscal?: { duplicate_of?: string | null } | null };

/**
 * Provvigioni per azienda con competenza tra `da` e `a` (YYYY-MM-DD inclusi):
 * stesse righe della pagina Provvigioni, duplicati esclusi. Un'azienda che ha
 * solo righe senza importo calcolabile (percentuale mancante) vale null = N/D.
 */
export function provvigioniPerAzienda(righe: RigaProvvigione[], da: string, a: string): Map<string, number | null> {
  const somma = new Map<string, number>();
  const conImporto = new Set<string>();
  for (const c of righe) {
    if (c.fiscal?.duplicate_of || !c.companyId || !c.competence) continue;
    const d = c.competence.slice(0, 10);
    if (d < da || d > a) continue;
    if (c.gross != null) conImporto.add(c.companyId);
    somma.set(c.companyId, (somma.get(c.companyId) ?? 0) + (c.gross ?? 0));
  }
  const out = new Map<string, number | null>();
  for (const [id, v] of somma) out.set(id, conImporto.has(id) ? v : null);
  return out;
}

export type SegmentoCliente = "crescita" | "calo" | "nuovo" | "fermo" | "stabile";

/**
 * Segmento di un cliente per l'azienda, con criteri espliciti (stessi giorni
 * dell'anno prima). Un cliente fermo NON è "perso": il ritardo sul riordino
 * arriva dalla sua frequenza storica (stagionali compresi), a parte.
 */
export function segmentoCliente(corrente: number, precedente: number): SegmentoCliente {
  if (corrente > 0.005 && precedente <= 0.005) return "nuovo";
  if (corrente <= 0.005 && precedente > 0.005) return "fermo";
  if (corrente > precedente + 0.005) return "crescita";
  if (corrente < precedente - 0.005) return "calo";
  return "stabile";
}
