import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { leggiTutto } from "@/lib/ordiniContabili";
import { toast } from "sonner";

export type Cliente = {
  id: string;
  user_id: string;
  nome: string;
  azienda: string | null;
  email: string | null;
  telefono: string | null;
  fatturato: number;
  ordini_count: number;
  status: "premium" | "standard" | "nuovo";
  partita_iva: string | null;
  indirizzo: string | null;
  cap: string | null;
  citta: string | null;
  provincia: string | null;
  codice_sdi: string | null;
  pec: string | null;
  email_aggiuntive: string[] | null;
  consorzio: string | null;
  tipologia_cliente: string | null;
  fatturato_target: number | null;
  budget_promo_percentuale: number | null;
  sconto_max_policy: number | null;
  n_promo_concesse: number | null;
  costo_promo_totale: number | null;
  condizioni_attive: string[] | null;
  fatturato_2025: number | null;
  obiezione_principale: string | null;
  created_at: string;
};

/**
 * Clienti dell'agenzia. Quelli nel cestino (deleted_at) restano nel database con
 * il loro storico ma non compaiono in elenchi, ricerche e selettori: prima si
 * vedevano ancora, e un cliente eliminato o unito a un altro sembrava un doppione.
 * `includiEliminati` serve solo a chi deve dare un nome a dati storici.
 */
export function useClienti(searchTerm?: string, statusFilter?: Cliente["status"] | "tutti", opzioni?: { includiEliminati?: boolean }) {
  const includiEliminati = opzioni?.includiEliminati === true;
  return useQuery({
    queryKey: ["clienti", searchTerm, statusFilter, includiEliminati ? "con-eliminati" : "attivi"],
    queryFn: async () => {
      // A blocchi: PostgREST restituisce al massimo 1.000 righe per richiesta,
      // oltre l'elenco (e la ricerca nei moduli ordine) perderebbe clienti.
      const safeTerm = searchTerm?.trim().slice(0, 100);
      const data = await leggiTutto<Cliente>((da, a) => {
        let query = supabase
          .from("clienti")
          .select("*")
          .order("created_at", { ascending: false })
          .order("id", { ascending: true });
        if (!includiEliminati) query = query.is("deleted_at", null);
        if (safeTerm) {
          query = query.or(`nome.ilike.%${safeTerm}%,azienda.ilike.%${safeTerm}%,email.ilike.%${safeTerm}%`);
        }
        if (statusFilter && statusFilter !== "tutti") {
          query = query.eq("status", statusFilter as Cliente["status"]);
        }
        return query.range(da, a) as unknown as PromiseLike<{ data: Cliente[] | null; error: { message: string } | null }>;
      });
      return data;
    },
  });
}

export function useCreateCliente() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (cliente: Omit<Cliente, "id" | "user_id" | "created_at">) => {
      const { data: { user } } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from("clienti")
        .insert({ ...cliente, user_id: user?.id })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["clienti"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      toast.success("Cliente aggiunto con successo!");
    },
    onError: (error) => {
      toast.error("Errore: " + error.message);
    },
  });
}

export function useUpdateCliente() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<Cliente> & { id: string }) => {
      const { error } = await supabase
        .from("clienti")
        .update(updates)
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["clienti"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      toast.success("Cliente aggiornato!");
    },
    onError: (error) => {
      toast.error("Errore: " + error.message);
    },
  });
}

export function useDeleteCliente() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("clienti").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["clienti"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      toast.success("Cliente eliminato!");
    },
    onError: (error) => {
      toast.error("Errore: " + error.message);
    },
  });
}

export function useCliente(id?: string) {
  return useQuery({
    queryKey: ["cliente", id],
    queryFn: async () => {
      if (!id) return null;
      const { data, error } = await supabase
        .from("clienti")
        .select("*")
        .eq("id", id)
        .single();
      if (error) throw error;
      return data as Cliente;
    },
    enabled: !!id,
  });
}

export function useClienteOrdini(clienteId?: string) {
  return useQuery({
    queryKey: ["cliente_ordini", clienteId],
    queryFn: async () => {
      if (!clienteId) return [];
      const { data, error } = await supabase
        .from("ordini")
        .select(`
          *,
          aziende (nome),
          ordini_righe (
            id,
            prodotto_id,
            quantita_pezzi,
            quantita_cartoni,
            prezzo_unitario,
            prodotti (nome)
          )
        `)
        .eq("cliente_id", clienteId)
        .is("deleted_at", null) // il cestino non è storico del cliente
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!clienteId,
  });
}
