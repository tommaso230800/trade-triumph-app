import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { caricaOrdiniContabili } from "@/lib/ordiniContabili";
import { useKPIYoY } from "@/hooks/useKPIYoY";
import { useReorderTracking } from "@/hooks/useReorderTracking";
import { ritardoPerCliente, ultimoOrdinePerCliente, variazioneAnnua, type RitardoCliente } from "@/lib/situazioneClienti";

export type SituazioneCliente = { variazione: number | null; ultimoOrdine: string | null; ritardo: RitardoCliente | null };

/**
 * Per l'elenco Clienti: confronto con lo stesso periodo dell'anno scorso (stesso motore della
 * scheda cliente, useKPIYoY 1 gen → oggi), ultimo ordine valido e ritardo sul riordino.
 * Ogni parte si carica per conto suo: finché manca, la riga mostra solo ciò che ha.
 */
export function useSituazioneClienti() {
  const filtri = useMemo(() => {
    const now = new Date();
    return { clienteIds: [], aziendaIds: [], brandIds: [], startDate: new Date(now.getFullYear(), 0, 1), endDate: new Date(now.getFullYear(), now.getMonth(), now.getDate()) };
  }, []);
  const yoy = useKPIYoY(filtri);
  const ultimi = useQuery({
    queryKey: ["ultimo_ordine_clienti"],
    staleTime: 60_000,
    queryFn: async () => ultimoOrdinePerCliente(
      await caricaOrdiniContabili<{ cliente_id: string | null; data_ordine: string | null; data_conferma: string | null; created_at: string | null }>({
        select: "id, cliente_id, data_ordine, data_conferma, created_at",
      }),
    ),
  });
  const riordino = useReorderTracking();
  const ritardi = useMemo(() => (riordino.data ? ritardoPerCliente(riordino.data) : null), [riordino.data]);

  return useMemo(() => {
    const per = (id: string): SituazioneCliente => {
      const d = yoy.data?.clientiYoY.get(id);
      return {
        variazione: d ? variazioneAnnua(d.curr, d.prev) : null,
        ultimoOrdine: ultimi.data?.get(id) ?? null,
        ritardo: ritardi?.get(id) ?? null,
      };
    };
    return { per, pronto: { confronto: !!yoy.data, ultimo: !!ultimi.data, riordino: !!ritardi } };
  }, [yoy.data, ultimi.data, ritardi]);
}
