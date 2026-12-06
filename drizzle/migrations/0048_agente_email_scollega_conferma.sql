-- 0048 · Agente email, pagina Mail: correggere un abbinamento conferma → ordine.
-- SOLO AGGIUNTE: due funzioni nuove, nessuna tabella o regola cambia.
--
-- agente_email_scollega_conferma: quando Tommaso sceglie un altro ordine per una
-- conferma che il bot (o lui) aveva già collegato, la conferma esce dal vecchio
-- ordine: si toglie la riga in ordini_conferme creata dall'email, il PDF torna
-- sulla mandante e, se sul vecchio ordine non resta nessuna conferma, l'ordine
-- torna "non verificato". La fonte resta come storico (chiave rinominata).
-- Esiti: 'scollegata' | 'non_collegata' | 'assente'.
CREATE OR REPLACE FUNCTION public.agente_email_scollega_conferma(p_token text, p_chiave text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_tit uuid; v_owner uuid; f public.agente_email_fonti%ROWTYPE;
BEGIN
  v_tit := public.agente_email_titolare(p_token);
  v_owner := public.agency_data_owner(v_tit);
  PERFORM pg_advisory_xact_lock(hashtextextended('agente_email:' || p_chiave, 0));
  SELECT * INTO f FROM public.agente_email_fonti WHERE chiave = p_chiave AND user_id = v_tit;
  IF NOT FOUND THEN RETURN 'assente'; END IF;
  IF f.ordine_id IS NULL THEN RETURN 'non_collegata'; END IF;
  IF f.conferma_id IS NOT NULL THEN
    DELETE FROM public.ordini_conferme WHERE id = f.conferma_id AND fonte = 'email';
  END IF;
  IF f.documento_id IS NOT NULL THEN
    UPDATE public.documenti SET entita = 'azienda', entita_id = NULL
      WHERE id = f.documento_id AND user_id IN (v_tit, v_owner) AND entita = 'ordine' AND entita_id = f.ordine_id;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.ordini_conferme WHERE ordine_id = f.ordine_id)
     AND NOT EXISTS (SELECT 1 FROM public.documenti WHERE entita = 'ordine' AND entita_id = f.ordine_id AND tipo = 'conferma_ordine' AND deleted_at IS NULL) THEN
    UPDATE public.ordini SET verificato_conferma = false, verificato_conferma_at = NULL
      WHERE id = f.ordine_id AND user_id IN (v_tit, v_owner) AND verificato_conferma;
  END IF;
  UPDATE public.agente_email_fonti
    SET chiave = left(chiave, 200) || ':scollegata:' || floor(extract(epoch FROM clock_timestamp()))::bigint,
        ordine_id = NULL, conferma_id = NULL, da_verificare = NULL,
        motivo = motivo || jsonb_build_object('scollegata_da_ordine', f.ordine_id, 'scollegata_at', now())
    WHERE id = f.id;
  RETURN 'scollegata';
END $$;
REVOKE ALL ON FUNCTION public.agente_email_scollega_conferma(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agente_email_scollega_conferma(text, text) TO anon, authenticated;

-- agente_email_sposta_documento: il PDF arrivato per email e già archiviato sulla
-- mandante (conferma "da abbinare") si sposta sull'ordine scelto, così compare in
-- Ordini → Documenti azienda. Solo documenti creati dall'agente (tag 'da-email').
-- Esiti: 'spostato' | 'gia_sull_ordine' | 'assente'.
CREATE OR REPLACE FUNCTION public.agente_email_sposta_documento(p_token text, p_documento uuid, p_ordine uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_tit uuid; v_owner uuid; v_entita text; v_entita_id uuid;
BEGIN
  v_tit := public.agente_email_titolare(p_token);
  v_owner := public.agency_data_owner(v_tit);
  IF NOT EXISTS (SELECT 1 FROM public.ordini WHERE id = p_ordine AND user_id IN (v_tit, v_owner) AND deleted_at IS NULL) THEN
    RETURN 'assente';
  END IF;
  SELECT entita::text, entita_id INTO v_entita, v_entita_id FROM public.documenti
    WHERE id = p_documento AND user_id IN (v_tit, v_owner) AND deleted_at IS NULL AND 'da-email' = ANY(coalesce(tags, '{}'));
  IF NOT FOUND THEN RETURN 'assente'; END IF;
  IF v_entita = 'ordine' AND v_entita_id = p_ordine THEN RETURN 'gia_sull_ordine'; END IF;
  UPDATE public.documenti SET entita = 'ordine', entita_id = p_ordine, association_status = 'manual',
      stato_elaborazione = CASE WHEN stato_elaborazione = 'da_verificare' THEN 'archiviato' ELSE stato_elaborazione END
    WHERE id = p_documento;
  RETURN 'spostato';
END $$;
REVOKE ALL ON FUNCTION public.agente_email_sposta_documento(text, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agente_email_sposta_documento(text, uuid, uuid) TO anon, authenticated;
