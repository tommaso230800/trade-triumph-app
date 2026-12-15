import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useClienti } from "@/hooks/useClienti";
import { useAziende } from "@/hooks/useAziende";
import { leggiTutto } from "@/lib/ordiniContabili";
import type { SearchableSelectOption } from "@/components/ui/searchable-select";

type AliasRiga = { id: string; ref: string; nome: string | null; piva: string | null; codice?: string | null };

/** Alias verificati: correzioni manuali e import (mai quelli dedotti in automatico). */
function useAliasVerificati() {
  return useQuery({
    queryKey: ["alias_verificati_ricerca"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [clienti, aziende] = await Promise.all([
        leggiTutto<{ id: string; cliente_id: string; denominazione_alternativa: string | null; partita_iva: string | null; codice_cliente_aziendale: string | null }>((da, a) =>
          supabase.from("clienti_alias").select("id, cliente_id, denominazione_alternativa, partita_iva, codice_cliente_aziendale")
            .neq("source", "auto").order("id").range(da, a) as never),
        leggiTutto<{ id: string; azienda_id: string; denominazione_alternativa: string; partita_iva: string | null }>((da, a) =>
          supabase.from("aziende_alias").select("id, azienda_id, denominazione_alternativa, partita_iva").order("id").range(da, a) as never),
      ]);
      const perRef = (righe: AliasRiga[]) => {
        const m = new Map<string, string[]>();
        for (const r of righe) {
          const termini = [r.nome, r.piva, r.codice].filter((x): x is string => !!x && !!x.trim());
          if (termini.length) m.set(r.ref, [...(m.get(r.ref) ?? []), ...termini]);
        }
        return m;
      };
      return {
        clienti: perRef(clienti.map((r) => ({ id: r.id, ref: r.cliente_id, nome: r.denominazione_alternativa, piva: r.partita_iva, codice: r.codice_cliente_aziendale }))),
        aziende: perRef(aziende.map((r) => ({ id: r.id, ref: r.azienda_id, nome: r.denominazione_alternativa, piva: r.partita_iva }))),
      };
    },
  });
}

const dettaglio = (...parti: (string | null | undefined)[]) => parti.filter((p) => !!p && !!p.trim()).join(" · ") || undefined;

/**
 * Opzioni per i campi Cliente e Azienda dei moduli ordine: intera anagrafica
 * accessibile (letta a blocchi), senza voci nel cestino, con alias verificati,
 * città, codice e P.IVA come termini di ricerca e un dato distintivo per gli
 * omonimi. Gli alias sono un aiuto: se non si caricano, la ricerca funziona sul resto.
 */
export function useOpzioniAnagrafica() {
  const clienti = useClienti();
  const aziende = useAziende();
  const alias = useAliasVerificati();

  const clientiOptions = useMemo<SearchableSelectOption[]>(
    () =>
      // useClienti esclude già il cestino nella lettura.
      (clienti.data ?? [])
        .map((c) => ({
          value: c.id,
          label: c.nome,
          searchTerms: [c.azienda || "", c.citta || "", c.consorzio || "", c.partita_iva || "", ...(alias.data?.clienti.get(c.id) ?? [])],
          detail: dettaglio(c.citta, c.partita_iva ? `P.IVA ${c.partita_iva}` : null),
        })),
    [clienti.data, alias.data]
  );
  const aziendeOptions = useMemo<SearchableSelectOption[]>(
    () =>
      (aziende.data ?? [])
        .filter((a) => !a.deleted_at)
        .map((a) => ({
          value: a.id,
          label: a.nome,
          searchTerms: [a.settore || "", a.citta || "", a.partita_iva || "", ...(alias.data?.aziende.get(a.id) ?? [])],
          detail: dettaglio(a.citta, a.partita_iva ? `P.IVA ${a.partita_iva}` : null),
        })),
    [aziende.data, alias.data]
  );

  return {
    clienti: clienti.data,
    aziende: aziende.data,
    clientiOptions,
    aziendeOptions,
    statoClienti: { loading: clienti.isLoading, error: clienti.isError, onRetry: () => void clienti.refetch() },
    statoAziende: { loading: aziende.isLoading, error: aziende.isError, onRetry: () => void aziende.refetch() },
  };
}
