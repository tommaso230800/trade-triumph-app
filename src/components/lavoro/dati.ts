import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useOrdini } from "@/hooks/useOrdini";
import { useClienti } from "@/hooks/useClienti";
import { useAziende } from "@/hooks/useAziende";
import { useProdotti } from "@/hooks/useProdotti";
import { useAuth } from "@/hooks/useAuth";
import { leggiTutto } from "@/lib/ordiniContabili";
import { supabase } from "@/integrations/supabase/client";
import { articoli, cronologia, type Row } from "@/lib/lavoro";
import { dataRoma } from "@/lib/oggi";
export { formatEuroInt as euro, formatEuro as money } from "@/lib/format";
export { dataBreve as date } from "@/lib/mail";
export const today = () => dataRoma(new Date());
export const pct = (n: number, d: number) => (d ? Math.round((n * 100) / d) + "%" : "N/D");
export const urlOrdine = (id: string) => "/ordini?storico=1&ordine=" + id;
export function useScelta(k: string) {
  const [p, set] = useSearchParams();
  return [
    p.get(k) || "",
    (v: string) => {
      const copy = new URLSearchParams(p);
      if (v) copy.set(k, v);
      else copy.delete(k);
      set(copy, { replace: true });
    },
  ] as const;
}
const perNome = <T extends { nome: string }>(xs: T[] = []) =>
  [...xs].sort((a, b) => a.nome.localeCompare(b.nome, "it", { numeric: true }));
export function useBase() {
  const orders = useOrdini(),
    clients = useClienti(),
    companies = useAziende();
  const oggi = today();
  const sales = useMemo(() => cronologia(orders.data || [], oggi), [orders.data, oggi]);
  // In ordine alfabetico: nei menu a tendina dell'iPhone si scorre fino al nome.
  const cs = useMemo(() => perNome(clients.data), [clients.data]),
    as = useMemo(() => perNome(companies.data), [companies.data]);
  const cm = useMemo(() => new Map((clients.data || []).map((c) => [c.id, c])), [clients.data]),
    am = useMemo(() => new Map((companies.data || []).map((a) => [a.id, a])), [companies.data]);
  return { sales, oggi, cs, as, cm, am, os: orders.data || [], queries: [orders, clients, companies] };
}
export function useArticoli() {
  const b = useBase(),
    prods = useProdotti(),
    { user } = useAuth();
  const rows = useQuery({
    queryKey: ["ordini", "lavoro-righe", user?.id],
    enabled: !!user,
    staleTime: 60000,
    queryFn: () =>
      leggiTutto<Row>((da, a) =>
        supabase
          .from("ordini_righe")
          .select(
            "id,ordine_id,prodotto_id,quantita_pezzi,quantita_cartoni,pezzi_per_cartone,is_omaggio,prezzo_unitario,sc1,sc2,sc3",
          )
          .order("id")
          .range(da, a),
      ),
  });
  const items = useMemo(() => articoli(b.sales, rows.data || []), [b.sales, rows.data]);
  const ps = prods.data || [];
  const pm = useMemo(() => new Map((prods.data || []).map((p) => [p.id, p])), [prods.data]);
  return { ...b, items, ps, pm, queries: [...b.queries, rows, prods] };
}
