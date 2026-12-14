import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCanOperate } from "./useUserRole";

export function useErrorLog() {
  const { allowed } = useCanOperate();
  return useQuery({
    queryKey: ["error-log"],
    enabled: allowed,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("error_log")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useBackendHealth() {
  return useQuery({
    queryKey: ["backend-health"],
    refetchInterval: 30000,
    queryFn: async () => {
      const start = performance.now();
      try {
        const { error } = await supabase.from("profiles").select("id").limit(1);
        const latency = Math.round(performance.now() - start);
        return { ok: !error, latency, error: error?.message ?? null };
      } catch (e: any) {
        return { ok: false, latency: Math.round(performance.now() - start), error: e.message };
      }
    },
  });
}

// Implementazione spostata in lib/registroErrori (la usa anche React Query); nome e firma invariati.
export { logClientError } from "@/lib/registroErrori";
