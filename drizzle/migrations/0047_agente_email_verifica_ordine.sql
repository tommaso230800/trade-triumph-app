-- 0047 · Agente email: quando il bot abbina la conferma (o il proforma) della
-- mandante a un ordine, l'ordine si segna "verificato", come succede quando
-- carichi tu la conferma dall'app (Ordini → Conferma ordine).
-- SOLO AGGIUNTE: una funzione nuova, nessuna tabella o regola cambia.
--
-- Esiti: 'verificato' (segnato ora), 'gia_verificato' (lo era già: data invariata),
--        'annullato' (ordine annullato: non si tocca), 'assente'.
CREATE OR REPLACE FUNCTION public.agente_email_verifica_ordine(p_token text, p_ordine uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_tit uuid; v_owner uuid; v_status text; v_verificato boolean;
BEGIN
  v_tit := public.agente_email_titolare(p_token);
  v_owner := public.agency_data_owner(v_tit);
  SELECT status::text, verificato_conferma INTO v_status, v_verificato
    FROM public.ordini WHERE id = p_ordine AND user_id IN (v_tit, v_owner) AND deleted_at IS NULL;
  IF NOT FOUND THEN RETURN 'assente'; END IF;
  IF v_status = 'annullato' THEN RETURN 'annullato'; END IF;
  IF v_verificato THEN RETURN 'gia_verificato'; END IF;
  UPDATE public.ordini SET verificato_conferma = true, verificato_conferma_at = now()
    WHERE id = p_ordine AND user_id IN (v_tit, v_owner) AND deleted_at IS NULL;
  RETURN 'verificato';
END $$;
REVOKE ALL ON FUNCTION public.agente_email_verifica_ordine(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agente_email_verifica_ordine(text, uuid) TO anon, authenticated;
