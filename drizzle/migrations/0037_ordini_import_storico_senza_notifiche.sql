-- Ordini importati dallo storico (richiesto dall'agente il 03/12/2026 per i
-- 185 ordini Zuegg 2026): niente notifica push "Inserito ordine" per ciascuno.
-- Si riconoscono dalla nota che inizia con "[Import storico]"; per tutti gli
-- altri ordini la regola resta identica a prima (migrazione 0025).
-- Nessun dato viene modificato.

CREATE OR REPLACE FUNCTION public.ordine_notificabile(p_status text, p_deleted_at timestamptz, p_note text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT p_deleted_at IS NULL
    AND coalesce(p_status, '') NOT IN ('annullato','stand_by','bozza','draft','da_confermare')
    AND coalesce(btrim(p_note), '') <> 'Storico 2025 ricostruito'
    AND coalesce(p_note, '') NOT LIKE '[Import storico]%'
$$;

-- Serve all'app per sapere che questa migrazione è applicata prima di importare.
CREATE OR REPLACE FUNCTION public.import_storico_ordini_pronto()
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT NOT public.ordine_notificabile('completato', NULL, '[Import storico] prova')
$$;

REVOKE ALL ON FUNCTION public.import_storico_ordini_pronto() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_storico_ordini_pronto() TO authenticated;
