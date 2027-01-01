import { leggiTutto } from "@/lib/ordiniContabili";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { kickPushDispatch } from "@/lib/webPush";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { eGiaSalvato, messaggioErroreSalvataggio } from "@/lib/salvataggioOrdine";

export type Ordine = {
  id: string;
  user_id: string;
  cliente_id: string | null;
  azienda_id: string | null;
  codice: string;
  prodotti: number;
  totale: number;
  note: string | null;
  sconto: number;
  sconto_merce: number;
  tipo_pagamento: string;
  status: "in_attesa" | "spedito" | "completato" | "annullato" | "stand_by";
  /** Righe in stralcio (prodotti che l'azienda spedirà dopo). Tenuto dal database. */
  righe_stralcio?: number | null;
  stand_by_motivo?: string | null;
  stand_by_prodotto_bloccato?: string | null;
  stand_by_data_prevista?: string | null;
  stand_by_note?: string | null;
  stand_by_data_inizio?: string | null;
  data_conferma?: string | null;
  verificato_conferma?: boolean;
  provvigione_pagata: boolean;
  stato_provvigione: "da_pagare" | "pagata" | "parziale" | "contestazione" | "scaduta";
  importo_provvigione_pagata: number;
  data_incasso_provvigione: string | null;
  metodo_pagamento_provvigione: string | null;
  note_provvigione: string | null;
  created_at: string;
  data_ordine: string | null;
  clienti?: { nome: string; azienda: string | null } | null;
  aziende?: { nome: string; logo_url: string | null } | null;
  ordini_righe?: { count: number }[];
  /** Versione della riga (aumenta a ogni salvataggio): evita di sovrascrivere il lavoro di un collega. */
  version?: number;
  stato_consegna?: string | null;
  problema_consegna?: string | null;
  data_consegna_prevista?: string | null;
  data_consegna_effettiva?: string | null;
  note_consegna?: string | null;
  destinazione_consegna?: string | null;
};

export function useOrdini(
  searchTerm?: string,
  statusFilter?: Ordine["status"] | "tutti",
  monthFilters?: string[] // ["YYYY-MM", ...]
) {
  return useQuery({
    queryKey: ["ordini", searchTerm, statusFilter, monthFilters?.join(",")],
    queryFn: async () => {
      const term = (searchTerm || "").trim().slice(0, 100);

      // Quando l'utente cerca: troviamo gli ID degli ordini il cui cliente,
      // azienda o prodotto corrispondono. Poi filtriamo per ID.
      let restrictIds: string[] | null = null;
      if (term.length >= 1) {
        const like = `%${term}%`;
        const [clRes, azRes, righeRes, codRes] = await Promise.all([
          supabase.from("clienti").select("id").or(`nome.ilike.${like},azienda.ilike.${like}`),
          supabase.from("aziende").select("id").ilike("nome", like),
          supabase
            .from("ordini_righe")
            .select("ordine_id, prodotti!inner(nome, codice)")
            .or(`nome.ilike.${like},codice.ilike.${like}`, { foreignTable: "prodotti" }),
          supabase.from("ordini").select("id").ilike("codice", like),
        ]);

        const clienteIds = (clRes.data || []).map((r: any) => r.id);
        const aziendaIds = (azRes.data || []).map((r: any) => r.id);
        const ordineIdsFromProducts = Array.from(
          new Set((righeRes.data || []).map((r: any) => r.ordine_id))
        );
        const ordineIdsFromCode = (codRes.data || []).map((r: any) => r.id);

        const idSet = new Set<string>(ordineIdsFromProducts);
        ordineIdsFromCode.forEach((id) => idSet.add(id));

        // Aggiungi tutti gli ordini collegati ai clienti/aziende trovati
        if (clienteIds.length > 0 || aziendaIds.length > 0) {
          const orParts: string[] = [];
          if (clienteIds.length > 0) orParts.push(`cliente_id.in.(${clienteIds.join(",")})`);
          if (aziendaIds.length > 0) orParts.push(`azienda_id.in.(${aziendaIds.join(",")})`);
          const { data: more } = await supabase
            .from("ordini")
            .select("id")
            .or(orParts.join(","));
          (more || []).forEach((o: any) => idSet.add(o.id));
        }

        restrictIds = Array.from(idSet);
        if (restrictIds.length === 0) return [] as Ordine[];
      }

      let query = supabase
        .from("ordini")
        .select(`
          *,
          clienti (nome, azienda),
          aziende (nome, logo_url),
          ordini_righe (count)
        `)
        .is("deleted_at", null) // gli ordini nel cestino si vedono solo nel Cestino
        .order("data_ordine", { ascending: false })
        // Secondo criterio stabile: a pari data, i blocchi da 1.000 non
        // devono ripetere né saltare ordini.
        .order("id", { ascending: true });

      if (restrictIds) {
        query = query.in("id", restrictIds);
      }

      if (statusFilter && statusFilter !== "tutti") {
        query = query.eq("status", statusFilter as Ordine["status"]);
      }

      if (monthFilters && monthFilters.length > 0) {
        const ranges = monthFilters.map((m) => {
          const [y, mo] = m.split("-").map(Number);
          const start = new Date(Date.UTC(y, mo - 1, 1)).toISOString().slice(0, 10);
          const end = new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 10);
          return `and(data_ordine.gte.${start},data_ordine.lt.${end})`;
        });
        query = query.or(ranges.join(","));
      }

      // Caricamento completo a blocchi da 1000 righe (limite PostgREST):
      // senza questo, con più di 1000 ordini gli ultimi resterebbero fuori
      // da elenco, riepiloghi e filtri cliente/azienda.
      return leggiTutto<Ordine>((da, a) => query.range(da, a).returns<Ordine[]>());
    },
  });
}

// Confronto mese corrente vs mese scorso sul valore ordini (non annullati),
// per il trend nella riga statistiche di Ordini: query indipendente dai
// filtri della lista, sempre sul calendario reale, non sui dati business
// (nessun calcolo di provvigioni/ordini coinvolto, solo una somma di totale).
export function useOrdiniValoreMoM() {
  return useQuery({
    queryKey: ["ordini_valore_mom"],
    queryFn: async () => {
      const now = new Date();
      const inizioMeseCorrente = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1)).toISOString().slice(0, 10);
      const inizioMeseProssimo = new Date(Date.UTC(now.getFullYear(), now.getMonth() + 1, 1)).toISOString().slice(0, 10);
      const inizioMeseScorso = new Date(Date.UTC(now.getFullYear(), now.getMonth() - 1, 1)).toISOString().slice(0, 10);

      const [correnteRes, scorsoRes] = await Promise.all([
        supabase
          .from("ordini")
          .select("totale")
          // Stessa esclusione usata da Dashboard e KPI: annullato + stand_by
          .not("status", "in", "(annullato,stand_by)")
          .gte("data_ordine", inizioMeseCorrente)
          .lt("data_ordine", inizioMeseProssimo),
        supabase
          .from("ordini")
          .select("totale")
          .not("status", "in", "(annullato,stand_by)")
          .gte("data_ordine", inizioMeseScorso)
          .lt("data_ordine", inizioMeseCorrente),
      ]);
      if (correnteRes.error) throw correnteRes.error;
      if (scorsoRes.error) throw scorsoRes.error;

      const valoreMeseCorrente = (correnteRes.data || []).reduce((s, o) => s + Number(o.totale || 0), 0);
      const valoreMeseScorso = (scorsoRes.data || []).reduce((s, o) => s + Number(o.totale || 0), 0);
      const variazionePct =
        valoreMeseScorso > 0 ? ((valoreMeseCorrente - valoreMeseScorso) / valoreMeseScorso) * 100 : null;

      return { valoreMeseCorrente, valoreMeseScorso, variazionePct };
    },
  });
}

export function useCreateOrdine() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (ordine: { 
      /** ID generato nel modulo: rende il salvataggio ripetibile senza doppioni. */
      id?: string;
      cliente_id?: string; 
      azienda_id?: string; 
      prodotti: number; 
      totale: number; 
      note?: string;
      sconto?: number;
      sconto_merce?: number;
      tipo_pagamento?: string;
      data_ordine?: string;
      condizioni_commerciali?: string | null;
      data_consegna_prevista?: string | null;
      destinazione_consegna?: string | null;
      note_consegna?: string | null;
    }) => {
      const { data: { user } } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from("ordini")
        .insert({ ...ordine, user_id: user?.id })
        .select()
        .single();
      if (error) {
        // Secondo tentativo dello stesso ordine (doppio tocco o risposta persa):
        // l'ordine c'è già, si riprende quello invece di crearne un altro.
        if (ordine.id && eGiaSalvato(error)) {
          const { data: esistente, error: e2 } = await supabase.from("ordini").select().eq("id", ordine.id).single();
          if (e2 || !esistente) throw error;
          return { ...esistente, gia_salvato: true as const };
        }
        throw error;
      }
      return { ...data, gia_salvato: false as const };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ordini"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_forecast_v1"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_tracking"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_alerts"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      // The database records the "new order" notification; deliver it now (scheduled run is the backup).
      kickPushDispatch();
    },
    onError: (error) => {
      toast.error(messaggioErroreSalvataggio(error));
    },
  });
}

export function useUpdateOrdineStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: Ordine["status"] }) => {
      const { error } = await supabase
        .from("ordini")
        .update({ status })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ordini"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_forecast_v1"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_tracking"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_alerts"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      toast.success("Stato ordine aggiornato!");
    },
    onError: (error) => {
      toast.error("Errore: " + error.message);
    },
  });
}

export function useSetOrdineStandBy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      id: string;
      motivo: string;
      prodotto_bloccato?: string | null;
      data_prevista?: string | null;
      note?: string | null;
    }) => {
      const today = new Date().toISOString().slice(0, 10);
      const { error } = await supabase
        .from("ordini")
        .update({
          status: "stand_by",
          stand_by_motivo: input.motivo,
          stand_by_prodotto_bloccato: input.prodotto_bloccato || null,
          stand_by_data_prevista: input.data_prevista || null,
          stand_by_note: input.note || null,
          stand_by_data_inizio: today,
        })
        .eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ordini"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_forecast_v1"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_tracking"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_alerts"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      queryClient.invalidateQueries({ queryKey: ["kpi_stats"] });
      queryClient.invalidateQueries({ queryKey: ["kpi_yoy"] });
      toast.success("Ordine messo in Stand-by");
    },
    onError: (error) => toast.error("Errore: " + error.message),
  });
}

export function useConfermaOrdineDaStandBy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, updateDataOrdine = true }: { id: string; updateDataOrdine?: boolean }) => {
      const today = new Date().toISOString().slice(0, 10);
      const updates: any = {
        status: "completato",
        data_conferma: today,
      };
      // Use confirmation date for KPI bucketing
      if (updateDataOrdine) updates.data_ordine = today;
      const { error } = await supabase.from("ordini").update(updates).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ordini"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_forecast_v1"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_tracking"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_alerts"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      queryClient.invalidateQueries({ queryKey: ["kpi_stats"] });
      queryClient.invalidateQueries({ queryKey: ["kpi_yoy"] });
      kickPushDispatch();
      toast.success("Ordine confermato e conteggiato nei KPI");
    },
    onError: (error) => toast.error("Errore: " + error.message),
  });
}

// Verifica massiva: un'unica UPDATE...IN, non una mutation per ordine (su
// 200 ordini una per riga ci metterebbe troppo). Esclude gli Annullati anche
// lato query (oltre al filtro già fatto dal chiamante) come rete di sicurezza.
// .select("id") sulla stessa query dice esattamente quali id sono stati
// aggiornati davvero: la differenza con gli id richiesti sono i "falliti"
// (tipicamente RLS che filtra righe non di proprietà dell'utente), senza
// dover indovinare il motivo.
// Aggiornamenti di massa a blocchi: con "Seleziona tutto" gli id finivano
// tutti in un'unica richiesta (URL di decine di KB, rifiutata) e in un'unica
// istruzione (centinaia di righe con i trigger: oltre il tempo massimo).
// A blocchi da 50 ogni richiesta resta piccola; se un blocco fallisce gli
// ordini già aggiornati restano tali e il resto viene riportato come non fatto.
const BLOCCO_MASSIVO = 50;
async function aggiornaABlocchi(
  ids: string[],
  esegui: (blocco: string[]) => PromiseLike<{ data: any[] | null; error: { message: string } | null }>,
) {
  const updatedIds = new Set<string>();
  let errore: string | null = null;
  for (let i = 0; i < ids.length; i += BLOCCO_MASSIVO) {
    const { data, error } = await esegui(ids.slice(i, i + BLOCCO_MASSIVO));
    if (error) {
      errore = error.message;
      break;
    }
    (data || []).forEach((r: any) => updatedIds.add(r.id as string));
  }
  if (errore && updatedIds.size === 0) throw new Error(errore);
  const failedIds = ids.filter((id) => !updatedIds.has(id));
  return { updatedCount: updatedIds.size, failedIds, errore };
}

export function useBulkSetVerificatoConferma() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      if (ids.length === 0) return { updatedCount: 0, failedIds: [] as string[], errore: null as string | null };
      const at = new Date().toISOString();
      return aggiornaABlocchi(ids, (blocco) =>
        supabase
          .from("ordini")
          .update({ verificato_conferma: true, verificato_conferma_at: at })
          .in("id", blocco)
          .neq("status", "annullato")
          .select("id"),
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ordini"] });
      queryClient.invalidateQueries({ queryKey: ["ordine_dettaglio_notifica"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_forecast_v1"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_tracking"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_alerts"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
    },
    onError: (error) => toast.error("Errore: " + error.message),
  });
}

// Stessa logica "una sola query" per Metti in attesa / Annulla in massa.
export function useBulkUpdateOrdiniStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ ids, status }: { ids: string[]; status: Ordine["status"] }) => {
      if (ids.length === 0) return { updatedCount: 0, failedIds: [] as string[], errore: null as string | null };
      return aggiornaABlocchi(ids, (blocco) =>
        supabase
          .from("ordini")
          .update(status === "in_attesa" ? { status, verificato_conferma: false, verificato_conferma_at: null } : { status })
          .in("id", blocco)
          .select("id"),
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ordini"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_forecast_v1"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_tracking"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_alerts"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      queryClient.invalidateQueries({ queryKey: ["kpi_stats"] });
      queryClient.invalidateQueries({ queryKey: ["kpi_yoy"] });
    },
    onError: (error) => toast.error("Errore: " + error.message),
  });
}

/**
 * Segna come consegnate più consegne passate. La data effettiva resta vuota:
 * non è stata registrata e non si inventa. Chi nel frattempo è stato chiuso o
 * segnalato con un problema non si tocca; "Annulla" rimette lo stato di prima.
 */
export function useChiudiConsegne() {
  const queryClient = useQueryClient();
  const aggiorna = () => {
    for (const key of ["ordini", "consegne"]) void queryClient.invalidateQueries({ queryKey: [key] });
  };
  const annulla = async (chiusi: Pick<Ordine, "id" | "stato_consegna">[]) => {
    let rimasti = 0;
    for (const stato of new Set(chiusi.map((o) => o.stato_consegna))) {
      const ids = chiusi.filter((o) => o.stato_consegna === stato).map((o) => o.id);
      const esito = await aggiornaABlocchi(ids, (blocco) =>
        supabase
          .from("ordini")
          .update({ stato_consegna: stato })
          .in("id", blocco)
          .eq("stato_consegna", "consegnata")
          .is("data_consegna_effettiva", null)
          .select("id"),
      ).catch(() => ({ failedIds: ids }));
      rimasti += esito.failedIds.length;
    }
    aggiorna();
    if (rimasti) toast.error(`${rimasti} consegne non ripristinate. Controllale in Consegne.`);
    else toast.success("Consegne riaperte");
  };
  return useMutation({
    mutationFn: async (ordini: Pick<Ordine, "id" | "stato_consegna">[]) => {
      const esito = await aggiornaABlocchi(
        ordini.map((o) => o.id),
        (blocco) =>
          supabase
            .from("ordini")
            .update({ stato_consegna: "consegnata" })
            .in("id", blocco)
            .in("stato_consegna", ["da_consegnare", "in_consegna"])
            .is("data_consegna_effettiva", null)
            .is("deleted_at", null)
            .select("id"),
      );
      const falliti = new Set(esito.failedIds);
      return { ...esito, chiusi: ordini.filter((o) => !falliti.has(o.id)) };
    },
    onSuccess: ({ chiusi, failedIds, errore }) => {
      const azione = { duration: 10000, action: { label: "Annulla", onClick: () => void annulla(chiusi) } };
      if (failedIds.length)
        toast.warning(
          `${chiusi.length} consegne chiuse, ${failedIds.length} no${errore ? ": riprova" : " perché cambiate nel frattempo"}.`,
          azione,
        );
      else toast.success(chiusi.length === 1 ? "1 consegna chiusa" : `${chiusi.length} consegne chiuse`, azione);
    },
    onError: () => toast.error("Consegne non aggiornate. Controlla la connessione e riprova."),
    onSettled: aggiorna,
  });
}

export function useUpdateProvvigionePagata() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, provvigione_pagata }: { id: string; provvigione_pagata: boolean }) => {
      const { error } = await supabase
        .from("ordini")
        .update({ provvigione_pagata })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ordini"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_forecast_v1"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_tracking"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_alerts"] });
      toast.success("Stato provvigione aggiornato!");
    },
    onError: (error) => {
      toast.error("Errore: " + error.message);
    },
  });
}

export function useUpdateOrdine() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (ordine: { 
      id: string;
      cliente_id?: string | null; 
      azienda_id?: string | null; 
      sconto?: number;
      sconto_merce?: number;
      tipo_pagamento?: string;
      note?: string | null;
      data_ordine?: string | null;
      totale?: number;
      prodotti?: number;
    }) => {
      const { id, ...updates } = ordine;
      const { error } = await supabase
        .from("ordini")
        .update(updates)
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ordini"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_forecast_v1"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_tracking"] });
      queryClient.invalidateQueries({ queryKey: ["reorder_alerts"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      queryClient.invalidateQueries({ queryKey: ["kpi_stats"] });
      queryClient.invalidateQueries({ queryKey: ["cliente_ordini"] });
      toast.success("Ordine aggiornato con successo!");
    },
    onError: (error) => {
      toast.error("Errore: " + error.message);
    },
  });
}
