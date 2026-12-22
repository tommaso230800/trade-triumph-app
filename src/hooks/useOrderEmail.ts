import { memorizzaTentativo, tentativiSospesi } from "@/lib/tentativiEmail";
import type { RiepilogoEmail } from "@/lib/statiEmail";
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { DEFAULT_ORDER_BODY, DEFAULT_ORDER_SUBJECT, validEmailAddresses } from '@/lib/orderEmailTemplates';
import type { Tables } from '@/integrations/supabase/types';

export type CompanyEmailSettings = Pick<Tables<'azienda_order_email_settings'>, 'to_addresses' | 'cc_addresses' | 'subject_template' | 'body_template' | 'signature' | 'sender_name' | 'reply_to'>;
export const EMPTY_EMAIL_SETTINGS: CompanyEmailSettings = { to_addresses: [], cc_addresses: [], subject_template: DEFAULT_ORDER_SUBJECT, body_template: DEFAULT_ORDER_BODY, signature: '', sender_name: '', reply_to: '' };
export function useCompanyEmailSettings(companyId?: string) {
  const { user } = useAuth();
  return useQuery({ queryKey: ['company-order-email', user?.id, companyId], enabled: !!companyId && !!user, queryFn: async () => {
    const { data, error } = await supabase.from('azienda_order_email_settings').select('*').eq('azienda_id', companyId ?? '').maybeSingle();
    if (error) throw error;
    return data ?? EMPTY_EMAIL_SETTINGS;
  } });
}
export async function saveCompanyEmailSettings(companyId: string, settings: CompanyEmailSettings) {
  if (!validEmailAddresses([...settings.to_addresses, ...settings.cc_addresses, ...(settings.reply_to ? [settings.reply_to] : [])])) throw new Error('Controlla gli indirizzi email.');
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Accedi per salvare le impostazioni.');
  const { error } = await supabase.from('azienda_order_email_settings').upsert({ ...settings, azienda_id: companyId, user_id: user.id, updated_at: new Date().toISOString() });
  if (error) throw error;
}
export function useOrderEmailHistory(orderId?: string) {
  const { user } = useAuth();
  return useQuery({ queryKey: ['order-email-history', user?.id, orderId], enabled: !!orderId && !!user, queryFn: async () => {
    const { data, error } = await supabase.from('order_email_sends').select('*').eq('ordine_id', orderId ?? '').order('created_at', { ascending: false });
    if (error) throw error;
    const sospeso = orderId && tentativiSospesi(user?.id)[orderId];
    if (orderId && sospeso && data.some(row => row.id === sospeso)) memorizzaTentativo(user?.id, orderId, sospeso, true);
    return data;
  }, refetchInterval: query => query.state.data?.some(row => row.status === 'sending' && !row.error_message && Date.now() - Date.parse(row.created_at) < 120_000) ? 4000 : false });
}
/** RLS del chiamante. Il risultato aggregato non viene troncato a 1000 ordini. */
export function useStatiEmail(ids: string[]) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['stati-email-ordini', user?.id, ids],
    enabled: !!user && ids.length > 0,
    refetchOnWindowFocus: 'always',
    refetchInterval: 60_000,
    retry: 1,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('stati_email_ordini', { p_ordini: ids });
      if (error || !data || typeof data !== 'object' || Array.isArray(data)) throw error ?? new Error('Stati non disponibili');
      const esiti = data as Record<string, RiepilogoEmail>;
      for (const [ordine, id] of Object.entries(tentativiSospesi(user?.id))) {
        const esito = esiti[ordine];
        if (!esito) continue;
        if (esito.id === id) memorizzaTentativo(user?.id, ordine, id, true);
        else esiti[ordine] = { ...esito, status: 'sending' };
      }
      return esiti;
    },
  });
}
