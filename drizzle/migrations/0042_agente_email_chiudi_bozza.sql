-- 0042 · Agente email: quando arriva la conferma (o la proforma) di un ordine
-- che esisteva solo come bozza nata da email, il worker crea l'ordine dalla
-- conferma e chiude QUELLA bozza, così non restano due versioni dello stesso
-- ordine. SOLO AGGIUNTE: una funzione nuova, nessuna tabella o regola cambia.
--
-- La bozza si elimina solo se:
--   - è stata creata dall'agente (c'è la sua fonte in agente_email_fonti);
--   - non è mai stata modificata nell'app (version = 1).
-- Se l'hai già modificata resta com'è: l'esito 'modificata' fa comparire
-- l'avviso "verifica tu se eliminarla". In ogni caso la fonte della bozza
-- passa all'ordine creato, così l'origine email resta tracciata.
CREATE OR REPLACE FUNCTION public.agente_email_chiudi_bozza(p_token text, p_bozza uuid, p_ordine uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_tit uuid; v_owner uuid; v_version integer;
BEGIN
  v_tit := public.agente_email_titolare(p_token);
  v_owner := public.agency_data_owner(v_tit);
  IF NOT EXISTS (SELECT 1 FROM public.ordini WHERE id = p_ordine AND user_id IN (v_tit, v_owner) AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'Ordine non trovato';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.agente_email_fonti WHERE bozza_id = p_bozza AND user_id = v_tit) THEN
    RETURN 'non_da_email';
  END IF;
  UPDATE public.agente_email_fonti
    SET ordine_id = p_ordine, tipo = 'ordine', da_verificare = NULL,
        motivo = motivo || jsonb_build_object('sostituita_da_conferma', now())
    WHERE bozza_id = p_bozza AND ordine_id IS NULL;
  SELECT version INTO v_version FROM public.ordini_bozze WHERE id = p_bozza AND user_id IN (v_tit, v_owner);
  IF NOT FOUND THEN RETURN 'assente'; END IF;
  IF v_version > 1 THEN RETURN 'modificata'; END IF;
  DELETE FROM public.ordini_bozze WHERE id = p_bozza AND user_id IN (v_tit, v_owner) AND version = 1;
  RETURN 'chiusa';
END $$;
REVOKE ALL ON FUNCTION public.agente_email_chiudi_bozza(text, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agente_email_chiudi_bozza(text, uuid, uuid) TO anon, authenticated;
