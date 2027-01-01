import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { dataRoma } from "@/lib/oggi";
import { toast } from "sonner";

export type Evento = {
  id: string;
  user_id: string;
  titolo: string;
  descrizione: string | null;
  data: string;
  orario_inizio: string | null;
  orario_fine: string | null;
  luogo: string | null;
  cliente_id: string | null;
  tipo: "meeting" | "presentazione" | "visita" | "altro";
  created_at: string;
  updated_at?: string | null;
  clienti?: { nome: string } | null;
};
export type NuovoEvento = Omit<Evento, "id" | "user_id" | "created_at" | "updated_at" | "clienti">;

export function useEventi(selectedDate?: Date) {
  // Format date to YYYY-MM-DD for query key
  const dateKey = selectedDate ? `${selectedDate.getFullYear()}-${String(selectedDate.getMonth() + 1).padStart(2, '0')}-${String(selectedDate.getDate()).padStart(2, '0')}` : undefined;
  
  return useQuery({
    queryKey: ["eventi", dateKey],
    queryFn: async () => {
      let query = supabase
        .from("eventi")
        .select(`
          *,
          clienti (nome)
        `)
        .order("data", { ascending: true })
        .order("orario_inizio", { ascending: true });

      if (selectedDate) {
        // Format date as YYYY-MM-DD without timezone issues
        const year = selectedDate.getFullYear();
        const month = String(selectedDate.getMonth() + 1).padStart(2, '0');
        const day = String(selectedDate.getDate()).padStart(2, '0');
        const dateStr = `${year}-${month}-${day}`;
        query = query.eq("data", dateStr);
      }

      const { data, error } = await query;
      if (error) throw error;
      return data as Evento[];
    },
  });
}

// Hook per recuperare tutti gli eventi futuri
export function useUpcomingEventi() {
  const todayStr = dataRoma(new Date());
  
  return useQuery({
    queryKey: ["eventi", "upcoming", todayStr],
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("eventi")
        .select(`
          *,
          clienti (nome)
        `)
        .gte("data", todayStr)
        .order("data", { ascending: true })
        .order("orario_inizio", { ascending: true });

      if (error) throw error;
      return data as Evento[];
    },
  });
}

// Hook per recuperare tutti gli eventi passati
export function usePastEventi() {
  const todayStr = dataRoma(new Date());
  
  return useQuery({
    queryKey: ["eventi", "past"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("eventi")
        .select(`
          *,
          clienti (nome)
        `)
        .lt("data", todayStr)
        .order("data", { ascending: false })
        .order("orario_inizio", { ascending: false });

      if (error) throw error;
      return data as Evento[];
    },
  });
}

export function useCreateEvento() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (evento: NuovoEvento) => {
      const { data: { user } } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from("eventi")
        .insert({ ...evento, user_id: user?.id })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["eventi"] });
      toast.success("Appuntamento aggiunto");
    },
    onError: () => toast.error("Appuntamento non salvato. Controlla la connessione e riprova."),
  });
}

/** Modifica un appuntamento solo se nel frattempo nessun collega l'ha cambiato. */
export function useUpdateEvento() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ prima, dopo }: { prima: Evento; dopo: NuovoEvento }) => {
      const q = supabase.from("eventi").update(dopo).eq("id", prima.id);
      const { data, error } = await (prima.updated_at ? q.eq("updated_at", prima.updated_at) : q.is("updated_at", null)).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("cambiato");
    },
    onSuccess: () => toast.success("Appuntamento aggiornato"),
    onError: (e) =>
      toast.error(
        e.message === "cambiato"
          ? "Un collega ha appena cambiato questo appuntamento. Riaprilo per vedere com’è ora."
          : "Appuntamento non salvato. Controlla la connessione e riprova.",
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["eventi"] }),
  });
}

/** Elimina un appuntamento; per qualche secondo si può ripristinare con "Annulla". */
export function useDeleteEvento() {
  const queryClient = useQueryClient();
  const aggiorna = () => queryClient.invalidateQueries({ queryKey: ["eventi"] });
  const ripristina = async ({ clienti: _cliente, ...riga }: Evento) => {
    const { error } = await supabase.from("eventi").insert(riga);
    if (error) toast.error("Appuntamento non ripristinato. Aggiungilo di nuovo dall’agenda.");
    else toast.success("Appuntamento ripristinato");
    void aggiorna();
  };

  return useMutation({
    mutationFn: async (evento: Evento) => {
      const { error } = await supabase.from("eventi").delete().eq("id", evento.id);
      if (error) throw error;
    },
    onSuccess: (_, evento) => {
      void aggiorna();
      toast.success("Appuntamento eliminato", {
        duration: 8000,
        action: { label: "Annulla", onClick: () => void ripristina(evento) },
      });
    },
    onError: () => toast.error("Appuntamento non eliminato. Controlla la connessione e riprova."),
  });
}

/** Prossimi appuntamenti di un cliente (da oggi in poi). */
export function useEventiCliente(clienteId?: string) {
  const todayStr = dataRoma(new Date());
  return useQuery({
    queryKey: ["eventi", "cliente", clienteId, todayStr],
    enabled: !!clienteId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("eventi")
        .select("*")
        .eq("cliente_id", clienteId!)
        .gte("data", todayStr)
        .order("data", { ascending: true })
        .order("orario_inizio", { ascending: true })
        .limit(20);
      if (error) throw error;
      return data as Evento[];
    },
  });
}
