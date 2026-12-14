-- 0056 · Modifica ordine: salvataggio atomico, idempotente e senza sovrascritture
--
-- Cosa fa (solo aggiunte, nessun dato esistente modificato):
--   1. public.ordini_modifiche: registro delle operazioni di modifica. Ogni
--      salvataggio ha un ID nato nel modulo; un doppio tocco o un nuovo
--      tentativo dopo una risposta persa ritrova l'operazione già fatta e non
--      riscrive nulla.
--   2. public.salva_modifica_ordine(...): in un'unica transazione rimuove le
--      righe tolte esplicitamente, aggiorna solo le righe cambiate, inserisce
--      le nuove (con confezione e accisa registrate alla vendita) e aggiorna la
--      testata. Se intanto un collega ha salvato l'ordine (versione diversa)
--      non scrive nulla e risponde "conflitto". Totale e pezzi vuoti = restano
--      quelli registrati. Restituisce le fonti email collegate all'ordine che
--      indicano un altro cliente o un'altra azienda, da far verificare.
--   La funzione è SECURITY INVOKER: valgono le stesse regole di accesso (RLS)
--   delle scritture dirette fatte finora dall'app.
--
-- Ripristino (annulla la migrazione, nessun ordine viene toccato):
--   DROP FUNCTION IF EXISTS public.salva_modifica_ordine(uuid, uuid, integer, jsonb, jsonb, jsonb, uuid[]);
--   DROP TABLE IF EXISTS public.ordini_modifiche;

CREATE TABLE IF NOT EXISTS public.ordini_modifiche (
  op_id uuid PRIMARY KEY,
  ordine_id uuid NOT NULL REFERENCES public.ordini(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  versione_prima integer,
  versione_dopo integer,
  righe_aggiornate integer NOT NULL DEFAULT 0,
  righe_nuove integer NOT NULL DEFAULT 0,
  righe_rimosse integer NOT NULL DEFAULT 0,
  cliente_prima uuid,
  cliente_dopo uuid,
  azienda_prima uuid,
  azienda_dopo uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ordini_modifiche_ordine_idx ON public.ordini_modifiche (ordine_id, created_at DESC);

GRANT SELECT, INSERT ON public.ordini_modifiche TO authenticated;
GRANT ALL ON public.ordini_modifiche TO service_role;
ALTER TABLE public.ordini_modifiche ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Agency order edits read" ON public.ordini_modifiche;
CREATE POLICY "Agency order edits read" ON public.ordini_modifiche
  FOR SELECT TO authenticated USING (public.is_agency_member(auth.uid()) OR user_id = auth.uid());
DROP POLICY IF EXISTS "Agency order edits insert" ON public.ordini_modifiche;
CREATE POLICY "Agency order edits insert" ON public.ordini_modifiche
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.salva_modifica_ordine(
  p_operazione uuid,
  p_ordine_id uuid,
  p_versione_attesa integer,
  p_testata jsonb,
  p_righe_aggiornate jsonb DEFAULT '[]'::jsonb,
  p_righe_nuove jsonb DEFAULT '[]'::jsonb,
  p_righe_rimosse uuid[] DEFAULT '{}'::uuid[]
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  v_fatto public.ordini_modifiche%ROWTYPE;
  v_ord public.ordini%ROWTYPE;
  v_nuovo public.ordini%ROWTYPE;
  r jsonb;
  v_n integer;
  v_agg integer := 0;
  v_ins integer := 0;
  v_rim integer := 0;
  v_conflitti jsonb;
BEGIN
  IF p_operazione IS NULL OR p_ordine_id IS NULL THEN
    RAISE EXCEPTION 'parametri_mancanti' USING ERRCODE = '22023';
  END IF;

  -- Stessa operazione già salvata (doppio tocco, risposta persa): nulla da rifare.
  SELECT * INTO v_fatto FROM public.ordini_modifiche WHERE op_id = p_operazione;
  IF FOUND THEN
    RETURN jsonb_build_object('esito', 'gia_salvato', 'versione', v_fatto.versione_dopo);
  END IF;

  SELECT * INTO v_ord FROM public.ordini WHERE id = p_ordine_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ordine_non_trovato' USING ERRCODE = 'P0002';
  END IF;

  -- Un collega ha salvato nel frattempo: non sovrascrivere il suo lavoro.
  IF p_versione_attesa IS NOT NULL AND v_ord.version IS DISTINCT FROM p_versione_attesa THEN
    RETURN jsonb_build_object('esito', 'conflitto', 'versione', v_ord.version,
      'updated_at', v_ord.updated_at, 'updated_by', v_ord.updated_by);
  END IF;

  IF coalesce(array_length(p_righe_rimosse, 1), 0) > 0 THEN
    DELETE FROM public.ordini_righe WHERE ordine_id = p_ordine_id AND id = ANY (p_righe_rimosse);
    GET DIAGNOSTICS v_rim = ROW_COUNT;
  END IF;

  FOR r IN SELECT * FROM jsonb_array_elements(coalesce(p_righe_aggiornate, '[]'::jsonb)) LOOP
    UPDATE public.ordini_righe SET
      quantita_pezzi = (r->>'quantita_pezzi')::integer,
      quantita_cartoni = (r->>'quantita_cartoni')::integer,
      prezzo_unitario = (r->>'prezzo_unitario')::numeric,
      sc1 = coalesce((r->>'sc1')::numeric, 0),
      sc2 = coalesce((r->>'sc2')::numeric, 0),
      sc3 = coalesce((r->>'sc3')::numeric, 0)
    WHERE id = (r->>'id')::uuid AND ordine_id = p_ordine_id;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'riga_non_trovata' USING ERRCODE = 'P0002';
    END IF;
    v_agg := v_agg + 1;
  END LOOP;

  INSERT INTO public.ordini_righe (id, ordine_id, prodotto_id, user_id, quantita_pezzi, quantita_cartoni,
    pezzi_per_cartone, prezzo_unitario, sc1, sc2, sc3, is_omaggio, accisa_pezzo)
  SELECT (x->>'id')::uuid, p_ordine_id, (x->>'prodotto_id')::uuid, auth.uid(),
    coalesce((x->>'quantita_pezzi')::integer, 0), coalesce((x->>'quantita_cartoni')::integer, 0),
    nullif((x->>'pezzi_per_cartone')::integer, 0), coalesce((x->>'prezzo_unitario')::numeric, 0),
    coalesce((x->>'sc1')::numeric, 0), coalesce((x->>'sc2')::numeric, 0), coalesce((x->>'sc3')::numeric, 0),
    coalesce((x->>'is_omaggio')::boolean, false), nullif(x->>'accisa_pezzo', '')::numeric
  FROM jsonb_array_elements(coalesce(p_righe_nuove, '[]'::jsonb)) x
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_ins = ROW_COUNT;

  UPDATE public.ordini SET
    cliente_id = coalesce(nullif(p_testata->>'cliente_id', '')::uuid, cliente_id),
    azienda_id = coalesce(nullif(p_testata->>'azienda_id', '')::uuid, azienda_id),
    data_ordine = coalesce(nullif(p_testata->>'data_ordine', '')::date, data_ordine),
    tipo_pagamento = coalesce(nullif(p_testata->>'tipo_pagamento', ''), tipo_pagamento),
    note = CASE WHEN p_testata ? 'note' THEN nullif(p_testata->>'note', '') ELSE note END,
    sconto = coalesce((p_testata->>'sconto')::numeric, sconto),
    sconto_merce = coalesce((p_testata->>'sconto_merce')::numeric, sconto_merce),
    totale = coalesce((p_testata->>'totale')::numeric, totale),
    prodotti = coalesce((p_testata->>'prodotti')::integer, prodotti)
  WHERE id = p_ordine_id
  RETURNING * INTO v_nuovo;

  -- Fonti email dell'ordine che indicano un altro cliente/azienda: da verificare, non riscritte.
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'cliente_id', f.cliente_id, 'azienda_id', f.azienda_id)), '[]'::jsonb)
    INTO v_conflitti
  FROM public.agente_email_fonti f
  WHERE f.ordine_id = p_ordine_id
    AND ((f.cliente_id IS NOT NULL AND f.cliente_id IS DISTINCT FROM v_nuovo.cliente_id)
      OR (f.azienda_id IS NOT NULL AND f.azienda_id IS DISTINCT FROM v_nuovo.azienda_id));

  INSERT INTO public.ordini_modifiche (op_id, ordine_id, versione_prima, versione_dopo, righe_aggiornate, righe_nuove,
    righe_rimosse, cliente_prima, cliente_dopo, azienda_prima, azienda_dopo)
  VALUES (p_operazione, p_ordine_id, v_ord.version, v_nuovo.version, v_agg, v_ins, v_rim,
    v_ord.cliente_id, v_nuovo.cliente_id, v_ord.azienda_id, v_nuovo.azienda_id);

  RETURN jsonb_build_object('esito', 'salvato', 'versione', v_nuovo.version, 'righe_aggiornate', v_agg,
    'righe_nuove', v_ins, 'righe_rimosse', v_rim, 'fonti_da_verificare', v_conflitti);
END $$;

REVOKE ALL ON FUNCTION public.salva_modifica_ordine(uuid, uuid, integer, jsonb, jsonb, jsonb, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salva_modifica_ordine(uuid, uuid, integer, jsonb, jsonb, jsonb, uuid[]) TO authenticated, service_role;
