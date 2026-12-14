-- 0057 · OneDrive scollegato dall'app (dati e file conservati)
--
-- L'app non usa più OneDrive. Questa migrazione ferma ogni lavoro lato server
-- SENZA cancellare nulla:
--   1. public.onedrive_dismissione: copia di ciò che viene fermato (pianificazioni
--      pg_cron, stato della sincronizzazione, operazioni in coda), per poter
--      tornare indietro.
--   2. Toglie le pianificazioni pg_cron che chiamano la funzione onedrive-sync
--      (se pg_cron è installato e ne esistono).
--   3. Sospende la sincronizzazione (onedrive_sync_state.stato = 'sospesa'): la
--      funzione, se ancora pubblicata e chiamata, risponde senza contattare
--      Microsoft.
--   4. Le operazioni in coda (pending/error/conflict) passano a 'annullata_dismissione'
--      e non vengono più ritentate.
-- Restano intatti: tabelle documenti (anche i riferimenti onedrive://), indice e
-- registro OneDrive, chiavi del worker, file su OneDrive, collegamento Microsoft
-- (condiviso con la posta: non viene revocato).
--
-- Ripristino (rimette com'era prima):
--   UPDATE public.onedrive_sync_state s SET stato = d.valore->>'stato'
--     FROM public.onedrive_dismissione d WHERE d.tipo = 'stato' AND d.rif = s.user_id::text;
--   UPDATE public.onedrive_jobs j SET status = d.valore->>'status'
--     FROM public.onedrive_dismissione d WHERE d.tipo = 'job' AND d.rif = j.id::text;
--   SELECT cron.schedule(d.valore->>'jobname', d.valore->>'schedule', d.valore->>'command')
--     FROM public.onedrive_dismissione d WHERE d.tipo = 'cron';
--   DROP TABLE public.onedrive_dismissione;

CREATE TABLE IF NOT EXISTS public.onedrive_dismissione (
  id bigserial PRIMARY KEY,
  tipo text NOT NULL CHECK (tipo IN ('cron', 'stato', 'job')),
  rif text NOT NULL,
  valore jsonb NOT NULL,
  creato_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tipo, rif)
);
ALTER TABLE public.onedrive_dismissione ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.onedrive_dismissione TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.onedrive_dismissione_id_seq TO service_role;

-- 1-2. Pianificazioni pg_cron verso onedrive-sync (create fuori dalle migrazioni).
-- Lettura indipendente dalle colonne della versione di pg_cron installata.
DO $$
DECLARE r record;
BEGIN
  IF to_regclass('cron.job') IS NULL THEN RETURN; END IF;
  FOR r IN EXECUTE $q$SELECT to_jsonb(j) AS v FROM cron.job j$q$ LOOP
    CONTINUE WHEN coalesce(r.v->>'command', '') NOT ILIKE '%onedrive%';
    INSERT INTO public.onedrive_dismissione (tipo, rif, valore)
      VALUES ('cron', r.v->>'jobid', jsonb_build_object('jobname', coalesce(r.v->>'jobname', 'onedrive-' || (r.v->>'jobid')),
              'schedule', r.v->>'schedule', 'command', r.v->>'command'))
      ON CONFLICT (tipo, rif) DO NOTHING;
    BEGIN
      EXECUTE 'SELECT cron.unschedule($1::bigint)' USING (r.v->>'jobid')::bigint;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'Pianificazione OneDrive % non tolta: %', r.v->>'jobid', SQLERRM;
    END;
  END LOOP;
END $$;

-- 3. Sincronizzazione sospesa.
DO $$
BEGIN
  IF to_regclass('public.onedrive_sync_state') IS NULL THEN RETURN; END IF;
  INSERT INTO public.onedrive_dismissione (tipo, rif, valore)
    SELECT 'stato', user_id::text, jsonb_build_object('stato', stato) FROM public.onedrive_sync_state
    WHERE stato <> 'sospesa'
    ON CONFLICT (tipo, rif) DO NOTHING;
  UPDATE public.onedrive_sync_state SET stato = 'sospesa', lease_until = NULL WHERE stato <> 'sospesa';
END $$;

-- 4. Coda operazioni ferma.
DO $$
BEGIN
  IF to_regclass('public.onedrive_jobs') IS NULL THEN RETURN; END IF;
  INSERT INTO public.onedrive_dismissione (tipo, rif, valore)
    SELECT 'job', id::text, jsonb_build_object('status', status) FROM public.onedrive_jobs
    WHERE status IN ('pending', 'error', 'conflict', 'running')
    ON CONFLICT (tipo, rif) DO NOTHING;
  UPDATE public.onedrive_jobs SET status = 'annullata_dismissione'
    WHERE status IN ('pending', 'error', 'conflict', 'running');
END $$;
