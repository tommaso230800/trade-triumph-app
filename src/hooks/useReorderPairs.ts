import { useMemo } from "react";
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';
import { useAziende } from './useAziende';
import { useClienti } from './useClienti';
import { computeReorderPairs,type ReorderOrder } from '@/lib/reorderPairs';
import { REORDER_START_DATE } from '@/lib/reorderEligibility';
import { useReorderTolerance } from './useReorderTolerance';
export function useReorderPairs(){
 // Include provenance notes so reconstructed allocations never become purchase dates.
 const {user}=useAuth();const companies=useAziende();const clients=useClienti();const tolerance=useReorderTolerance();const tol=tolerance.data;
 const query=useQuery({queryKey:['reorder_forecast_v1','pairs',user?.id,REORDER_START_DATE,tol],enabled:!!user&&tolerance.isFetched,staleTime:60000,refetchOnMount:'always',refetchOnWindowFocus:true,refetchInterval:60000,queryFn:async()=>{const all:ReorderOrder[]=[];for(let from=0;;from+=1000){const {data,error}=await supabase.from('ordini').select('id,cliente_id,azienda_id,data_ordine,status,totale,deleted_at,note').is('deleted_at',null).order('id').range(from,from+999);if(error)throw error;all.push(...data);if(data.length<1000)return computeReorderPairs(all,undefined,tol);}}});
 const data = useMemo(() => {
   if (!query.data) return undefined;
   const nomiClienti = new Map(clients.data?.map(c => [c.id, c.nome]));
   const nomiAziende = new Map(companies.data?.map(a => [a.id, a.nome]));
   return query.data.map(p => ({
     ...p, cliente_nome: nomiClienti.get(p.cliente_id) || "N/D", azienda_nome: nomiAziende.get(p.azienda_id) || "N/D",
   }));
 }, [query.data, clients.data, companies.data]);
 return { ...query, data,
   isLoading: query.isLoading || tolerance.isLoading || companies.isLoading || clients.isLoading,
   isError: query.isError || companies.isError || clients.isError || tolerance.isError };
}
