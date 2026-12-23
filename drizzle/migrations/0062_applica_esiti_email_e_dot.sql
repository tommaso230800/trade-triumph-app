-- Attiva la 0061 (assente dal registro delle migrazioni, contenuto identico al file) insieme alla 0062 in attesa.
-- Fase 3. Da revisionare e applicare separatamente prima del rilascio.
-- L'accettazione Gmail resta immutata anche se uno dei destinatari viene respinto.
ALTER TABLE public.order_email_sends
  ADD COLUMN IF NOT EXISTS failed_recipients text[] NOT NULL DEFAULT '{}';

-- Un solo risultato JSON, anche oltre le 1000 righe PostgREST.
-- Solo dati visibili con la sessione corrente e le normali policy RLS.
CREATE OR REPLACE FUNCTION public.stati_email_ordini(p_ordini uuid[])
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  SELECT coalesce(jsonb_object_agg(o.id, jsonb_build_object(
    'id', s.id, 'status', s.status,
    'respinta', coalesce(cardinality(s.failed_recipients) > 0, false),
    'confermata', EXISTS (SELECT 1 FROM public.ordini_conferme c
      WHERE c.ordine_id = o.id AND c.documento_id IS NULL)
      OR EXISTS (SELECT 1 FROM public.documenti d WHERE d.entita = 'ordine'
        AND d.entita_id = o.id AND d.tipo = 'conferma_ordine' AND d.deleted_at IS NULL)
      OR EXISTS (SELECT 1 FROM public.ordini_conferme c JOIN public.documenti d ON d.id = c.documento_id
        WHERE c.ordine_id = o.id AND d.deleted_at IS NULL AND d.entita = 'ordine' AND d.entita_id = o.id)
  )), '{}'::jsonb)
  FROM public.ordini o
  LEFT JOIN LATERAL (
    SELECT id, status, failed_recipients FROM public.order_email_sends
    WHERE ordine_id = o.id ORDER BY created_at DESC, id DESC LIMIT 1
  ) s ON true
  WHERE o.id = ANY(p_ordini) AND o.deleted_at IS NULL;
$$;
REVOKE ALL ON FUNCTION public.stati_email_ordini(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.stati_email_ordini(uuid[]) TO authenticated;

-- Lo stesso collegamento già usato dall'agente. Nessun accesso diretto alle tabelle.
-- L'indirizzo viene ripreso dalla lista originale. L'UPDATE è idempotente.
CREATE OR REPLACE FUNCTION public.agente_email_rifiuto(
  p_token text, p_casella text, p_message_id text, p_destinatario text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_owner uuid; v_id uuid;
BEGIN
  v_owner := public.agency_data_owner(public.agente_email_titolare(p_token));
  IF split_part(trim(both '<>' from p_message_id), '@', 1)
      !~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' THEN RETURN; END IF;
  v_id := split_part(trim(both '<>' from p_message_id), '@', 1)::uuid;
  UPDATE public.order_email_sends s
  SET failed_recipients = array_append(s.failed_recipients, lower(p_destinatario))
  WHERE s.id = v_id AND s.user_id = v_owner AND s.status IN ('sending','sent')
    AND lower(s.sender_email) = lower(p_casella)
    AND lower(p_message_id) = '<' || s.id::text || '@' || split_part(lower(s.sender_email), '@', 2) || '>'
    AND EXISTS (SELECT 1 FROM unnest(s.to_addresses || s.cc_addresses) AS t(addr)
      WHERE lower(t.addr) = lower(p_destinatario))
    AND NOT (lower(p_destinatario) = ANY(s.failed_recipients));
END $$;
REVOKE ALL ON FUNCTION public.agente_email_rifiuto(text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agente_email_rifiuto(text,text,text,text) TO anon, authenticated;