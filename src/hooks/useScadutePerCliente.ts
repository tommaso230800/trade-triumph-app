import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export type ScadutoCliente = { numero: number; importo: number };

/**
 * Fatture scadute e non pagate raggruppate per cliente (sola lettura dello
 * scadenziario, stessa regola di "Da gestire": stato diverso da pagata e
 * scadenza passata). Le fatture senza cliente collegato non compaiono.
 */
export function useScadutePerCliente() {
  const { user } = useAuth();
  return useQuery<Map<string, ScadutoCliente>>({
    queryKey: ["scadute-per-cliente", user?.id],
    enabled: !!user?.id,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const oggi = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
      const { data, error } = await supabase
        .from("scadenziario_fatture")
        .select("cliente_id, importo")
        .neq("stato", "pagata")
        .lt("data_scadenza", oggi)
        .not("cliente_id", "is", null);
      if (error) throw error;
      const m = new Map<string, ScadutoCliente>();
      for (const f of data ?? []) {
        if (!f.cliente_id) continue;
        const v = m.get(f.cliente_id) ?? { numero: 0, importo: 0 };
        v.numero += 1;
        v.importo += Number(f.importo) || 0;
        m.set(f.cliente_id, v);
      }
      return m;
    },
  });
}
