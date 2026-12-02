CREATE OR REPLACE FUNCTION public.register_push_device(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_nome text,
  p_user_agent text,
  p_piattaforma text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Accesso richiesto'; END IF;
  IF p_endpoint IS NULL OR length(p_endpoint) > 2000
     OR p_endpoint !~* '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)(/|$)'
  THEN
    RAISE EXCEPTION 'Endpoint push non consentito';
  END IF;
  IF coalesce(p_p256dh,'') = '' OR coalesce(p_auth,'') = '' OR length(p_p256dh) > 200 OR length(p_auth) > 100 THEN
    RAISE EXCEPTION 'Chiavi non valide';
  END IF;
  INSERT INTO public.push_dispositivi (user_id, endpoint, p256dh, auth_key, nome, user_agent, piattaforma, last_seen_at)
  VALUES (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_nome, 80), left(p_user_agent, 400), left(p_piattaforma, 40), now())
  ON CONFLICT (endpoint) DO UPDATE SET
    user_id = auth.uid(),
    p256dh = EXCLUDED.p256dh,
    auth_key = EXCLUDED.auth_key,
    nome = coalesce(EXCLUDED.nome, push_dispositivi.nome),
    user_agent = EXCLUDED.user_agent,
    piattaforma = EXCLUDED.piattaforma,
    enabled = true,
    disabled_reason = NULL,
    failure_count = 0,
    last_seen_at = now(),
    updated_at = now()
  RETURNING id INTO v_id;
  RETURN v_id;
END $function$;

CREATE OR REPLACE FUNCTION public.remove_commercial_proposal(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE p public.commercial_proposals;
BEGIN
  SELECT * INTO p FROM public.commercial_proposals WHERE id = p_id FOR UPDATE;
  IF auth.uid() IS NULL OR p.id IS NULL OR NOT (p.user_id = auth.uid() OR public.is_admin(auth.uid())) THEN
    RAISE EXCEPTION 'Documento non accessibile';
  END IF;
  INSERT INTO public.proposal_removals(proposal_id, user_id)
  VALUES (p.id, p.user_id)
  ON CONFLICT (proposal_id) DO NOTHING;
  IF p.status <> 'accettata' THEN
    UPDATE public.documenti d
    SET deleted_at = now()
    WHERE d.proposal_id = p.id
      AND d.user_id = p.user_id
      AND d.deleted_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.proposal_acceptances a
        WHERE a.pdf_document_id = d.id OR a.evidence_document_id = d.id
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.commercial_proposals other
        WHERE other.id <> p.id
          AND (other.pdf_document_id = d.id OR COALESCE(other.content->'attachment_ids', '[]'::jsonb) ? d.id::text)
      );
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_documenti_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    IF TG_OP = 'UPDATE' AND NEW.storage_path IS DISTINCT FROM OLD.storage_path THEN
      RAISE EXCEPTION 'Percorso file non modificabile';
    END IF;
    IF TG_OP = 'INSERT' THEN
      IF NEW.storage_path IS NULL
         OR NEW.storage_path = ''
         OR NEW.storage_path LIKE '/%'
         OR position('..' in NEW.storage_path) > 0
         OR position(E'\\' in NEW.storage_path) > 0
         OR NOT (
           NEW.storage_path LIKE auth.uid()::text || '/%'
           OR (NEW.user_id = auth.uid() AND NEW.storage_path LIKE NEW.user_id::text || '/%')
         )
      THEN
        RAISE EXCEPTION 'Percorso file non consentito';
      END IF;
    END IF;
    IF NEW.proposal_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.proposal_id IS DISTINCT FROM OLD.proposal_id) THEN
      IF NOT EXISTS (
        SELECT 1
        FROM public.commercial_proposals cp
        WHERE cp.id = NEW.proposal_id
          AND cp.user_id = NEW.user_id
      ) THEN
        RAISE EXCEPTION 'Proposta non accessibile';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS zzz_documenti_integrity_guard ON public.documenti;
CREATE TRIGGER zzz_documenti_integrity_guard
BEFORE INSERT OR UPDATE ON public.documenti
FOR EACH ROW
EXECUTE FUNCTION public.guard_documenti_integrity();