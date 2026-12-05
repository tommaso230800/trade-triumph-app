-- 0045 · Agente email: quando Tommaso abbina a mano un prodotto che il bot non
-- aveva riconosciuto, la mail si rielabora e nasce la bozza corretta; QUELLA
-- precedente si chiude, così non restano due bozze dello stesso ordine.
-- SOLO AGGIUNTE: una funzione nuova, nessuna tabella o regola cambia.
--
-- La bozza precedente si elimina solo se:
--   - è stata creata dall'agente (c'è la sua fonte in agente_email_fonti);
--   - non è mai stata modificata nell'app (version = 1).
-- Se l'hai già modificata resta com'è (esito 'modificata'): decidi tu.
CREATE OR REPLACE FUNCTION public.agente_email_sostituisci_bozza(p_token text, p_vecchia uuid, p_nuova uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_tit uuid; v_owner uuid; v_version integer;
BEGIN
  v_tit := public.agente_email_titolare(p_token);
  v_owner := public.agency_data_owner(v_tit);
  IF p_vecchia = p_nuova THEN RETURN 'stessa'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.ordini_bozze WHERE id = p_nuova AND user_id IN (v_tit, v_owner)) THEN
    RAISE EXCEPTION 'Nuova bozza non trovata';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.agente_email_fonti WHERE bozza_id = p_vecchia AND user_id = v_tit) THEN
    RETURN 'non_da_email';
  END IF;
  UPDATE public.agente_email_fonti
    SET da_verificare = NULL,
        motivo = motivo || jsonb_build_object('sostituita_da_bozza', p_nuova, 'sostituita_at', now())
    WHERE bozza_id = p_vecchia;
  SELECT version INTO v_version FROM public.ordini_bozze WHERE id = p_vecchia AND user_id IN (v_tit, v_owner);
  IF NOT FOUND THEN RETURN 'assente'; END IF;
  IF v_version > 1 THEN RETURN 'modificata'; END IF;
  DELETE FROM public.ordini_bozze WHERE id = p_vecchia AND user_id IN (v_tit, v_owner) AND version = 1;
  RETURN 'chiusa';
END $$;
REVOKE ALL ON FUNCTION public.agente_email_sostituisci_bozza(text, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agente_email_sostituisci_bozza(text, uuid, uuid) TO anon, authenticated;
