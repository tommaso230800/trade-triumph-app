import { isCounted, orderDate, orderRevenue, type OrdineLike } from "./metricsEngine";

export type OrdinePremio = OrdineLike & { cliente_id: string | null; azienda_id: string | null };

export function fatturatiContratti(ordini: OrdinePremio[], clienti: { id: string; consorzio: string | null }[]) {
  const consorzi = new Map(clienti.map(c => [c.id, c.consorzio]));
  const valori = new Map<string, number>();
  const chiave = (anno: string, azienda: string, tipo: string, soggetto: string) => JSON.stringify([anno,azienda,tipo,soggetto]);
  for (const o of ordini) {
    const anno = orderDate(o)?.slice(0,4);
    if (!anno || !isCounted(o) || !o.azienda_id || !o.cliente_id) continue;
    const aggiungi = (tipo: string, id: string) => {
      const k = chiave(anno,o.azienda_id,tipo,id);
      valori.set(k,(valori.get(k) ?? 0)+orderRevenue(o));
    };
    aggiungi("cliente", o.cliente_id);
    const gruppo = consorzi.get(o.cliente_id);
    if (gruppo) aggiungi("consorzio", gruppo);
  }
  return (c: { anno: number; azienda_id: string; cliente_id: string | null; is_consorzio: boolean; consorzio: string | null }) =>
    valori.get(chiave(String(c.anno), c.azienda_id, c.is_consorzio ? "consorzio" : "cliente", c.is_consorzio ? c.consorzio : c.cliente_id)) ?? 0;
}
