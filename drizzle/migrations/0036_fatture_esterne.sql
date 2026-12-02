-- Fatture storiche fornite dalle aziende (es. elenco fatture Zuegg FH pagate).
-- NON sono ordini: nessuna riga in ordini/ordini_righe, quindi nessun invio
-- d'ordine, nessuna notifica commerciale, nessuna riga prodotto fittizia.
-- Ogni fattura conta nel mese della sua data di emissione.

-- 1. Registro degli import (perimetro e scelte fatte in revisione)
CREATE TABLE IF NOT EXISTS public.import_fatture_esterne (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  azienda_id uuid NOT NULL REFERENCES public.aziende(id) ON DELETE CASCADE,
  periodo_dal date NOT NULL,
  periodo_al date NOT NULL,
  -- true: le fatture sostituiscono gli ordini dell'app dello stesso cliente
  -- nel perimetro (gli ordini restano salvati ma non si contano due volte)
  sostituisce_ordini boolean NOT NULL DEFAULT true,
  fonte text NOT NULL DEFAULT 'tabella',
  nome_file text,
  fatture_count integer NOT NULL DEFAULT 0,
  totale numeric(14,2) NOT NULL DEFAULT 0,
  riepilogo jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT import_fatture_esterne_periodo_check CHECK (periodo_al >= periodo_dal),
  CONSTRAINT import_fatture_esterne_unico UNIQUE (azienda_id, periodo_dal, periodo_al)
);

-- 2. Fatture datate: una riga per documento, chiave azienda + tipo + numero
CREATE TABLE IF NOT EXISTS public.fatture_esterne (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  azienda_id uuid NOT NULL REFERENCES public.aziende(id) ON DELETE CASCADE,
  cliente_id uuid NOT NULL REFERENCES public.clienti(id) ON DELETE CASCADE,
  import_id uuid REFERENCES public.import_fatture_esterne(id) ON DELETE SET NULL,
  tipo_documento text NOT NULL DEFAULT 'fattura',
  codice_documento text,
  numero text NOT NULL,
  data_documento date NOT NULL,
  importo numeric(14,2) NOT NULL,
  scadenza date,
  pagamento text,
  stato text,
  nome_cliente_documento text,
  note text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fatture_esterne_numero_check CHECK (length(btrim(numero)) > 0),
  CONSTRAINT fatture_esterne_unica UNIQUE (azienda_id, tipo_documento, numero)
);

COMMENT ON TABLE public.fatture_esterne IS 'Fatture storiche dell''azienda per cliente (data di emissione = competenza). Non sono ordini.';

CREATE INDEX IF NOT EXISTS fatture_esterne_data_idx ON public.fatture_esterne (azienda_id, data_documento);
CREATE INDEX IF NOT EXISTS fatture_esterne_cliente_idx ON public.fatture_esterne (cliente_id, data_documento);

-- 3. Progressivi: stato e tracciabilità della sostituzione con le fatture
ALTER TABLE public.statistiche_esterne ADD COLUMN IF NOT EXISTS stato text NOT NULL DEFAULT 'attiva';
ALTER TABLE public.statistiche_esterne ADD COLUMN IF NOT EXISTS sostituita_da_import uuid REFERENCES public.import_fatture_esterne(id) ON DELETE SET NULL;
ALTER TABLE public.statistiche_esterne ADD COLUMN IF NOT EXISTS sostituita_il timestamptz;
ALTER TABLE public.statistiche_esterne ADD COLUMN IF NOT EXISTS nota_sostituzione text;
DO $$ BEGIN
  ALTER TABLE public.statistiche_esterne ADD CONSTRAINT statistiche_esterne_stato_check CHECK (stato IN ('attiva', 'sostituita'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 4. Spazio dati condiviso dell'agenzia, come statistiche_esterne
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['import_fatture_esterne', 'fatture_esterne'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS aaa_agency_data_owner ON public.%I', t);
    EXECUTE format('CREATE TRIGGER aaa_agency_data_owner BEFORE INSERT OR UPDATE OF user_id ON public.%I FOR EACH ROW EXECUTE FUNCTION public.agency_assign_data_owner()', t);
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', t || '_updated_at', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column()', t || '_updated_at', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "Agency shared all" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Agency shared all" ON public.%I FOR ALL TO authenticated USING (public.is_agency_member(auth.uid()) AND public.is_agency_member(user_id)) WITH CHECK (public.is_agency_member(auth.uid()) AND public.is_agency_member(user_id))', t);
    EXECUTE format('DROP POLICY IF EXISTS "Own rows all" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Own rows all" ON public.%I FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())', t);
  END LOOP;
END $$;

-- 5. Salvataggio di un import in una sola transazione: registro, fatture
--    (aggiornate se già presenti: stessa chiave azienda+tipo+numero) e
--    progressivi sostituiti scelti in revisione. Gira con i permessi
--    dell'utente (RLS invariata). Non tocca ordini né righe ordine.
CREATE OR REPLACE FUNCTION public.importa_fatture_esterne(
  p_import jsonb,
  p_fatture jsonb,
  p_progressivi_sostituiti uuid[] DEFAULT '{}',
  p_nota text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_azienda uuid := (p_import->>'azienda_id')::uuid;
  v_import uuid;
  v_prima integer;
  v_dopo integer;
  v_sostituiti integer;
BEGIN
  IF v_azienda IS NULL THEN RAISE EXCEPTION 'Azienda mancante'; END IF;
  IF jsonb_typeof(p_fatture) <> 'array' OR jsonb_array_length(p_fatture) = 0 THEN RAISE EXCEPTION 'Nessuna fattura da salvare'; END IF;

  INSERT INTO public.import_fatture_esterne (azienda_id, periodo_dal, periodo_al, sostituisce_ordini, fonte, nome_file, fatture_count, riepilogo)
  VALUES (v_azienda, (p_import->>'periodo_dal')::date, (p_import->>'periodo_al')::date,
          COALESCE((p_import->>'sostituisce_ordini')::boolean, true), COALESCE(p_import->>'fonte', 'tabella'),
          p_import->>'nome_file', jsonb_array_length(p_fatture), COALESCE(p_import->'riepilogo', '{}'::jsonb))
  ON CONFLICT (azienda_id, periodo_dal, periodo_al) DO UPDATE SET
    sostituisce_ordini = EXCLUDED.sostituisce_ordini, fonte = EXCLUDED.fonte, nome_file = EXCLUDED.nome_file,
    fatture_count = EXCLUDED.fatture_count, riepilogo = EXCLUDED.riepilogo, updated_at = now()
  RETURNING id INTO v_import;

  SELECT count(*) INTO v_prima FROM public.fatture_esterne WHERE azienda_id = v_azienda;

  INSERT INTO public.fatture_esterne (azienda_id, cliente_id, import_id, tipo_documento, codice_documento, numero,
    data_documento, importo, scadenza, pagamento, stato, nome_cliente_documento, note)
  SELECT v_azienda, (x->>'cliente_id')::uuid, v_import, COALESCE(NULLIF(x->>'tipo_documento', ''), 'fattura'),
    NULLIF(x->>'codice_documento', ''), btrim(x->>'numero'), (x->>'data_documento')::date, (x->>'importo')::numeric(14,2),
    NULLIF(x->>'scadenza', '')::date, NULLIF(x->>'pagamento', ''), NULLIF(x->>'stato', ''), NULLIF(x->>'nome_cliente_documento', ''), NULLIF(x->>'note', '')
  FROM jsonb_array_elements(p_fatture) AS x
  ON CONFLICT (azienda_id, tipo_documento, numero) DO UPDATE SET
    cliente_id = EXCLUDED.cliente_id, import_id = EXCLUDED.import_id, codice_documento = EXCLUDED.codice_documento,
    data_documento = EXCLUDED.data_documento, importo = EXCLUDED.importo, scadenza = EXCLUDED.scadenza,
    pagamento = EXCLUDED.pagamento, stato = EXCLUDED.stato, nome_cliente_documento = EXCLUDED.nome_cliente_documento,
    note = EXCLUDED.note, updated_at = now();

  SELECT count(*) INTO v_dopo FROM public.fatture_esterne WHERE azienda_id = v_azienda;
  UPDATE public.import_fatture_esterne
    SET totale = (SELECT COALESCE(sum(importo), 0) FROM public.fatture_esterne WHERE import_id = v_import)
    WHERE id = v_import;

  UPDATE public.statistiche_esterne
    SET stato = 'sostituita', sostituita_da_import = v_import, sostituita_il = now(), nota_sostituzione = p_nota
    WHERE id = ANY(COALESCE(p_progressivi_sostituiti, '{}')) AND azienda_id = v_azienda;
  GET DIAGNOSTICS v_sostituiti = ROW_COUNT;

  RETURN jsonb_build_object('import_id', v_import, 'fatture_prima', v_prima, 'fatture_dopo', v_dopo,
    'fatture_nuove', v_dopo - v_prima, 'fatture_inviate', jsonb_array_length(p_fatture), 'progressivi_sostituiti', v_sostituiti);
END $$;

-- 6. Annulla un import: toglie le sue fatture e riattiva i progressivi che
--    aveva sostituito. Tutto torna come prima dell'import.
CREATE OR REPLACE FUNCTION public.annulla_import_fatture_esterne(p_import uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE v_fatture integer; v_progressivi integer;
BEGIN
  UPDATE public.statistiche_esterne
    SET stato = 'attiva', sostituita_da_import = NULL, sostituita_il = NULL, nota_sostituzione = NULL
    WHERE sostituita_da_import = p_import;
  GET DIAGNOSTICS v_progressivi = ROW_COUNT;
  DELETE FROM public.fatture_esterne WHERE import_id = p_import;
  GET DIAGNOSTICS v_fatture = ROW_COUNT;
  DELETE FROM public.import_fatture_esterne WHERE id = p_import;
  RETURN jsonb_build_object('fatture_rimosse', v_fatture, 'progressivi_riattivati', v_progressivi);
END $$;

REVOKE ALL ON FUNCTION public.importa_fatture_esterne(jsonb, jsonb, uuid[], text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.annulla_import_fatture_esterne(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.importa_fatture_esterne(jsonb, jsonb, uuid[], text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.annulla_import_fatture_esterne(uuid) TO authenticated;
