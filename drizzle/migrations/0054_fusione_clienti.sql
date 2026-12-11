-- 0054 · Fusione sicura di due anagrafiche cliente (caso DUECI)
--
-- Cosa fa:
--   1. Registro public.clienti_fusioni: ogni fusione (o tentativo) con
--      riepilogo prima/dopo, copia delle due anagrafiche, elenco esatto dei
--      record spostati e delle righe rimosse perché doppie. Serve per
--      verificare e per annullare.
--   2. public.riepilogo_cliente(id): conteggi di tutti i record collegati,
--      ordini e importi per anno e mandante, statistiche esterne.
--   3. public.unisci_clienti(tenere, unire, esegui): anteprima (esegui=false)
--      oppure fusione in un'unica transazione, con blocco contro modifiche
--      concorrenti, controllo P.IVA, verifica dei totali e dei riferimenti
--      residui prima di confermare. Una seconda esecuzione riconosce la
--      fusione già fatta e non tocca nulla.
--   4. public.annulla_fusione_clienti(id): rimette tutto com'era.
--   5. Fusione automatica DUECI ("DUE CI" / "2C"), solo se esistono
--      esattamente due anagrafiche compatibili. In ogni altro caso scrive
--      nel registro cosa ha trovato e non modifica dati.
--
-- Non cambia importi, provvigioni, date o ID dei documenti: sposta soltanto
-- il collegamento al cliente. Le provvigioni salvate sugli ordini spostati
-- vengono ripristinate identiche dopo lo spostamento.

-- 1. Registro ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.clienti_fusioni (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_tenuto uuid,
  cliente_unito uuid,
  stato text NOT NULL CHECK (stato IN ('completata','conflitto','annullata','nessun_doppione','errore')),
  origine text NOT NULL DEFAULT 'manuale',
  nome_tenuto text,
  nome_unito text,
  eseguita_at timestamptz NOT NULL DEFAULT now(),
  eseguita_da uuid,
  annullata_at timestamptz,
  annullata_da uuid,
  prima jsonb,
  dopo jsonb,
  backup jsonb,
  spostamenti jsonb NOT NULL DEFAULT '[]'::jsonb,
  rimossi jsonb NOT NULL DEFAULT '[]'::jsonb,
  note text
);
CREATE INDEX IF NOT EXISTS clienti_fusioni_coppia_idx ON public.clienti_fusioni (cliente_tenuto, cliente_unito);
CREATE INDEX IF NOT EXISTS clienti_fusioni_data_idx ON public.clienti_fusioni (eseguita_at DESC);

ALTER TABLE public.clienti_fusioni ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Agency members read fusioni" ON public.clienti_fusioni;
CREATE POLICY "Agency members read fusioni" ON public.clienti_fusioni
  FOR SELECT TO authenticated USING (public.is_agency_member(auth.uid()));
GRANT SELECT ON public.clienti_fusioni TO authenticated;
GRANT ALL ON public.clienti_fusioni TO service_role;

-- La chat cliente blocca il cambio di cliente_id quando la modifica arriva da
-- un utente: durante una fusione lo spostamento deve invece passare.
CREATE OR REPLACE FUNCTION public.chat_cliente_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL THEN
      NEW.user_id := auth.uid();
    END IF;
  ELSE
    NEW.updated_at := now();
    IF auth.uid() IS NOT NULL THEN
      NEW.user_id := OLD.user_id;
      IF coalesce(current_setting('amg.fusione_clienti', true), '') <> 'on' THEN
        NEW.cliente_id := OLD.cliente_id;
      END IF;
      NEW.ruolo := OLD.ruolo;
      NEW.created_at := OLD.created_at;
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- 2. Colonne che puntano a un cliente ----------------------------------------
-- Chiavi esterne verso clienti(id) + colonne uuid chiamate cliente_id /
-- client_id / customer_id senza vincolo (note, notifiche, bozze...).
CREATE OR REPLACE FUNCTION public.fusione_colonne_cliente()
RETURNS TABLE (tabella text, colonna text, pk text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH cols AS (
    SELECT c.conrelid AS rel, a.attname::text AS col
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND c.confrelid = 'public.clienti'::regclass
      AND array_length(c.conkey, 1) = 1
    UNION
    SELECT a.attrelid, a.attname::text
    FROM pg_attribute a
    JOIN pg_class r ON r.oid = a.attrelid AND r.relkind IN ('r','p')
    WHERE r.relnamespace = 'public'::regnamespace
      AND a.attname IN ('cliente_id','client_id','customer_id')
      AND a.atttypid = 'uuid'::regtype AND NOT a.attisdropped AND a.attnum > 0
  )
  SELECT r.relname::text, cols.col,
    (SELECT pa.attname::text FROM pg_constraint p
       JOIN pg_attribute pa ON pa.attrelid = p.conrelid AND pa.attnum = p.conkey[1]
      WHERE p.conrelid = cols.rel AND p.contype = 'p' AND array_length(p.conkey, 1) = 1)
  FROM cols
  JOIN pg_class r ON r.oid = cols.rel
  WHERE r.relnamespace = 'public'::regnamespace
    AND r.relname NOT IN ('clienti', 'clienti_fusioni')
  -- ordini per ultimi: prima si spostano condizioni e prezzi, poi gli ordini.
  ORDER BY (r.relname = 'ordini'), r.relname, cols.col
$$;
REVOKE ALL ON FUNCTION public.fusione_colonne_cliente() FROM PUBLIC, anon;

-- Ordini e statistiche aggregati per anno e mandante (forma confrontabile).
CREATE OR REPLACE FUNCTION public.fusione_aggregati(p_ids uuid[])
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'ordini', coalesce((
      SELECT jsonb_agg(x ORDER BY x->>'anno', x->>'azienda_id')
      FROM (
        SELECT jsonb_build_object(
          'anno', coalesce(extract(year FROM o.data_ordine)::int::text, 'senza data'),
          'azienda_id', o.azienda_id,
          'azienda', max(a.nome),
          'ordini', count(*),
          'importo', coalesce(sum(o.totale), 0),
          'ordini_contabili', count(*) FILTER (WHERE o.deleted_at IS NULL AND o.status::text NOT IN ('annullato','stand_by')),
          'importo_contabile', coalesce(sum(o.totale) FILTER (WHERE o.deleted_at IS NULL AND o.status::text NOT IN ('annullato','stand_by')), 0),
          'provvigione_prevista', coalesce(sum(o.provvigione_prevista), 0)
        ) AS x
        FROM public.ordini o
        LEFT JOIN public.aziende a ON a.id = o.azienda_id
        WHERE o.cliente_id = ANY (p_ids)
        GROUP BY extract(year FROM o.data_ordine), o.azienda_id
      ) s), '[]'::jsonb),
    'statistiche_esterne', coalesce((
      SELECT jsonb_agg(x ORDER BY x->>'anno', x->>'azienda_id')
      FROM (
        SELECT jsonb_build_object(
          'anno', extract(year FROM se.periodo_al)::int,
          'azienda_id', se.azienda_id,
          'azienda', max(a.nome),
          'righe', count(*),
          'fatturato', coalesce(sum(se.fatturato), 0)
        ) AS x
        FROM public.statistiche_esterne se
        LEFT JOIN public.aziende a ON a.id = se.azienda_id
        WHERE se.cliente_id = ANY (p_ids)
        GROUP BY extract(year FROM se.periodo_al), se.azienda_id
      ) s), '[]'::jsonb)
  )
$$;
REVOKE ALL ON FUNCTION public.fusione_aggregati(uuid[]) FROM PUBLIC, anon;

-- 3. Riepilogo di un cliente ---------------------------------------------------
CREATE OR REPLACE FUNCTION public.riepilogo_cliente(p_cliente uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r record;
  n bigint;
  v_rif jsonb := '{}'::jsonb;
  v_tot bigint := 0;
  v_cli public.clienti;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_agency_member(auth.uid()) THEN
    RAISE EXCEPTION 'Non autorizzato';
  END IF;
  SELECT * INTO v_cli FROM public.clienti WHERE id = p_cliente;
  IF v_cli.id IS NULL THEN RETURN NULL; END IF;
  FOR r IN SELECT * FROM public.fusione_colonne_cliente() LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE %I = $1', r.tabella, r.colonna) INTO n USING p_cliente;
    IF n > 0 THEN
      v_rif := v_rif || jsonb_build_object(r.tabella || '.' || r.colonna, n);
      v_tot := v_tot + n;
    END IF;
  END LOOP;
  RETURN jsonb_build_object(
    'id', v_cli.id,
    'nome', v_cli.nome,
    'insegna', v_cli.azienda,
    'partita_iva', v_cli.partita_iva,
    'citta', v_cli.citta,
    'eliminato', v_cli.deleted_at IS NOT NULL,
    'creato', v_cli.created_at,
    'riferimenti', v_rif,
    'riferimenti_totali', v_tot
  ) || public.fusione_aggregati(ARRAY[p_cliente]);
END $$;
REVOKE ALL ON FUNCTION public.riepilogo_cliente(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.riepilogo_cliente(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fusione_piva_norm(p text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT nullif(regexp_replace(regexp_replace(upper(coalesce(p, '')), '[^0-9A-Z]', '', 'g'), '^IT(?=[0-9]{11}$)', ''), '')
$$;

-- 4. Fusione -----------------------------------------------------------------
-- Tabelle in cui una riga doppia (stesso cliente + stessa chiave) può essere
-- tolta tenendo quella del cliente che resta: sono dati derivati o di
-- appartenenza. Ovunque altrove un doppione ferma la fusione.
CREATE OR REPLACE FUNCTION public.unisci_clienti(
  p_tenere uuid,
  p_unire uuid,
  p_esegui boolean DEFAULT false,
  p_origine text DEFAULT 'manuale'
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  t public.clienti;
  u public.clienti;
  r record;
  v_pk text;
  v_row jsonb;
  v_spost jsonb := '[]'::jsonb;
  v_rimossi jsonb := '[]'::jsonb;
  v_json_orig jsonb := '[]'::jsonb;
  v_prima jsonb;
  v_dopo jsonb;
  v_agg_prima jsonb;
  v_agg_dopo jsonb;
  v_tot_crm_prima numeric;
  v_tot_crm_dopo numeric;
  v_prov jsonb;
  v_note text[] := ARRAY[]::text[];
  v_nota_id uuid;
  v_alias_id uuid;
  v_id uuid;
  v_esistente uuid;
  n bigint;
  v_rimovibili text[] := ARRAY['canvass_clienti','report_clients','reorder_tracking','customer_product_prices'];
BEGIN
  IF v_uid IS NOT NULL AND NOT public.is_agency_member(v_uid) THEN
    RAISE EXCEPTION 'Non autorizzato';
  END IF;
  IF p_tenere IS NULL OR p_unire IS NULL OR p_tenere = p_unire THEN
    RAISE EXCEPTION 'Indica due clienti diversi';
  END IF;

  -- Seconda esecuzione: la fusione c'è già, non si tocca nulla.
  SELECT id INTO v_esistente FROM public.clienti_fusioni
   WHERE cliente_tenuto = p_tenere AND cliente_unito = p_unire AND stato = 'completata'
   ORDER BY eseguita_at DESC LIMIT 1;
  IF v_esistente IS NOT NULL THEN
    RETURN jsonb_build_object('esito', 'gia_fusa', 'fusione_id', v_esistente);
  END IF;

  -- Una fusione alla volta, e nessuno modifica le due anagrafiche nel frattempo.
  PERFORM pg_advisory_xact_lock(hashtext('public.unisci_clienti'));
  PERFORM 1 FROM public.clienti WHERE id IN (p_tenere, p_unire) ORDER BY id FOR UPDATE;
  SELECT * INTO t FROM public.clienti WHERE id = p_tenere;
  SELECT * INTO u FROM public.clienti WHERE id = p_unire;
  IF t.id IS NULL OR u.id IS NULL THEN
    RAISE EXCEPTION 'Cliente non trovato';
  END IF;

  v_prima := jsonb_build_object('tenuto', public.riepilogo_cliente(p_tenere), 'unito', public.riepilogo_cliente(p_unire));

  -- Controlli che fermano la fusione senza modificare nulla.
  IF t.deleted_at IS NOT NULL THEN
    v_note := array_append(v_note, 'Il cliente da tenere è nel cestino: ripristinalo prima di unire.');
  END IF;
  IF t.user_id IS DISTINCT FROM u.user_id THEN
    v_note := array_append(v_note, 'Le due anagrafiche appartengono a spazi di lavoro diversi.');
  END IF;
  IF public.fusione_piva_norm(t.partita_iva) IS NOT NULL AND public.fusione_piva_norm(u.partita_iva) IS NOT NULL
     AND public.fusione_piva_norm(t.partita_iva) <> public.fusione_piva_norm(u.partita_iva) THEN
    v_note := array_append(v_note, format('Partita IVA diversa (%s / %s): possono essere due clienti distinti.', t.partita_iva, u.partita_iva));
  END IF;
  IF cardinality(v_note) > 0 THEN
    IF p_esegui THEN
      INSERT INTO public.clienti_fusioni (cliente_tenuto, cliente_unito, stato, origine, nome_tenuto, nome_unito, eseguita_da, prima, note)
      VALUES (p_tenere, p_unire, 'conflitto', p_origine, t.nome, u.nome, v_uid, v_prima, array_to_string(v_note, ' '))
      RETURNING id INTO v_id;
    END IF;
    RETURN jsonb_build_object('esito', 'conflitto', 'fusione_id', v_id, 'motivi', to_jsonb(v_note), 'prima', v_prima);
  END IF;

  IF NOT p_esegui THEN
    RETURN jsonb_build_object('esito', 'anteprima', 'prima', v_prima,
      'anagrafica', jsonb_build_object('tenuto', to_jsonb(t), 'unito', to_jsonb(u)));
  END IF;

  PERFORM set_config('amg.fusione_clienti', 'on', true);
  v_agg_prima := public.fusione_aggregati(ARRAY[p_tenere, p_unire]);
  SELECT coalesce(sum(totale), 0) INTO v_tot_crm_prima FROM public.ordini;
  -- Provvigioni salvate sugli ordini che si spostano: restano identiche.
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'pp', provvigione_prevista, 'ap', aliquota_prevista, 'ca', condizione_applicata_id)), '[]'::jsonb)
    INTO v_prov FROM public.ordini WHERE cliente_id = p_unire;

  -- Spostamento di ogni riferimento, riga per riga.
  FOR r IN SELECT * FROM public.fusione_colonne_cliente() LOOP
    IF r.pk IS NULL THEN
      EXECUTE format('UPDATE public.%I SET %I = $1 WHERE %I = $2', r.tabella, r.colonna, r.colonna) USING p_tenere, p_unire;
      GET DIAGNOSTICS n = ROW_COUNT;
      IF n > 0 THEN
        v_spost := v_spost || jsonb_build_object('t', r.tabella, 'c', r.colonna, 'pk', NULL, 'n', n);
      END IF;
      CONTINUE;
    END IF;
    FOR v_pk IN EXECUTE format('SELECT %I::text FROM public.%I WHERE %I = $1', r.pk, r.tabella, r.colonna) USING p_unire LOOP
      BEGIN
        EXECUTE format('UPDATE public.%I SET %I = $1 WHERE %I::text = $2', r.tabella, r.colonna, r.pk) USING p_tenere, v_pk;
        v_spost := v_spost || jsonb_build_object('t', r.tabella, 'c', r.colonna, 'pk', r.pk, 'id', v_pk);
      EXCEPTION WHEN unique_violation THEN
        IF NOT (r.tabella = ANY (v_rimovibili)) THEN
          RAISE EXCEPTION 'Doppione non risolvibile in %: la riga % esiste già anche sul cliente da tenere. Nessuna modifica eseguita.', r.tabella, v_pk;
        END IF;
        EXECUTE format('SELECT to_jsonb(x) FROM public.%I x WHERE %I::text = $1', r.tabella, r.pk) INTO v_row USING v_pk;
        EXECUTE format('DELETE FROM public.%I WHERE %I::text = $1', r.tabella, r.pk) USING v_pk;
        v_rimossi := v_rimossi || jsonb_build_object('t', r.tabella, 'pk', r.pk, 'riga', v_row);
      END;
    END LOOP;
  END LOOP;

  UPDATE public.ordini o SET
    provvigione_prevista = (p->>'pp')::numeric,
    aliquota_prevista = (p->>'ap')::numeric,
    condizione_applicata_id = (p->>'ca')::uuid
  FROM jsonb_array_elements(v_prov) p
  WHERE o.id = (p->>'id')::uuid
    AND (o.provvigione_prevista IS DISTINCT FROM (p->>'pp')::numeric
      OR o.aliquota_prevista IS DISTINCT FROM (p->>'ap')::numeric
      OR o.condizione_applicata_id IS DISTINCT FROM (p->>'ca')::uuid);

  -- Riferimenti dentro dati JSON (bozze d'ordine, notifiche, azioni della chat).
  FOR r IN
    SELECT x.tabella, x.colonna FROM (VALUES ('ordini_bozze','payload'), ('notifiche','metadata'), ('chat_cliente_messaggi','azioni')) AS x(tabella, colonna)
    JOIN information_schema.columns ic ON ic.table_schema = 'public' AND ic.table_name = x.tabella AND ic.column_name = x.colonna
  LOOP
    FOR v_pk, v_row IN EXECUTE format('SELECT id::text, %I FROM public.%I WHERE %I::text LIKE $1', r.colonna, r.tabella, r.colonna) USING '%' || p_unire::text || '%' LOOP
      EXECUTE format('UPDATE public.%I SET %I = replace(%I::text, $1, $2)::jsonb WHERE id::text = $3', r.tabella, r.colonna, r.colonna)
        USING p_unire::text, p_tenere::text, v_pk;
      v_json_orig := v_json_orig || jsonb_build_object('t', r.tabella, 'c', r.colonna, 'id', v_pk, 'valore', v_row);
    END LOOP;
  END LOOP;

  -- Anagrafica: si completano i campi vuoti; ciò che differisce non si perde.
  UPDATE public.clienti SET
    azienda = coalesce(nullif(azienda, ''), u.azienda),
    email = coalesce(nullif(email, ''), u.email),
    telefono = coalesce(nullif(telefono, ''), u.telefono),
    partita_iva = coalesce(nullif(partita_iva, ''), u.partita_iva),
    indirizzo = coalesce(nullif(indirizzo, ''), u.indirizzo),
    cap = coalesce(nullif(cap, ''), u.cap),
    citta = coalesce(nullif(citta, ''), u.citta),
    provincia = coalesce(nullif(provincia, ''), u.provincia),
    codice_sdi = coalesce(nullif(codice_sdi, ''), u.codice_sdi),
    pec = coalesce(nullif(pec, ''), u.pec),
    consorzio = coalesce(nullif(consorzio, ''), u.consorzio),
    obiezione_principale = coalesce(nullif(obiezione_principale, ''), u.obiezione_principale),
    potenziale_cliente = coalesce(nullif(potenziale_cliente, ''), u.potenziale_cliente),
    latitudine = coalesce(latitudine, u.latitudine),
    longitudine = coalesce(longitudine, u.longitudine),
    fatturato_2025 = CASE WHEN coalesce(fatturato_2025, 0) = 0 THEN u.fatturato_2025 ELSE fatturato_2025 END,
    fatturato_target = CASE WHEN coalesce(fatturato_target, 0) = 0 THEN u.fatturato_target ELSE fatturato_target END,
    email_aggiuntive = (
      SELECT CASE WHEN count(*) = 0 THEN NULL ELSE array_agg(DISTINCT e) END
      FROM unnest(coalesce(t.email_aggiuntive, '{}') || coalesce(u.email_aggiuntive, '{}')
        || CASE WHEN nullif(t.email, '') IS NOT NULL AND nullif(u.email, '') IS NOT NULL AND lower(t.email) <> lower(u.email)
                THEN ARRAY[u.email] ELSE '{}'::text[] END) AS e
      WHERE nullif(e, '') IS NOT NULL),
    condizioni_attive = ARRAY(SELECT DISTINCT c FROM unnest(coalesce(t.condizioni_attive, '{}') || coalesce(u.condizioni_attive, '{}')) c)
  WHERE id = p_tenere;

  v_note := ARRAY[]::text[];
  IF nullif(u.telefono, '') IS NOT NULL AND nullif(t.telefono, '') IS NOT NULL AND u.telefono <> t.telefono THEN
    v_note := array_append(v_note, ('telefono ' || u.telefono));
  END IF;
  IF nullif(u.indirizzo, '') IS NOT NULL AND nullif(t.indirizzo, '') IS NOT NULL
     AND lower(u.indirizzo || coalesce(u.citta, '')) <> lower(t.indirizzo || coalesce(t.citta, '')) THEN
    v_note := array_append(v_note, ('indirizzo ' || concat_ws(', ', u.indirizzo, u.cap, u.citta, u.provincia)));
  END IF;
  IF nullif(u.pec, '') IS NOT NULL AND nullif(t.pec, '') IS NOT NULL AND lower(u.pec) <> lower(t.pec) THEN
    v_note := array_append(v_note, ('PEC ' || u.pec));
  END IF;
  IF nullif(u.codice_sdi, '') IS NOT NULL AND nullif(t.codice_sdi, '') IS NOT NULL AND u.codice_sdi <> t.codice_sdi THEN
    v_note := array_append(v_note, ('codice SDI ' || u.codice_sdi));
  END IF;
  IF coalesce(u.fatturato_2025, 0) <> 0 AND coalesce(t.fatturato_2025, 0) <> 0 AND u.fatturato_2025 <> t.fatturato_2025 THEN
    v_note := array_append(v_note, ('fatturato 2025 indicato sulla scheda unita ' || u.fatturato_2025::text || ' (su questa resta ' || t.fatturato_2025::text || ')'));
  END IF;
  IF cardinality(v_note) > 0 THEN
    INSERT INTO public.client_notes (user_id, client_id, category, note)
    VALUES (t.user_id, p_tenere, 'general', 'Dati dalla scheda unita «' || u.nome || '»: ' || array_to_string(v_note, '; ') || '.')
    RETURNING id INTO v_nota_id;
  END IF;

  -- Il vecchio nome resta riconoscibile da import ed email.
  IF lower(trim(u.nome)) <> lower(trim(t.nome)) AND NOT EXISTS (
    SELECT 1 FROM public.clienti_alias a WHERE a.cliente_id = p_tenere AND lower(trim(a.denominazione_alternativa)) = lower(trim(u.nome))
  ) THEN
    INSERT INTO public.clienti_alias (user_id, cliente_id, denominazione_alternativa, partita_iva, source, note)
    VALUES (t.user_id, p_tenere, u.nome, nullif(u.partita_iva, ''), 'manual', 'Da fusione clienti')
    RETURNING id INTO v_alias_id;
  END IF;

  -- Il cliente unito va nel cestino (resta recuperabile).
  UPDATE public.clienti SET deleted_at = now() WHERE id = p_unire AND deleted_at IS NULL;

  -- Verifiche prima di confermare: se qualcosa non torna si annulla tutto.
  FOR r IN SELECT * FROM public.fusione_colonne_cliente() LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE %I = $1', r.tabella, r.colonna) INTO n USING p_unire;
    IF n > 0 THEN
      RAISE EXCEPTION 'Restano % riferimenti in %.% al cliente unito: fusione annullata.', n, r.tabella, r.colonna;
    END IF;
  END LOOP;
  v_agg_dopo := public.fusione_aggregati(ARRAY[p_tenere]);
  IF v_agg_dopo IS DISTINCT FROM v_agg_prima THEN
    RAISE EXCEPTION 'Totali per anno e mandante diversi dopo la fusione: fusione annullata.';
  END IF;
  SELECT coalesce(sum(totale), 0) INTO v_tot_crm_dopo FROM public.ordini;
  IF v_tot_crm_dopo IS DISTINCT FROM v_tot_crm_prima THEN
    RAISE EXCEPTION 'Totale ordini del CRM cambiato: fusione annullata.';
  END IF;

  v_dopo := jsonb_build_object('tenuto', public.riepilogo_cliente(p_tenere), 'totale_crm', v_tot_crm_dopo);

  INSERT INTO public.clienti_fusioni (cliente_tenuto, cliente_unito, stato, origine, nome_tenuto, nome_unito, eseguita_da,
    prima, dopo, backup, spostamenti, rimossi, note)
  VALUES (p_tenere, p_unire, 'completata', p_origine, t.nome, u.nome, v_uid,
    v_prima || jsonb_build_object('totale_crm', v_tot_crm_prima),
    v_dopo,
    jsonb_build_object('tenuto', to_jsonb(t), 'unito', to_jsonb(u), 'json', v_json_orig, 'provvigioni', v_prov,
      'nota_id', v_nota_id, 'alias_id', v_alias_id),
    v_spost, v_rimossi,
    format('Spostati %s record, rimossi %s doppioni (%s).', jsonb_array_length(v_spost), jsonb_array_length(v_rimossi),
      coalesce((SELECT string_agg(DISTINCT CASE x->>'t' WHEN 'customer_product_prices' THEN 'prezzi già presenti sul cliente che resta'
      WHEN 'reorder_tracking' THEN 'riordino, ricalcolato' WHEN 'canvass_clienti' THEN 'adesioni promo doppie'
      WHEN 'report_clients' THEN 'righe report doppie' ELSE x->>'t' END, ', ') FROM jsonb_array_elements(v_rimossi) x), 'nessuno')))
  RETURNING id INTO v_id;

  PERFORM set_config('amg.fusione_clienti', '', true);
  RETURN jsonb_build_object('esito', 'completata', 'fusione_id', v_id, 'prima', v_prima, 'dopo', v_dopo,
    'spostati', jsonb_array_length(v_spost), 'rimossi', jsonb_array_length(v_rimossi));
END $$;
REVOKE ALL ON FUNCTION public.unisci_clienti(uuid, uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unisci_clienti(uuid, uuid, boolean, text) TO authenticated, service_role;

-- 5. Annulla -----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.annulla_fusione_clienti(p_fusione uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  f public.clienti_fusioni;
  s jsonb;
  bt public.clienti;
  bu public.clienti;
  n_rip int := 0;
  n_rein int := 0;
BEGIN
  IF v_uid IS NOT NULL AND NOT public.is_agency_member(v_uid) THEN
    RAISE EXCEPTION 'Non autorizzato';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('public.unisci_clienti'));
  SELECT * INTO f FROM public.clienti_fusioni WHERE id = p_fusione FOR UPDATE;
  IF f.id IS NULL THEN RAISE EXCEPTION 'Fusione non trovata'; END IF;
  IF f.stato = 'annullata' THEN RETURN jsonb_build_object('esito', 'gia_annullata'); END IF;
  IF f.stato <> 'completata' THEN RAISE EXCEPTION 'Solo una fusione completata si può annullare'; END IF;
  PERFORM 1 FROM public.clienti WHERE id IN (f.cliente_tenuto, f.cliente_unito) ORDER BY id FOR UPDATE;
  PERFORM set_config('amg.fusione_clienti', 'on', true);

  bt := jsonb_populate_record(NULL::public.clienti, f.backup->'tenuto');
  bu := jsonb_populate_record(NULL::public.clienti, f.backup->'unito');

  UPDATE public.clienti SET deleted_at = bu.deleted_at WHERE id = f.cliente_unito;

  FOR s IN SELECT * FROM jsonb_array_elements(f.spostamenti) LOOP
    IF s->>'pk' IS NULL THEN CONTINUE; END IF;
    EXECUTE format('UPDATE public.%I SET %I = $1 WHERE %I::text = $2 AND %I = $3', s->>'t', s->>'c', s->>'pk', s->>'c')
      USING f.cliente_unito, s->>'id', f.cliente_tenuto;
    n_rip := n_rip + 1;
  END LOOP;

  FOR s IN SELECT * FROM jsonb_array_elements(f.rimossi) LOOP
    BEGIN
      EXECUTE format('INSERT INTO public.%I SELECT * FROM jsonb_populate_record(NULL::public.%I, $1)', s->>'t', s->>'t') USING s->'riga';
      n_rein := n_rein + 1;
    EXCEPTION WHEN unique_violation THEN NULL;  -- già ricreata (es. riordino ricalcolato)
    END;
  END LOOP;

  UPDATE public.ordini o SET
    provvigione_prevista = (p->>'pp')::numeric,
    aliquota_prevista = (p->>'ap')::numeric,
    condizione_applicata_id = (p->>'ca')::uuid
  FROM jsonb_array_elements(coalesce(f.backup->'provvigioni', '[]'::jsonb)) p
  WHERE o.id = (p->>'id')::uuid;

  FOR s IN SELECT * FROM jsonb_array_elements(coalesce(f.backup->'json', '[]'::jsonb)) LOOP
    EXECUTE format('UPDATE public.%I SET %I = $1 WHERE id::text = $2', s->>'t', s->>'c') USING s->'valore', s->>'id';
  END LOOP;

  UPDATE public.clienti c SET
    azienda = bt.azienda, email = bt.email, telefono = bt.telefono, partita_iva = bt.partita_iva,
    indirizzo = bt.indirizzo, cap = bt.cap, citta = bt.citta, provincia = bt.provincia,
    codice_sdi = bt.codice_sdi, pec = bt.pec, consorzio = bt.consorzio,
    obiezione_principale = bt.obiezione_principale, potenziale_cliente = bt.potenziale_cliente,
    latitudine = bt.latitudine, longitudine = bt.longitudine,
    fatturato_2025 = bt.fatturato_2025, fatturato_target = bt.fatturato_target,
    email_aggiuntive = bt.email_aggiuntive, condizioni_attive = bt.condizioni_attive
  WHERE c.id = f.cliente_tenuto;

  IF f.backup->>'nota_id' IS NOT NULL THEN
    DELETE FROM public.client_notes WHERE id = (f.backup->>'nota_id')::uuid;
  END IF;
  IF f.backup->>'alias_id' IS NOT NULL THEN
    DELETE FROM public.clienti_alias WHERE id = (f.backup->>'alias_id')::uuid;
  END IF;

  -- Il riordino del cliente rimasto va ricalcolato sugli ordini che gli restano:
  -- il trigger degli ordini lo fa a ogni aggiornamento, uno per mandante basta.
  UPDATE public.ordini o SET cliente_id = o.cliente_id
  WHERE o.id IN (SELECT DISTINCT ON (azienda_id) id FROM public.ordini
                 WHERE cliente_id = f.cliente_tenuto AND azienda_id IS NOT NULL ORDER BY azienda_id, id);
  DELETE FROM public.reorder_tracking rt
  WHERE rt.cliente_id = f.cliente_tenuto
    AND NOT EXISTS (SELECT 1 FROM public.ordini o WHERE o.cliente_id = rt.cliente_id AND o.azienda_id = rt.azienda_id);

  UPDATE public.clienti_fusioni SET stato = 'annullata', annullata_at = now(), annullata_da = v_uid WHERE id = f.id;
  PERFORM set_config('amg.fusione_clienti', '', true);
  RETURN jsonb_build_object('esito', 'annullata', 'ripristinati', n_rip, 'reinseriti', n_rein);
END $$;
REVOKE ALL ON FUNCTION public.annulla_fusione_clienti(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.annulla_fusione_clienti(uuid) TO authenticated, service_role;

-- 6. DUECI -------------------------------------------------------------------
-- "DUE CI", "DUECI", "2C", "2 C" all'inizio del nome o dell'insegna. Nessun
-- altro cliente viene toccato. Si unisce solo con esattamente due anagrafiche
-- compatibili; altrimenti si registra cosa è stato trovato.
DO $$
DECLARE
  v_ids uuid[];
  v_nomi text;
  v_tenere uuid;
  v_unire uuid;
  v_res jsonb;
  v_ref_a bigint;
  v_ref_b bigint;
  v_attivi int;
BEGIN
  IF EXISTS (SELECT 1 FROM public.clienti_fusioni WHERE origine = 'dueci_0054') THEN
    RETURN;  -- già eseguito
  END IF;

  SELECT array_agg(id ORDER BY created_at, id),
         string_agg(nome || coalesce(' / ' || nullif(azienda, ''), '') || CASE WHEN deleted_at IS NOT NULL THEN ' (nel cestino)' ELSE '' END
                    || ' [' || id::text || ']', '; ' ORDER BY created_at, id),
         count(*) FILTER (WHERE deleted_at IS NULL)
    INTO v_ids, v_nomi, v_attivi
  FROM public.clienti
  WHERE lower(nome) ~ '^\s*(due\s*ci|2\s*c)\M'
     OR lower(coalesce(azienda, '')) ~ '^\s*(due\s*ci|2\s*c)\M';

  IF coalesce(cardinality(v_ids), 0) < 2 THEN
    INSERT INTO public.clienti_fusioni (cliente_tenuto, stato, origine, nome_tenuto, note)
    VALUES (v_ids[1], 'nessun_doppione', 'dueci_0054', v_nomi,
      'Anagrafiche DUECI trovate: ' || coalesce(cardinality(v_ids), 0) || '. Nessuna fusione necessaria. '
      || 'Il doppione visibile in elenco era dovuto ai clienti nel cestino mostrati come attivi (corretto nell''app).');
    RETURN;
  END IF;

  IF cardinality(v_ids) > 2 OR v_attivi = 0 THEN
    INSERT INTO public.clienti_fusioni (stato, origine, nome_tenuto, note)
    VALUES ('conflitto', 'dueci_0054', v_nomi,
      'Trovate ' || cardinality(v_ids) || ' anagrafiche DUECI (' || v_attivi || ' attive): fusione non eseguita automaticamente. '
      || 'Sceglierle a mano da Diagnostica → Clienti doppi.');
    RETURN;
  END IF;

  v_ref_a := (public.riepilogo_cliente(v_ids[1])->>'riferimenti_totali')::bigint;
  v_ref_b := (public.riepilogo_cliente(v_ids[2])->>'riferimenti_totali')::bigint;
  -- Resta quella attiva; se lo sono entrambe, quella con più collegamenti
  -- (a parità, la più vecchia).
  IF (SELECT deleted_at FROM public.clienti WHERE id = v_ids[1]) IS NOT NULL THEN
    v_tenere := v_ids[2]; v_unire := v_ids[1];
  ELSIF (SELECT deleted_at FROM public.clienti WHERE id = v_ids[2]) IS NOT NULL THEN
    v_tenere := v_ids[1]; v_unire := v_ids[2];
  ELSIF v_ref_b > v_ref_a THEN
    v_tenere := v_ids[2]; v_unire := v_ids[1];
  ELSE
    v_tenere := v_ids[1]; v_unire := v_ids[2];
  END IF;

  BEGIN
    v_res := public.unisci_clienti(v_tenere, v_unire, true, 'dueci_0054');
  EXCEPTION WHEN OTHERS THEN
    INSERT INTO public.clienti_fusioni (cliente_tenuto, cliente_unito, stato, origine, nome_tenuto, note)
    VALUES (v_tenere, v_unire, 'conflitto', 'dueci_0054', v_nomi, 'Fusione non eseguita, nessun dato modificato: ' || SQLERRM);
  END;
END $$;
