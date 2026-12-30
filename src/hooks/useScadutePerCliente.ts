import { useMemo } from "react";
import { useScaduteAssistente } from "./useAssistente";

export type ScadutoCliente = { numero: number; importo: number };

// Una sola lettura paginata per Oggi, DOT e le schede.
export function useScadutePerCliente() {
  const query = useScaduteAssistente(true);
  const data = useMemo(() => {
    if (!query.data) return undefined;
    const m = new Map<string, ScadutoCliente>();
    for (const f of query.data) {
      if (!f.cliente_id) continue;
      const v = m.get(f.cliente_id) ?? { numero: 0, importo: 0 };
      v.numero += 1;
      v.importo += Number(f.importo) || 0;
      m.set(f.cliente_id, v);
    }
    return m;
  }, [query.data]);
  return { ...query, data };
}
