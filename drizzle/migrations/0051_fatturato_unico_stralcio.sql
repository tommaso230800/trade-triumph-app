-- The content of this migration cannot be applied: CREATE OR REPLACE VIEW public.ordini_contabili cannot add ordini.righe_stralcio before the new view column data_rif; replaced by the following corrected migration.
-- -- 0051 — Fatturato con una sola regola + Stralcio sulle righe ordine (8 dicembre 2026)
-- --
-- -- Solo aggiunte: nessun ordine, riga o importo viene creato, modificato o
-- -- cancellato. L'unico ricalcolo riguarda i campi derivati clienti.fatturato e
-- -- clienti.ordini_count (cache del trigger), che smettono di contare gli ordini
-- -- nel cestino.

-- -- 1. Ordini che entrano negli aggregati economici: UNICA definizione.
-- --    Stessa regola di src/lib/metricsEngine.ts (isCounted) e delle funzioni
-- --    di Statistiche prodotti (0021): fuori cestino, annullati e stand-by.
-- CREATE OR REPLACE VIEW public.ordini_contabili
-- WITH (security_invoker = true) AS
-- SELECT o.*,
--        COALESCE(o.data_ordine, o.data_conferma, o.created_at::date) AS data_rif
-- FROM public.ordini o
-- WHERE o.deleted_at IS NULL
--   AND o.status NOT IN ('annullato', 'stand_by');

-- GRANT SELECT ON public.ordini_contabili TO authenticated;

-- -- 2. Cache fatturato/ordini del cliente: ora esclude anche il cestino.
-- CREATE OR REPLACE FUNCTION public.update_cliente_stats()
--  RETURNS trigger
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public'
-- AS $function$
-- DECLARE
--   old_cliente_id uuid;
--   new_cliente_id uuid;
-- BEGIN
--   IF TG_OP = 'DELETE' THEN
--     old_cliente_id := OLD.cliente_id;
--     new_cliente_id := NULL;
--   ELSIF TG_OP = 'INSERT' THEN
--     old_cliente_id := NULL;
--     new_cliente_id := NEW.cliente_id;
--   ELSE
--     old_cliente_id := OLD.cliente_id;
--     new_cliente_id := NEW.cliente_id;
--   END IF;

--   IF old_cliente_id IS NOT NULL THEN
--     UPDATE public.clienti SET
--       fatturato = COALESCE((SELECT SUM(totale) FROM public.ordini
--         WHERE cliente_id = old_cliente_id AND deleted_at IS NULL AND status NOT IN ('annullato','stand_by')), 0),
--       ordini_count = COALESCE((SELECT COUNT(*) FROM public.ordini
--         WHERE cliente_id = old_cliente_id AND deleted_at IS NULL AND status NOT IN ('annullato','stand_by')), 0)
--     WHERE id = old_cliente_id;
--   END IF;

--   IF new_cliente_id IS NOT NULL AND (old_cliente_id IS NULL OR new_cliente_id != old_cliente_id) THEN
--     UPDATE public.clienti SET
--       fatturato = COALESCE((SELECT SUM(totale) FROM public.ordini
--         WHERE cliente_id = new_cliente_id AND deleted_at IS NULL AND status NOT IN ('annullato','stand_by')), 0),
--       ordini_count = COALESCE((SELECT COUNT(*) FROM public.ordini
--         WHERE cliente_id = new_cliente_id AND deleted_at IS NULL AND status NOT IN ('annullato','stand_by')), 0)
--     WHERE id = new_cliente_id;
--   END IF;

--   IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
-- END;
-- $function$;

-- REVOKE EXECUTE ON FUNCTION public.update_cliente_stats() FROM PUBLIC, anon, authenticated;

-- -- Riallinea la cache una volta sola (solo i due campi derivati).
-- UPDATE public.clienti c SET
--   fatturato = COALESCE((SELECT SUM(o.totale) FROM public.ordini o
--     WHERE o.cliente_id = c.id AND o.deleted_at IS NULL AND o.status NOT IN ('annullato','stand_by')), 0),
--   ordini_count = COALESCE((SELECT COUNT(*) FROM public.ordini o
--     WHERE o.cliente_id = c.id AND o.deleted_at IS NULL AND o.status NOT IN ('annullato','stand_by')), 0);

-- -- 3. Stralcio: prodotti di un ordine già inviato che l'azienda spedirà dopo.
-- --    Non cambia importi, fatturato né provvigioni: è solo un segnale operativo.
-- ALTER TABLE public.ordini_righe
--   ADD COLUMN IF NOT EXISTS stralcio boolean NOT NULL DEFAULT false,
--   ADD COLUMN IF NOT EXISTS stralcio_dal date,
--   ADD COLUMN IF NOT EXISTS stralcio_note text;

-- ALTER TABLE public.ordini
--   ADD COLUMN IF NOT EXISTS righe_stralcio integer NOT NULL DEFAULT 0;

-- CREATE INDEX IF NOT EXISTS ordini_righe_stralcio_idx ON public.ordini_righe (ordine_id) WHERE stralcio;

-- -- Il contatore sull'ordine serve all'elenco Ordini (card arancio) senza
-- -- scaricare tutte le righe. Lo tiene allineato il database.
-- -- Aggiorna solo righe_stralcio: non tocca version, updated_at né altri campi.
-- CREATE OR REPLACE FUNCTION public.aggiorna_righe_stralcio()
--  RETURNS trigger
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public'
-- AS $function$
-- DECLARE
--   v_ordine uuid := COALESCE(NEW.ordine_id, OLD.ordine_id);
-- BEGIN
--   UPDATE public.ordini o
--      SET righe_stralcio = (SELECT COUNT(*) FROM public.ordini_righe r WHERE r.ordine_id = v_ordine AND r.stralcio)
--    WHERE o.id = v_ordine
--      AND o.righe_stralcio IS DISTINCT FROM (SELECT COUNT(*) FROM public.ordini_righe r WHERE r.ordine_id = v_ordine AND r.stralcio);
--   IF TG_OP = 'UPDATE' AND OLD.ordine_id IS DISTINCT FROM NEW.ordine_id THEN
--     UPDATE public.ordini o
--        SET righe_stralcio = (SELECT COUNT(*) FROM public.ordini_righe r WHERE r.ordine_id = OLD.ordine_id AND r.stralcio)
--      WHERE o.id = OLD.ordine_id;
--   END IF;
--   IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
-- END;
-- $function$;

-- REVOKE EXECUTE ON FUNCTION public.aggiorna_righe_stralcio() FROM PUBLIC, anon, authenticated;

-- DROP TRIGGER IF EXISTS trigger_righe_stralcio ON public.ordini_righe;
-- CREATE TRIGGER trigger_righe_stralcio
-- AFTER INSERT OR DELETE OR UPDATE OF stralcio, ordine_id ON public.ordini_righe
-- FOR EACH ROW EXECUTE FUNCTION public.aggiorna_righe_stralcio();
