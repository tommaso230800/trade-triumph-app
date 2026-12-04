-- 0040 · Agente email (worker su Railway) → CRM AMG
--
-- Il worker gira su Railway con il proprio PostgreSQL (cursori, messaggi,
-- allegati, coda di verifica). Gli elementi commerciali che crea devono però
-- stare nelle tabelle che l'app legge già (ordini, ordini_conferme,
-- ai_promemoria, documenti, canvass, ordini_bozze): così compaiono nelle
-- pagine, nei filtri, nello storico cliente e nelle statistiche esattamente
-- come quelli inseriti a mano. Questo file è il ponte, SOLO AGGIUNTE:
--
--   1. agente_email_collegamento: impronta (sha256) della chiave del worker,
--      registrata dal profilo di Tommaso. La chiave in chiaro resta sul server.
--   2. agente_email_fonti: per ogni elemento creato, da quale email è nato,
--      perché è stato abbinato e cosa resta da verificare. Chiave univoca =
--      idempotenza: la stessa azione applicata due volte non duplica nulla.
--   3. funzioni con la chiave del worker: contesto (anagrafiche), ordini
--      candidati, applica (una transazione per ordine+righe+fonte),
--      annulla_lotto (solo i record di una prova, mai quelli modificati dopo).
--   4. ai_promemoria: scadenza dichiarata (giorno o settimana) distinta dal
--      momento del richiamo, attività senza scadenza, a chi tocca rispondere.
--   5. categoria di notifica "agente_email".
--
-- Nessuna tabella esistente perde colonne o dati; nessuna regola RLS esistente
-- cambia. Le funzioni con la chiave sono SECURITY DEFINER ma lavorano solo sui
-- dati dell'agenzia del titolare collegato, impersonandolo (auth.uid()), così
-- trigger, proprietario dei dati, codici ordine e notifiche si comportano come
-- per un inserimento fatto da lui nell'app.

-- ── 1. Collegamento ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.agente_email_collegamento (
  user_id uuid PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE,
  token_hash text NOT NULL,
  creato_at timestamptz NOT NULL DEFAULT now(),
  revocato_at timestamptz
);
ALTER TABLE public.agente_email_collegamento ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.agente_email_collegamento FROM PUBLIC, anon, authenticated;

-- ── 2. Fonti ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.agente_email_fonti (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  chiave text NOT NULL UNIQUE,
  tipo text NOT NULL CHECK (tipo IN ('ordine','bozza_ordine','conferma','promemoria','attivita','documento','canvass','proposta','sollecito')),
  ordine_id uuid REFERENCES public.ordini ON DELETE SET NULL,
  bozza_id uuid REFERENCES public.ordini_bozze ON DELETE SET NULL,
  conferma_id uuid REFERENCES public.ordini_conferme ON DELETE SET NULL,
  promemoria_id uuid REFERENCES public.ai_promemoria ON DELETE SET NULL,
  documento_id uuid REFERENCES public.documenti ON DELETE SET NULL,
  canvass_id uuid REFERENCES public.canvass ON DELETE SET NULL,
  scadenza_id uuid REFERENCES public.scadenziario_fatture ON DELETE SET NULL,
  azienda_id uuid REFERENCES public.aziende ON DELETE SET NULL,
  cliente_id uuid REFERENCES public.clienti ON DELETE SET NULL,
  messaggio_rif text NOT NULL,
  email_data timestamptz NOT NULL,
  email_mittente text,
  email_oggetto text,
  documento_nome text,
  motivo jsonb NOT NULL DEFAULT '{}'::jsonb,
  da_verificare text,
  lotto text,
  creato_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS agente_email_fonti_ordine ON public.agente_email_fonti (ordine_id) WHERE ordine_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS agente_email_fonti_promemoria ON public.agente_email_fonti (promemoria_id) WHERE promemoria_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS agente_email_fonti_documento ON public.agente_email_fonti (documento_id) WHERE documento_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS agente_email_fonti_bozza ON public.agente_email_fonti (bozza_id) WHERE bozza_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS agente_email_fonti_lotto ON public.agente_email_fonti (lotto) WHERE lotto IS NOT NULL;
ALTER TABLE public.agente_email_fonti ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.agente_email_fonti FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.agente_email_fonti TO authenticated;
-- Il titolare vede tutte le sue fonti. Gli altri membri vedono soltanto
-- l'origine degli ordini/conferme/documenti operativi che possono già vedere
-- (stesse regole di AMG): mai promemoria, attività o bozze personali.
DROP POLICY IF EXISTS "Titolare legge le proprie fonti" ON public.agente_email_fonti;
CREATE POLICY "Titolare legge le proprie fonti" ON public.agente_email_fonti FOR SELECT TO authenticated
  USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Origine degli ordini visibili" ON public.agente_email_fonti;
CREATE POLICY "Origine degli ordini visibili" ON public.agente_email_fonti FOR SELECT TO authenticated
  USING (
    tipo IN ('ordine','conferma')
    AND ordine_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.ordini o WHERE o.id = agente_email_fonti.ordine_id)
  );

-- ── 4. Promemoria: scadenza dichiarata, senza scadenza, a chi tocca ─────────
ALTER TABLE public.ai_promemoria ADD COLUMN IF NOT EXISTS scadenza_dal date;
ALTER TABLE public.ai_promemoria ADD COLUMN IF NOT EXISTS scadenza_al date;
ALTER TABLE public.ai_promemoria ADD COLUMN IF NOT EXISTS senza_scadenza boolean NOT NULL DEFAULT false;
ALTER TABLE public.ai_promemoria ADD COLUMN IF NOT EXISTS tocca_a text;
ALTER TABLE public.ai_promemoria DROP CONSTRAINT IF EXISTS ai_promemoria_tocca_a_check;
ALTER TABLE public.ai_promemoria ADD CONSTRAINT ai_promemoria_tocca_a_check
  CHECK (tocca_a IS NULL OR tocca_a IN ('agente','mandante','grossista'));
ALTER TABLE public.ai_promemoria DROP CONSTRAINT IF EXISTS ai_promemoria_scadenza_check;
ALTER TABLE public.ai_promemoria ADD CONSTRAINT ai_promemoria_scadenza_check
  CHECK (scadenza_al IS NULL OR scadenza_dal IS NULL OR scadenza_al >= scadenza_dal);

-- ── 5. Categoria di notifica ────────────────────────────────────────────────
ALTER TABLE public.notifiche DROP CONSTRAINT IF EXISTS notifiche_categoria_check;
ALTER TABLE public.notifiche ADD CONSTRAINT notifiche_categoria_check
  CHECK (categoria IN ('nuovo_ordine','ordine_inviato','riordino','test','promemoria','posta','agente_email'));
ALTER TABLE public.notifiche_preferenze DROP CONSTRAINT IF EXISTS notifiche_preferenze_categoria_check;
ALTER TABLE public.notifiche_preferenze ADD CONSTRAINT notifiche_preferenze_categoria_check
  CHECK (categoria IN ('nuovo_ordine','ordine_inviato','riordino','promemoria','posta','agente_email'));

-- ── 3. Funzioni ─────────────────────────────────────────────────────────────

-- Solo il profilo attivo "tommaso" (stessa regola della Posta di lavoro).
CREATE OR REPLACE FUNCTION public.agente_email_e_titolare(p_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_uid IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.agency_members m WHERE m.user_id = p_uid AND m.active AND m.username_norm = 'tommaso')
$$;
REVOKE ALL ON FUNCTION public.agente_email_e_titolare(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.agente_email_e_titolare(uuid) TO authenticated;

-- Chiamata dall'app (sessione di Tommaso) tramite il worker: registra
-- l'impronta della chiave. Ogni nuovo collegamento sostituisce il precedente.
CREATE OR REPLACE FUNCTION public.agente_email_abbina(p_token_hash text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.agente_email_e_titolare(auth.uid()) THEN
    RAISE EXCEPTION 'Agente email riservato al profilo di Tommaso Salti' USING ERRCODE = '42501';
  END IF;
  IF p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Impronta della chiave non valida';
  END IF;
  INSERT INTO public.agente_email_collegamento (user_id, token_hash, creato_at, revocato_at)
  VALUES (auth.uid(), p_token_hash, now(), NULL)
  ON CONFLICT (user_id) DO UPDATE SET token_hash = EXCLUDED.token_hash, creato_at = now(), revocato_at = NULL;
END $$;
REVOKE ALL ON FUNCTION public.agente_email_abbina(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.agente_email_abbina(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.agente_email_revoca()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.agente_email_e_titolare(auth.uid()) THEN
    RAISE EXCEPTION 'Agente email riservato al profilo di Tommaso Salti' USING ERRCODE = '42501';
  END IF;
  UPDATE public.agente_email_collegamento SET revocato_at = now() WHERE user_id = auth.uid();
END $$;
REVOKE ALL ON FUNCTION public.agente_email_revoca() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.agente_email_revoca() TO authenticated;

-- Verifica la chiave del worker e impersona il titolare per il resto della
-- transazione. Uso interno: nessun ruolo dell'API può chiamarla direttamente.
CREATE OR REPLACE FUNCTION public.agente_email_titolare(p_token text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v uuid;
BEGIN
  IF p_token IS NULL OR length(p_token) < 40 THEN
    RAISE EXCEPTION 'Agente email non collegato' USING ERRCODE = '28000';
  END IF;
  SELECT c.user_id INTO v
  FROM public.agente_email_collegamento c
  WHERE c.token_hash = encode(digest(p_token, 'sha256'), 'hex') AND c.revocato_at IS NULL;
  IF v IS NULL OR NOT public.agente_email_e_titolare(v) THEN
    RAISE EXCEPTION 'Agente email non collegato' USING ERRCODE = '28000';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', v::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.agente_email_titolare(text) FROM PUBLIC, anon, authenticated;

-- Anagrafiche per il riconoscimento di mandanti, grossisti, prodotti e colleghi.
CREATE OR REPLACE FUNCTION public.agente_email_contesto(p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_tit uuid; v_owner uuid;
BEGIN
  v_tit := public.agente_email_titolare(p_token);
  v_owner := public.agency_data_owner(v_tit);
  RETURN jsonb_build_object(
    'titolare', v_tit,
    'owner', v_owner,
    'aziende', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', a.id, 'nome', a.nome, 'email', a.email, 'partita_iva', a.partita_iva,
        'alias', coalesce((SELECT jsonb_agg(al.denominazione_alternativa) FROM public.aziende_alias al WHERE al.azienda_id = a.id AND al.denominazione_alternativa IS NOT NULL), '[]'::jsonb),
        'contatti', coalesce((SELECT jsonb_agg(lower(c.email)) FROM public.aziende_email_contatti c WHERE c.azienda_id = a.id AND c.email IS NOT NULL), '[]'::jsonb)
      ) ORDER BY a.nome) FROM public.aziende a WHERE a.user_id = v_owner AND a.deleted_at IS NULL), '[]'::jsonb),
    'clienti', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', c.id, 'nome', c.nome, 'ragione_sociale', c.azienda, 'partita_iva', c.partita_iva,
        'email', c.email, 'pec', c.pec, 'email_aggiuntive', to_jsonb(coalesce(c.email_aggiuntive, '{}'::text[])), 'citta', c.citta,
        'alias', coalesce((SELECT jsonb_agg(jsonb_build_object('nome', al.denominazione_alternativa, 'azienda_id', al.azienda_id, 'codice', al.codice_cliente_aziendale, 'partita_iva', al.partita_iva)) FROM public.clienti_alias al WHERE al.cliente_id = c.id), '[]'::jsonb)
      ) ORDER BY c.nome) FROM public.clienti c WHERE c.user_id = v_owner AND c.deleted_at IS NULL), '[]'::jsonb),
    'prodotti', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'azienda_id', p.azienda_id, 'nome', p.nome, 'codice', p.codice, 'formato', p.formato,
        'pezzi_per_cartone', p.pezzi_per_cartone, 'prezzo_listino', p.prezzo_listino, 'prezzo_vendita', p.prezzo_vendita
      )) FROM public.prodotti p WHERE p.user_id = v_owner AND p.deleted_at IS NULL), '[]'::jsonb),
    'membri', coalesce((SELECT jsonb_agg(jsonb_build_object('user_id', m.user_id, 'nome', m.full_name, 'email', lower(u.email)))
      FROM public.agency_members m LEFT JOIN auth.users u ON u.id = m.user_id WHERE m.active), '[]'::jsonb)
  );
END $$;
REVOKE ALL ON FUNCTION public.agente_email_contesto(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agente_email_contesto(text) TO anon, authenticated;

-- Ordini già presenti per abbinare una conferma o evitare un doppione.
DROP FUNCTION IF EXISTS public.agente_email_ordini(text, uuid, uuid, date, date, text);
CREATE OR REPLACE FUNCTION public.agente_email_ordini(p_token text, p_azienda uuid, p_cliente uuid, p_dal date, p_al date, p_codice text DEFAULT NULL, p_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid;
BEGIN
  v_owner := public.agency_data_owner(public.agente_email_titolare(p_token));
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', o.id, 'codice', o.codice, 'azienda_id', o.azienda_id, 'cliente_id', o.cliente_id,
      'data_ordine', o.data_ordine, 'status', o.status, 'totale', o.totale, 'note', o.note,
      'data_consegna_prevista', o.data_consegna_prevista,
      'fonti', coalesce((SELECT jsonb_agg(f.chiave) FROM public.agente_email_fonti f WHERE f.ordine_id = o.id), '[]'::jsonb),
      'righe', coalesce((SELECT jsonb_agg(jsonb_build_object(
          'id', r.id, 'prodotto_id', r.prodotto_id, 'prodotto_nome', p.nome, 'prodotto_codice', p.codice,
          'quantita_cartoni', r.quantita_cartoni, 'quantita_pezzi', r.quantita_pezzi,
          'pezzi_per_cartone', coalesce(r.pezzi_per_cartone, p.pezzi_per_cartone), 'prezzo_unitario', r.prezzo_unitario,
          'sc1', r.sc1, 'sc2', r.sc2, 'sc3', r.sc3, 'is_omaggio', r.is_omaggio) ORDER BY r.created_at, r.id)
        FROM public.ordini_righe r LEFT JOIN public.prodotti p ON p.id = r.prodotto_id WHERE r.ordine_id = o.id), '[]'::jsonb)
    ) ORDER BY o.data_ordine DESC, o.created_at DESC)
    FROM public.ordini o
    WHERE o.user_id = v_owner AND o.deleted_at IS NULL AND o.status <> 'annullato'
      AND (
        (p_id IS NOT NULL AND o.id = p_id)
        OR (p_id IS NULL AND p_codice IS NOT NULL AND upper(o.codice) = upper(p_codice))
        OR (p_id IS NULL AND p_codice IS NULL
            AND (p_azienda IS NULL OR o.azienda_id = p_azienda)
            AND (p_cliente IS NULL OR o.cliente_id = p_cliente)
            AND o.data_ordine BETWEEN coalesce(p_dal, '1900-01-01') AND coalesce(p_al, '2999-12-31'))
      )
    LIMIT 200
  ), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.agente_email_ordini(text, uuid, uuid, date, date, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agente_email_ordini(text, uuid, uuid, date, date, text, uuid) TO anon, authenticated;

-- Fatture dello scadenziario citate in un sollecito (solo lettura: lo stato
-- del pagamento non cambia da una mail).
CREATE OR REPLACE FUNCTION public.agente_email_scadenze(p_token text, p_numero text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid;
BEGIN
  v_owner := public.agency_data_owner(public.agente_email_titolare(p_token));
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'numero_fattura', s.numero_fattura, 'cliente_id', s.cliente_id,
      'azienda_id', s.azienda_id, 'importo', s.importo, 'data_scadenza', s.data_scadenza, 'stato', s.stato))
    FROM public.scadenziario_fatture s
    WHERE s.user_id = v_owner AND p_numero IS NOT NULL
      AND regexp_replace(upper(s.numero_fattura), '[^A-Z0-9]', '', 'g') = regexp_replace(upper(p_numero), '[^A-Z0-9]', '', 'g')
    LIMIT 5), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.agente_email_scadenze(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agente_email_scadenze(text, text) TO anon, authenticated;

-- Applica UNA azione del worker in una sola transazione. Idempotente sulla
-- chiave: se la stessa azione arriva di nuovo (riavvio, seconda casella,
-- doppia esecuzione) restituisce gli id già creati senza scrivere altro.
CREATE OR REPLACE FUNCTION public.agente_email_applica(p_token text, p_azione jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tit uuid; v_owner uuid; v_chiave text; v_tipo text; f public.agente_email_fonti%ROWTYPE;
  v_az uuid; v_cl uuid; o jsonb; d jsonb; c jsonb; b jsonb; p jsonb; cv jsonb; r jsonb;
  v_ordine uuid; v_doc uuid; v_conf uuid; v_bozza uuid; v_prom uuid; v_canv uuid; v_scad uuid;
  v_sub numeric := 0; v_pezzi integer := 0; v_tot numeric; v_ppc integer; v_prezzo numeric; v_riga_pezzi integer;
  v_prev uuid; n jsonb; v_notificato boolean := false; v_cliente_nome text; v_azienda_nome text; v_codice text;
BEGIN
  v_tit := public.agente_email_titolare(p_token);
  v_owner := public.agency_data_owner(v_tit);
  v_chiave := p_azione->>'chiave';
  v_tipo := p_azione->>'tipo';
  IF v_chiave IS NULL OR length(v_chiave) < 8 THEN RAISE EXCEPTION 'Chiave azione mancante'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('agente_email:' || v_chiave, 0));
  SELECT * INTO f FROM public.agente_email_fonti WHERE chiave = v_chiave;
  IF FOUND THEN
    RETURN jsonb_build_object('gia_applicata', true, 'fonte_id', f.id, 'ordine_id', f.ordine_id, 'bozza_id', f.bozza_id,
      'conferma_id', f.conferma_id, 'promemoria_id', f.promemoria_id, 'documento_id', f.documento_id,
      'canvass_id', f.canvass_id, 'scadenza_id', f.scadenza_id);
  END IF;

  v_az := nullif(p_azione->>'azienda_id', '')::uuid;
  v_cl := nullif(p_azione->>'cliente_id', '')::uuid;
  IF v_az IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.aziende WHERE id = v_az AND user_id = v_owner AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'Mandante non trovata nel CRM';
  END IF;
  IF v_cl IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.clienti WHERE id = v_cl AND user_id = v_owner AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'Cliente non trovato nel CRM';
  END IF;
  SELECT nome INTO v_azienda_nome FROM public.aziende WHERE id = v_az;
  SELECT nome INTO v_cliente_nome FROM public.clienti WHERE id = v_cl;

  -- Documento originale (PDF/Excel conservato dal worker). Stesso file della
  -- stessa mandante = stesso documento; stesso numero con file diverso =
  -- nuova versione (es. proforma rettificata).
  d := p_azione->'documento';
  IF d IS NOT NULL AND jsonb_typeof(d) = 'object' THEN
    SELECT id INTO v_doc FROM public.documenti
      WHERE user_id = v_owner AND deleted_at IS NULL AND hash_sha256 = d->>'sha256'
        AND company_id IS NOT DISTINCT FROM v_az
      ORDER BY created_at LIMIT 1;
    IF v_doc IS NULL THEN
      IF nullif(d->>'numero_documento', '') IS NOT NULL THEN
        SELECT coalesce(x.versione_di, x.id) INTO v_prev FROM public.documenti x
          WHERE x.user_id = v_owner AND x.deleted_at IS NULL AND x.company_id IS NOT DISTINCT FROM v_az
            AND x.tipo::text = d->>'tipo' AND x.numero_documento = d->>'numero_documento'
          ORDER BY x.created_at DESC LIMIT 1;
      END IF;
      v_doc := coalesce(nullif(d->>'id', '')::uuid, gen_random_uuid());
      INSERT INTO public.documenti (id, user_id, entita, entita_id, tipo, nome_file, storage_path, mime_type, dimensione,
        hash_sha256, tags, note, verificato, company_id, customer_id, reference_year, category, valid_from, valid_until,
        association_status, association_details, titolo, riepilogo, data_documento, numero_documento, stato_elaborazione, versione_di)
      VALUES (v_doc, v_tit, (d->>'entita')::public.documento_entita, nullif(d->>'entita_id', '')::uuid, (d->>'tipo')::public.documento_tipo,
        d->>'nome_file', v_tit::text || '/agente-email/' || (d->>'file_ref') || '/' || regexp_replace(d->>'nome_file', '[^A-Za-z0-9._-]+', '_', 'g'),
        d->>'mime', nullif(d->>'dimensione', '')::bigint, d->>'sha256', ARRAY['da-email'], d->>'note', false,
        v_az, coalesce(nullif(d->>'customer_id', '')::uuid, v_cl), nullif(d->>'reference_year', '')::integer, d->>'categoria',
        nullif(d->>'valid_from', '')::date, nullif(d->>'valid_until', '')::date,
        CASE WHEN coalesce((d->>'da_verificare')::boolean, false) THEN 'review' ELSE 'automatic' END,
        coalesce(d->'association_details', '{}'::jsonb), d->>'titolo', d->>'riepilogo',
        nullif(d->>'data_documento', '')::date, nullif(d->>'numero_documento', ''),
        CASE WHEN coalesce((d->>'da_verificare')::boolean, false) THEN 'da_verificare' ELSE 'archiviato' END, v_prev);
      IF v_az IS NOT NULL THEN
        INSERT INTO public.documenti_aziende (documento_id, azienda_id, ruolo) VALUES (v_doc, v_az, 'mandante')
        ON CONFLICT DO NOTHING;
      END IF;
    END IF;
  END IF;

  -- Ordine vero (stesso calcolo del modulo d'ordine: prezzo a pezzo, sconti a cascata).
  o := p_azione->'ordine';
  IF o IS NOT NULL AND jsonb_typeof(o) = 'object' THEN
    IF v_az IS NULL OR v_cl IS NULL THEN RAISE EXCEPTION 'Ordine senza mandante o cliente'; END IF;
    IF jsonb_array_length(coalesce(o->'righe', '[]'::jsonb)) = 0 THEN RAISE EXCEPTION 'Ordine senza righe'; END IF;
    v_ordine := coalesce(nullif(o->>'id', '')::uuid, gen_random_uuid());
    FOR r IN SELECT value FROM jsonb_array_elements(o->'righe') LOOP
      IF NOT EXISTS (SELECT 1 FROM public.prodotti WHERE id = (r->>'prodotto_id')::uuid AND azienda_id = v_az AND user_id = v_owner AND deleted_at IS NULL) THEN
        RAISE EXCEPTION 'Prodotto % non nel catalogo della mandante', r->>'prodotto_id';
      END IF;
      v_ppc := coalesce(nullif(r->>'pezzi_per_cartone', '')::integer, (SELECT pezzi_per_cartone FROM public.prodotti WHERE id = (r->>'prodotto_id')::uuid), 1);
      v_riga_pezzi := coalesce((r->>'quantita_pezzi')::integer, 0) + coalesce((r->>'quantita_cartoni')::integer, 0) * v_ppc;
      v_pezzi := v_pezzi + v_riga_pezzi;
      IF NOT coalesce((r->>'is_omaggio')::boolean, false) THEN
        v_prezzo := coalesce((r->>'prezzo_unitario')::numeric, 0);
        v_sub := v_sub + v_riga_pezzi * v_prezzo
          * (1 - coalesce((r->>'sc1')::numeric, 0) / 100) * (1 - coalesce((r->>'sc2')::numeric, 0) / 100) * (1 - coalesce((r->>'sc3')::numeric, 0) / 100);
      END IF;
    END LOOP;
    v_tot := greatest(0, v_sub * (1 - coalesce((o->>'sconto')::numeric, 0) / 100) - coalesce((o->>'sconto_merce')::numeric, 0));
    -- Prima la notifica personale "da email" con la stessa chiave dell'avviso
    -- standard: per Tommaso i due avvisi diventano uno solo.
    n := p_azione->'notifica';
    IF n IS NOT NULL AND jsonb_typeof(n) = 'object' THEN
      PERFORM public.enqueue_notifica('nuovo_ordine:' || v_ordine, 'agente_email', ARRAY[v_tit], n->>'titolo', n->>'testo',
        coalesce(n->>'link', '/ordini?ordine=' || v_ordine), v_ordine, v_cl, v_az, v_cliente_nome, v_azienda_nome, round(v_tot, 2),
        jsonb_build_object('chiave', v_chiave, 'da_email', true), 'push');
      v_notificato := true;
    END IF;
    INSERT INTO public.ordini (id, user_id, cliente_id, azienda_id, prodotti, totale, note, sconto, sconto_merce, tipo_pagamento,
      data_ordine, condizioni_commerciali, data_consegna_prevista, destinazione_consegna, note_consegna, created_by)
    VALUES (v_ordine, v_tit, v_cl, v_az, v_pezzi, round(v_tot, 2), nullif(o->>'note', ''),
      coalesce((o->>'sconto')::numeric, 0), coalesce((o->>'sconto_merce')::numeric, 0),
      coalesce(nullif(o->>'tipo_pagamento', ''), 'Come precedente ordine'),
      coalesce(nullif(o->>'data_ordine', '')::date, current_date), nullif(o->>'condizioni_commerciali', ''),
      nullif(o->>'data_consegna_prevista', '')::date, nullif(o->>'destinazione_consegna', ''), nullif(o->>'note_consegna', ''), v_tit)
    RETURNING codice INTO v_codice;
    FOR r IN SELECT value FROM jsonb_array_elements(o->'righe') LOOP
      INSERT INTO public.ordini_righe (id, ordine_id, prodotto_id, user_id, quantita_pezzi, quantita_cartoni, pezzi_per_cartone,
        prezzo_unitario, sc1, sc2, sc3, is_omaggio)
      VALUES (coalesce(nullif(r->>'id', '')::uuid, gen_random_uuid()), v_ordine, (r->>'prodotto_id')::uuid, v_tit,
        coalesce((r->>'quantita_pezzi')::integer, 0), coalesce((r->>'quantita_cartoni')::integer, 0),
        nullif(r->>'pezzi_per_cartone', '')::integer,
        CASE WHEN coalesce((r->>'is_omaggio')::boolean, false) THEN 0 ELSE coalesce((r->>'prezzo_unitario')::numeric, 0) END,
        CASE WHEN coalesce((r->>'is_omaggio')::boolean, false) THEN 0 ELSE coalesce((r->>'sc1')::numeric, 0) END,
        CASE WHEN coalesce((r->>'is_omaggio')::boolean, false) THEN 0 ELSE coalesce((r->>'sc2')::numeric, 0) END,
        CASE WHEN coalesce((r->>'is_omaggio')::boolean, false) THEN 0 ELSE coalesce((r->>'sc3')::numeric, 0) END,
        coalesce((r->>'is_omaggio')::boolean, false));
    END LOOP;
  END IF;

  -- Bozza "Da verificare": stesso formato delle bozze del modulo d'ordine,
  -- si apre in Ordini → Bozze e si completa come un ordine inserito a mano.
  b := p_azione->'bozza';
  IF b IS NOT NULL AND jsonb_typeof(b) = 'object' THEN
    v_bozza := coalesce(nullif(b->>'id', '')::uuid, gen_random_uuid());
    INSERT INTO public.ordini_bozze (id, user_id, created_by, updated_by, cliente_id, azienda_id, payload, righe_count, totale)
    VALUES (v_bozza, v_tit, v_tit, v_tit, v_cl, v_az, coalesce(b->'payload', '{}'::jsonb),
      coalesce((b->>'righe_count')::integer, 0), coalesce((b->>'totale')::numeric, 0));
  END IF;

  -- Conferma ricevuta, collegata a QUELL'ordine. L'ordine non viene toccato.
  c := p_azione->'conferma';
  IF c IS NOT NULL AND jsonb_typeof(c) = 'object' THEN
    v_ordine := coalesce(v_ordine, nullif(c->>'ordine_id', '')::uuid);
    IF v_ordine IS NULL OR NOT EXISTS (SELECT 1 FROM public.ordini WHERE id = v_ordine AND user_id = v_owner AND deleted_at IS NULL) THEN
      RAISE EXCEPTION 'Ordine della conferma non trovato';
    END IF;
    v_conf := coalesce(nullif(c->>'id', '')::uuid, gen_random_uuid());
    INSERT INTO public.ordini_conferme (id, user_id, ordine_id, documento_id, nome_sorgente, esito, score, righe_ok, righe_diff,
      righe_mancanti, righe_extra, note, verificato_manualmente, fonte)
    VALUES (v_conf, v_tit, v_ordine, v_doc, c->>'nome_sorgente', coalesce(c->'esito', '{}'::jsonb), coalesce((c->>'score')::numeric, 0),
      coalesce((c->>'righe_ok')::integer, 0), coalesce((c->>'righe_diff')::integer, 0), coalesce((c->>'righe_mancanti')::integer, 0),
      coalesce((c->>'righe_extra')::integer, 0), c->>'note', false, 'email');
    IF v_doc IS NOT NULL THEN
      UPDATE public.documenti SET entita = 'ordine', entita_id = v_ordine WHERE id = v_doc AND entita_id IS NULL;
    END IF;
  END IF;

  -- Promemoria / attività personale del titolare.
  p := p_azione->'promemoria';
  IF p IS NOT NULL AND jsonb_typeof(p) = 'object' THEN
    v_prom := coalesce(nullif(p->>'id', '')::uuid, gen_random_uuid());
    INSERT INTO public.ai_promemoria (id, user_id, cliente_id, azienda_id, titolo, descrizione, data_promemoria, priorita, stato,
      scadenza_dal, scadenza_al, senza_scadenza, tocca_a)
    VALUES (v_prom, v_tit, v_cl, v_az, p->>'titolo', p->>'descrizione', (p->>'data_promemoria')::timestamptz,
      coalesce(nullif(p->>'priorita', ''), 'media'), 'da_fare', nullif(p->>'scadenza_dal', '')::date, nullif(p->>'scadenza_al', '')::date,
      coalesce((p->>'senza_scadenza')::boolean, false), nullif(p->>'tocca_a', ''));
  END IF;

  -- Canvass: creato NON attivo, così non cambia i prezzi finché non lo attivi tu.
  cv := p_azione->'canvass';
  IF cv IS NOT NULL AND jsonb_typeof(cv) = 'object' THEN
    IF v_az IS NULL THEN RAISE EXCEPTION 'Canvass senza mandante'; END IF;
    v_canv := coalesce(nullif(cv->>'id', '')::uuid, gen_random_uuid());
    INSERT INTO public.canvass (id, user_id, azienda_id, nome, descrizione, tipo, valore, data_inizio, data_fine, attivo, tutti_clienti,
      cartoni_omaggio, cartoni_acquisto, commercial_terms)
    VALUES (v_canv, v_tit, v_az, cv->>'nome', cv->>'descrizione', cv->>'tipo', coalesce((cv->>'valore')::numeric, 0),
      (cv->>'data_inizio')::date, (cv->>'data_fine')::date, false, coalesce((cv->>'tutti_clienti')::boolean, true),
      nullif(cv->>'cartoni_omaggio', '')::integer, nullif(cv->>'cartoni_acquisto', '')::integer, coalesce(cv->'commercial_terms', '{}'::jsonb));
  END IF;

  -- Sollecito: solo collegamento alla fattura già nello scadenziario; lo stato
  -- del pagamento non cambia.
  IF nullif(p_azione->>'scadenza_id', '') IS NOT NULL THEN
    SELECT id INTO v_scad FROM public.scadenziario_fatture WHERE id = (p_azione->>'scadenza_id')::uuid AND user_id = v_owner;
  END IF;

  INSERT INTO public.agente_email_fonti (user_id, chiave, tipo, ordine_id, bozza_id, conferma_id, promemoria_id, documento_id,
    canvass_id, scadenza_id, azienda_id, cliente_id, messaggio_rif, email_data, email_mittente, email_oggetto, documento_nome,
    motivo, da_verificare, lotto)
  VALUES (v_tit, v_chiave, v_tipo, v_ordine, v_bozza, v_conf, v_prom, v_doc, v_canv, v_scad, v_az, v_cl,
    coalesce(p_azione->>'messaggio_rif', v_chiave), coalesce((p_azione->>'email_data')::timestamptz, now()),
    p_azione->>'email_mittente', left(p_azione->>'email_oggetto', 300), (p_azione->'documento')->>'nome_file',
    coalesce(p_azione->'motivo', '{}'::jsonb), nullif(p_azione->>'da_verificare', ''), nullif(p_azione->>'lotto', ''))
  RETURNING * INTO f;

  -- Avviso personale (conferma, promemoria, verifica): uno per evento.
  n := p_azione->'notifica';
  IF NOT v_notificato AND n IS NOT NULL AND jsonb_typeof(n) = 'object' THEN
    PERFORM public.enqueue_notifica(coalesce(n->>'evento', 'agente_email:' || v_chiave), 'agente_email', ARRAY[v_tit],
      n->>'titolo', n->>'testo', n->>'link', v_ordine, v_cl, v_az, v_cliente_nome, v_azienda_nome, NULL,
      jsonb_build_object('chiave', v_chiave, 'da_email', true), 'push');
  END IF;

  RETURN jsonb_build_object('gia_applicata', false, 'fonte_id', f.id, 'ordine_id', v_ordine, 'codice', v_codice, 'bozza_id', v_bozza,
    'conferma_id', v_conf, 'promemoria_id', v_prom, 'documento_id', v_doc, 'canvass_id', v_canv, 'scadenza_id', v_scad,
    'totale', round(coalesce(v_tot, 0), 2));
END $$;
REVOKE ALL ON FUNCTION public.agente_email_applica(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agente_email_applica(text, jsonb) TO anon, authenticated;

-- Quando Tommaso completa nell'app una bozza nata da email, l'ordine salvato
-- eredita l'origine (il modulo d'ordine cancella la bozza dopo il salvataggio).
CREATE OR REPLACE FUNCTION public.agente_email_bozza_convertita(p_bozza uuid, p_ordine uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.ordini o WHERE o.id = p_ordine AND o.user_id = public.agency_data_owner(auth.uid())) THEN
    RAISE EXCEPTION 'Ordine non accessibile';
  END IF;
  UPDATE public.agente_email_fonti
    SET ordine_id = p_ordine, tipo = 'ordine', da_verificare = NULL,
        motivo = motivo || jsonb_build_object('completato_a_mano', now())
    WHERE bozza_id = p_bozza AND ordine_id IS NULL;
END $$;
REVOKE ALL ON FUNCTION public.agente_email_bozza_convertita(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.agente_email_bozza_convertita(uuid, uuid) TO authenticated;

-- "Annulla prova": toglie SOLO i record del lotto di prova indicato. Ciò che è
-- stato modificato a mano dopo la creazione resta (e viene elencato), gli
-- ordini e i documenti preesistenti non sono mai toccati.
CREATE OR REPLACE FUNCTION public.agente_email_annulla_lotto(p_token text, p_lotto text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tit uuid; f record; rimossi jsonb := '{}'::jsonb; mantenuti jsonb := '[]'::jsonb; v_keep boolean;
  conta_ord int := 0; conta_conf int := 0; conta_prom int := 0; conta_doc int := 0; conta_bozze int := 0; conta_canv int := 0; conta_fonti int := 0;
BEGIN
  v_tit := public.agente_email_titolare(p_token);
  IF p_lotto IS NULL OR p_lotto !~ '^prova-' THEN RAISE EXCEPTION 'Si annullano solo i lotti di prova'; END IF;

  FOR f IN SELECT * FROM public.agente_email_fonti WHERE lotto = p_lotto AND user_id = v_tit ORDER BY creato_at DESC LOOP
    v_keep := false;

    IF f.conferma_id IS NOT NULL THEN
      IF EXISTS (SELECT 1 FROM public.ordini_conferme x WHERE x.id = f.conferma_id AND (x.verificato_manualmente OR x.updated_at > x.created_at + interval '2 seconds')) THEN
        v_keep := true; mantenuti := mantenuti || jsonb_build_object('tipo', 'conferma', 'id', f.conferma_id, 'motivo', 'verificata o modificata a mano');
      ELSE
        DELETE FROM public.ordini_conferme WHERE id = f.conferma_id; conta_conf := conta_conf + 1;
      END IF;
    END IF;

    -- Ordine: solo se creato da questa fonte (tipo ordine), mai modificato e
    -- senza conferme/fonti esterne al lotto.
    IF f.tipo = 'ordine' AND f.ordine_id IS NOT NULL THEN
      IF EXISTS (SELECT 1 FROM public.ordini x WHERE x.id = f.ordine_id AND x.version > 1)
         OR EXISTS (SELECT 1 FROM public.ordini_conferme x WHERE x.ordine_id = f.ordine_id AND x.id IS DISTINCT FROM f.conferma_id
                    AND NOT EXISTS (SELECT 1 FROM public.agente_email_fonti y WHERE y.conferma_id = x.id AND y.lotto = p_lotto))
         OR EXISTS (SELECT 1 FROM public.agente_email_fonti y WHERE y.ordine_id = f.ordine_id AND y.lotto IS DISTINCT FROM p_lotto) THEN
        v_keep := true; mantenuti := mantenuti || jsonb_build_object('tipo', 'ordine', 'id', f.ordine_id, 'motivo', 'modificato a mano o usato fuori dalla prova');
      ELSE
        DELETE FROM public.ordini_conferme WHERE ordine_id = f.ordine_id;
        DELETE FROM public.notifiche WHERE ordine_id = f.ordine_id;
        DELETE FROM public.ordini_righe WHERE ordine_id = f.ordine_id;
        UPDATE public.ordini SET deleted_at = now() WHERE id = f.ordine_id AND deleted_at IS NULL;
        DELETE FROM public.ordini WHERE id = f.ordine_id;
        conta_ord := conta_ord + 1;
      END IF;
    END IF;

    IF f.bozza_id IS NOT NULL THEN
      IF EXISTS (SELECT 1 FROM public.ordini_bozze x WHERE x.id = f.bozza_id AND x.version > 1) THEN
        v_keep := true; mantenuti := mantenuti || jsonb_build_object('tipo', 'bozza', 'id', f.bozza_id, 'motivo', 'modificata a mano');
      ELSE
        DELETE FROM public.ordini_bozze WHERE id = f.bozza_id; conta_bozze := conta_bozze + 1;
      END IF;
    END IF;

    IF f.promemoria_id IS NOT NULL THEN
      IF EXISTS (SELECT 1 FROM public.ai_promemoria x WHERE x.id = f.promemoria_id AND x.updated_at > x.created_at + interval '2 seconds') THEN
        v_keep := true; mantenuti := mantenuti || jsonb_build_object('tipo', 'promemoria', 'id', f.promemoria_id, 'motivo', 'modificato a mano');
      ELSE
        DELETE FROM public.ai_promemoria WHERE id = f.promemoria_id; conta_prom := conta_prom + 1;
      END IF;
    END IF;

    IF f.canvass_id IS NOT NULL THEN
      IF EXISTS (SELECT 1 FROM public.canvass x WHERE x.id = f.canvass_id AND (x.attivo OR x.updated_at > x.created_at + interval '2 seconds')) THEN
        v_keep := true; mantenuti := mantenuti || jsonb_build_object('tipo', 'canvass', 'id', f.canvass_id, 'motivo', 'attivato o modificato a mano');
      ELSE
        DELETE FROM public.canvass WHERE id = f.canvass_id; conta_canv := conta_canv + 1;
      END IF;
    END IF;

    -- Documento: solo se nessun record fuori dal lotto lo usa e non è stato modificato.
    IF f.documento_id IS NOT NULL THEN
      IF EXISTS (SELECT 1 FROM public.agente_email_fonti y WHERE y.documento_id = f.documento_id AND y.lotto IS DISTINCT FROM p_lotto)
         OR EXISTS (SELECT 1 FROM public.ordini_conferme x WHERE x.documento_id = f.documento_id)
         OR EXISTS (SELECT 1 FROM public.documenti x WHERE x.id = f.documento_id AND (x.updated_at > x.created_at + interval '2 seconds' OR x.verificato))
         OR EXISTS (SELECT 1 FROM public.documenti x WHERE x.versione_di = f.documento_id) THEN
        IF NOT EXISTS (SELECT 1 FROM public.agente_email_fonti y WHERE y.documento_id = f.documento_id AND y.lotto = p_lotto AND y.id <> f.id) THEN
          v_keep := true; mantenuti := mantenuti || jsonb_build_object('tipo', 'documento', 'id', f.documento_id, 'motivo', 'usato fuori dalla prova o modificato');
        END IF;
      ELSIF NOT EXISTS (SELECT 1 FROM public.agente_email_fonti y WHERE y.documento_id = f.documento_id AND y.id <> f.id) THEN
        DELETE FROM public.documenti_aziende WHERE documento_id = f.documento_id;
        UPDATE public.documenti SET deleted_at = now() WHERE id = f.documento_id AND deleted_at IS NULL;
        DELETE FROM public.documenti WHERE id = f.documento_id;
        conta_doc := conta_doc + 1;
      END IF;
    END IF;

    DELETE FROM public.notifiche WHERE metadata->>'chiave' = f.chiave;
    IF NOT v_keep THEN
      DELETE FROM public.agente_email_fonti WHERE id = f.id; conta_fonti := conta_fonti + 1;
    END IF;
  END LOOP;

  rimossi := jsonb_build_object('ordini', conta_ord, 'conferme', conta_conf, 'promemoria', conta_prom, 'documenti', conta_doc,
    'bozze', conta_bozze, 'canvass', conta_canv, 'fonti', conta_fonti);
  RETURN jsonb_build_object('lotto', p_lotto, 'rimossi', rimossi, 'mantenuti', mantenuti);
END $$;
REVOKE ALL ON FUNCTION public.agente_email_annulla_lotto(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agente_email_annulla_lotto(text, text) TO anon, authenticated;
