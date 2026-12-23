-- 0062 · Fase 7, assistente DOT: estende l'Assistente AMG della 0059.
--
--   assistente_impostazioni  nome, modalità di autonomia, permessi, memoria,
--                            ore di silenzio e tetti di consumo (per profilo)
--   assistente_processi      registro reale delle attività (chat e automazioni):
--                            stato, passaggi, consumo AI misurato, tentativi
--   assistente_automazioni   attività programmate (riepilogo, avvisi)
--   assistente_memoria       + ambito, origine, condivisione esplicita, legami
--   assistente_messaggi      + extra (grafici, confronti, allegati, verifica)
--   assistente_azioni        + nuovi tipi, esecuzione automatica, permessi
--                            controllati dal database, registro non cancellabile
-- Funzioni:
--   assistente_permesso()        livello per un'azione: no / conferma / automatico
--   assistente_esegui()          note, appuntamenti, promemoria fatto, dimentica
--   assistente_ferma()           interrompe un'attività propria
--   assistente_uso()             consumo misurato
--   assistente_quadro()          quadro della giornata dai dati del CRM
--   assistente_lavori_prendi() / assistente_lavoro_chiudi()
--                                coda delle automazioni per il worker Railway
--
-- SOLO AGGIUNTE: nessun dato esistente cambia; ordini, provvigioni e regole di
-- accesso delle altre tabelle non sono toccati.
-- Rollback (in quest'ordine):
--   DROP FUNCTION IF EXISTS public.assistente_lavoro_chiudi(text, uuid, integer, boolean, jsonb, text, text, text, text),
--     public.assistente_lavori_prendi(text), public.assistente_quadro(), public.assistente_quadro_dati(uuid),
--     public.assistente_uso(), public.assistente_ferma(uuid), public.assistente_esegui(uuid, uuid, text, jsonb, boolean);
--   DROP TRIGGER IF EXISTS aab_assistente_permessi ON public.assistente_azioni;
--   DROP FUNCTION IF EXISTS public.assistente_azioni_permessi(), public.assistente_permesso(text);
--   DROP TABLE IF EXISTS public.assistente_automazioni, public.assistente_processi, public.assistente_impostazioni;
--   DROP FUNCTION IF EXISTS public.assistente_dot_guard();
--   DROP POLICY IF EXISTS "Shared memory read" ON public.assistente_memoria;
--   ALTER TABLE public.assistente_memoria DROP COLUMN IF EXISTS ambito, DROP COLUMN IF EXISTS origine,
--     DROP COLUMN IF EXISTS condivisa, DROP COLUMN IF EXISTS cliente_id, DROP COLUMN IF EXISTS azienda_id, DROP COLUMN IF EXISTS conversazione_id;
--   ALTER TABLE public.assistente_messaggi DROP COLUMN IF EXISTS extra;
--   ALTER TABLE public.assistente_azioni DROP COLUMN IF EXISTS automatica;
--   GRANT DELETE ON public.assistente_azioni TO authenticated;
--   (i CHECK allargati su assistente_azioni.tipo e sulle categorie di notifica possono restare)

-- ── 1. Tabelle ───────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.assistente_impostazioni (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nome text NOT NULL DEFAULT 'DOT AMG' CHECK (length(btrim(nome)) BETWEEN 2 AND 30),
  modalita text NOT NULL DEFAULT 'operativa' CHECK (modalita IN ('consultazione','operativa','automatica')),
  -- { "<permesso>": "no" | "conferma" | "automatico" }; assente = valore predefinito.
  permessi jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(permessi) = 'object'),
  memoria_attiva boolean NOT NULL DEFAULT true,
  silenzio_dal time,
  silenzio_al time,
  max_notifiche_giorno integer NOT NULL DEFAULT 6 CHECK (max_notifiche_giorno BETWEEN 0 AND 50),
  tetto_giorno integer CHECK (tetto_giorno BETWEEN 1 AND 1000),
  tetto_token_mese bigint CHECK (tetto_token_mese >= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.assistente_processi (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('chat','automazione')),
  titolo text NOT NULL CHECK (length(titolo) <= 200),
  stato text NOT NULL DEFAULT 'in_attesa' CHECK (stato IN ('in_attesa','in_esecuzione','completata','da_verificare','errore','annullata')),
  -- Una sola attività per evento (es. "riepilogo:2026-12-23").
  chiave text CHECK (length(chiave) <= 120),
  automazione text,
  conversazione_id uuid REFERENCES public.assistente_conversazioni(id) ON DELETE SET NULL,
  -- [{ id, reparto, etichetta, stato, ms, link }]: operazioni realmente eseguite.
  passi jsonb NOT NULL DEFAULT '[]'::jsonb,
  modello text,
  chiamate_ai integer NOT NULL DEFAULT 0,
  -- Consumo dichiarato dal fornitore AI; NULL = non comunicato.
  token_ingresso bigint,
  token_uscita bigint,
  costo numeric(12,6),
  tentativi integer NOT NULL DEFAULT 0,
  prossimo_tentativo timestamptz NOT NULL DEFAULT now(),
  lease_fino timestamptz,
  esito jsonb NOT NULL DEFAULT '{}'::jsonb,
  errore text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  iniziato_at timestamptz,
  finito_at timestamptz,
  UNIQUE (user_id, chiave)
);
CREATE INDEX IF NOT EXISTS assistente_processi_recenti_idx ON public.assistente_processi (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.assistente_automazioni (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('riepilogo','mail_senza_risposta','conferme','clienti_fermi')),
  attiva boolean NOT NULL DEFAULT true,
  -- Ora italiana (Europe/Rome).
  ora time NOT NULL DEFAULT '08:00',
  -- Giorni ISO: 1 = lunedì … 7 = domenica.
  giorni integer[] NOT NULL DEFAULT '{1,2,3,4,5,6,7}' CHECK (cardinality(giorni) BETWEEN 1 AND 7 AND giorni <@ ARRAY[1,2,3,4,5,6,7]),
  opzioni jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(opzioni) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tipo)
);

ALTER TABLE public.assistente_messaggi ADD COLUMN IF NOT EXISTS extra jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.assistente_memoria
  ADD COLUMN IF NOT EXISTS ambito text NOT NULL DEFAULT 'personale' CHECK (ambito IN ('personale','commerciale','conversazione')),
  ADD COLUMN IF NOT EXISTS origine text NOT NULL DEFAULT 'chat' CHECK (origine IN ('chat','manuale')),
  ADD COLUMN IF NOT EXISTS condivisa boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cliente_id uuid REFERENCES public.clienti(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS azienda_id uuid REFERENCES public.aziende(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS conversazione_id uuid REFERENCES public.assistente_conversazioni(id) ON DELETE SET NULL;
-- Si condividono con i colleghi solo le note commerciali, mai le preferenze personali.
ALTER TABLE public.assistente_memoria DROP CONSTRAINT IF EXISTS assistente_memoria_condivisa_check;
ALTER TABLE public.assistente_memoria ADD CONSTRAINT assistente_memoria_condivisa_check CHECK (NOT condivisa OR ambito = 'commerciale');

ALTER TABLE public.assistente_azioni ADD COLUMN IF NOT EXISTS automatica boolean NOT NULL DEFAULT false;
ALTER TABLE public.assistente_azioni DROP CONSTRAINT IF EXISTS assistente_azioni_tipo_check;
ALTER TABLE public.assistente_azioni ADD CONSTRAINT assistente_azioni_tipo_check
  CHECK (tipo IN ('promemoria','email','memoria','abbina_conferma','nota','appuntamento','promemoria_fatto','dimentica','ordine'));

ALTER TABLE public.notifiche DROP CONSTRAINT IF EXISTS notifiche_categoria_check;
ALTER TABLE public.notifiche ADD CONSTRAINT notifiche_categoria_check
  CHECK (categoria IN ('nuovo_ordine','ordine_inviato','riordino','test','promemoria','posta','agente_email','assistente'));
ALTER TABLE public.notifiche_preferenze DROP CONSTRAINT IF EXISTS notifiche_preferenze_categoria_check;
ALTER TABLE public.notifiche_preferenze ADD CONSTRAINT notifiche_preferenze_categoria_check
  CHECK (categoria IN ('nuovo_ordine','ordine_inviato','riordino','promemoria','posta','agente_email','assistente'));

-- ── 2. Accesso: solo righe proprie ───────────────────────────────────────────

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['assistente_impostazioni','assistente_processi','assistente_automazioni'] LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    -- Nessuna cancellazione: il registro delle attività resta.
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "Own rows read" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Own rows read" ON public.%I FOR SELECT TO authenticated USING (user_id = auth.uid())', t);
    EXECUTE format('DROP POLICY IF EXISTS "Own rows create" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Own rows create" ON public.%I FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid())', t);
    EXECUTE format('DROP POLICY IF EXISTS "Own rows update" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Own rows update" ON public.%I FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())', t);
  END LOOP;
END $$;
-- Il registro delle operazioni è un audit: non si cancella dall'app.
REVOKE DELETE ON public.assistente_azioni FROM authenticated;

DROP POLICY IF EXISTS "Shared memory read" ON public.assistente_memoria;
CREATE POLICY "Shared memory read" ON public.assistente_memoria FOR SELECT TO authenticated
  USING (condivisa AND public.is_agency_member(auth.uid()) AND public.is_agency_member(user_id));

CREATE OR REPLACE FUNCTION public.assistente_dot_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_sistema boolean := coalesce(current_setting('assistente.sistema', true), '') = '1';
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL THEN NEW.user_id := auth.uid(); END IF;
    IF TG_TABLE_NAME = 'assistente_processi' THEN
      IF NEW.tipo = 'automazione' AND NOT v_sistema AND auth.uid() IS NOT NULL THEN
        RAISE EXCEPTION 'Le automazioni le avvia solo il server' USING ERRCODE = '42501';
      END IF;
    END IF;
  ELSE
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN RAISE EXCEPTION 'Il proprietario non può essere cambiato'; END IF;
    IF TG_TABLE_NAME = 'assistente_processi' THEN
      IF NEW.tipo IS DISTINCT FROM OLD.tipo OR NEW.chiave IS DISTINCT FROM OLD.chiave THEN RAISE EXCEPTION 'Un''attività registrata non si modifica'; END IF;
      IF OLD.tipo = 'automazione' AND NOT v_sistema AND auth.uid() IS NOT NULL THEN
        RAISE EXCEPTION 'Le automazioni le aggiorna solo il server' USING ERRCODE = '42501';
      END IF;
      -- Uno stato finale non torna indietro: chi arriva tardi non riapre un'attività fermata.
      IF OLD.stato IN ('completata','da_verificare','errore','annullata') AND NEW.stato IS DISTINCT FROM OLD.stato THEN NEW.stato := OLD.stato; END IF;
    END IF;
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['assistente_impostazioni','assistente_processi','assistente_automazioni'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS aaa_assistente_dot_guard ON public.%I', t);
    EXECUTE format('CREATE TRIGGER aaa_assistente_dot_guard BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.assistente_dot_guard()', t);
  END LOOP;
END $$;

-- ── 3. Permessi e autonomia ──────────────────────────────────────────────────

-- Livello effettivo per l'utente collegato. Predefinito: conferma. In
-- consultazione nulla si esegue; fuori dalla modalità automatica nulla parte
-- senza conferma. Email, ordini e conferme d'ordine non sono MAI automatici.
CREATE OR REPLACE FUNCTION public.assistente_permesso(p_permesso text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE v_mod text := 'operativa'; v_liv text;
BEGIN
  SELECT i.modalita, i.permessi->>p_permesso INTO v_mod, v_liv FROM public.assistente_impostazioni i WHERE i.user_id = auth.uid();
  v_mod := coalesce(v_mod, 'operativa');
  IF v_liv IS NULL OR v_liv NOT IN ('no','conferma','automatico') THEN v_liv := 'conferma'; END IF;
  IF v_liv = 'no' THEN RETURN 'no'; END IF;
  IF p_permesso IN ('lettura_email','documenti') THEN RETURN v_liv; END IF;
  IF v_mod = 'consultazione' THEN RETURN 'no'; END IF;
  IF v_liv = 'automatico' AND (v_mod <> 'automatica' OR p_permesso NOT IN ('promemoria','note')) THEN RETURN 'conferma'; END IF;
  RETURN v_liv;
END $$;
REVOKE ALL ON FUNCTION public.assistente_permesso(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assistente_permesso(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.assistente_azioni_permessi()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_perm text; v_liv text;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  v_perm := CASE NEW.tipo
    WHEN 'email' THEN 'invio_email' WHEN 'abbina_conferma' THEN 'abbinamento_conferme'
    WHEN 'nota' THEN 'note' WHEN 'ordine' THEN 'creazione_ordini'
    WHEN 'promemoria' THEN 'promemoria' WHEN 'appuntamento' THEN 'promemoria' WHEN 'promemoria_fatto' THEN 'promemoria'
  END;
  -- Memoria e "dimentica" riguardano solo l'assistente: sempre con conferma dell'utente.
  v_liv := CASE WHEN v_perm IS NULL THEN 'conferma' ELSE public.assistente_permesso(v_perm) END;
  IF v_liv = 'no' THEN
    RAISE EXCEPTION 'Operazione non autorizzata: attivala in Impostazioni → Assistente' USING ERRCODE = '42501';
  END IF;
  IF NEW.automatica AND v_liv <> 'automatico' THEN
    RAISE EXCEPTION 'Questa operazione richiede la tua conferma' USING ERRCODE = '42501';
  END IF;
  -- Da sola solo se l'azione è stata proposta in chat e la risposta NON ha letto
  -- testi scritti da terzi (mail, allegati, documenti): barriera alle istruzioni nascoste.
  IF NEW.automatica AND NOT EXISTS (
    SELECT 1 FROM public.assistente_messaggi m
    WHERE m.conversazione_id = NEW.conversazione_id AND m.user_id = auth.uid() AND m.ruolo = 'assistente'
      AND m.extra->>'esterno' = 'false' AND m.proposte @> jsonb_build_array(jsonb_build_object('id', NEW.id, 'tipo', NEW.tipo, 'dati', NEW.dati))
  ) THEN
    RAISE EXCEPTION 'Questa operazione richiede la tua conferma: la risposta usa testi scritti da altri' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS aab_assistente_permessi ON public.assistente_azioni;
CREATE TRIGGER aab_assistente_permessi BEFORE INSERT ON public.assistente_azioni FOR EACH ROW EXECUTE FUNCTION public.assistente_azioni_permessi();

-- ── 4. Esecuzione atomica di note, appuntamenti, promemoria fatto, dimentica ──

-- Registro ed effetto nella stessa transazione, con i permessi dell'utente
-- (RLS): "eseguita" significa salvata davvero. Stesso id = stessa operazione.
CREATE OR REPLACE FUNCTION public.assistente_esegui(p_id uuid, p_conversazione uuid, p_tipo text, p_dati jsonb, p_automatica boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE a public.assistente_azioni; v_id uuid; v_esito jsonb; v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Accesso richiesto' USING ERRCODE = '42501'; END IF;
  IF p_tipo NOT IN ('nota','appuntamento','promemoria_fatto','dimentica') THEN RAISE EXCEPTION 'Operazione non prevista'; END IF;
  INSERT INTO public.assistente_azioni (id, user_id, conversazione_id, tipo, dati, automatica)
  VALUES (p_id, v_uid, (SELECT c.id FROM public.assistente_conversazioni c WHERE c.id = p_conversazione), p_tipo, p_dati, coalesce(p_automatica, false))
  ON CONFLICT (id) DO NOTHING;
  SELECT * INTO a FROM public.assistente_azioni WHERE id = p_id FOR UPDATE;
  IF a.id IS NULL OR a.tipo <> p_tipo THEN RAISE EXCEPTION 'Identificativo dell''operazione non valido'; END IF;
  IF a.stato = 'eseguita' THEN RETURN to_jsonb(a) || jsonb_build_object('gia_eseguita', true); END IF;

  BEGIN
    IF p_tipo = 'nota' THEN
      PERFORM 1 FROM public.clienti WHERE id = (a.dati->>'cliente_id')::uuid AND deleted_at IS NULL;
      IF NOT FOUND THEN RAISE EXCEPTION 'Cliente non trovato'; END IF;
      IF length(btrim(coalesce(a.dati->>'testo', ''))) < 2 THEN RAISE EXCEPTION 'La nota è vuota'; END IF;
      INSERT INTO public.client_notes (user_id, client_id, category, note)
      VALUES (v_uid, (a.dati->>'cliente_id')::uuid, coalesce(nullif(a.dati->>'categoria', ''), 'general'), left(btrim(a.dati->>'testo'), 2000))
      RETURNING id INTO v_id;
      v_esito := jsonb_build_object('nota_id', v_id, 'link', '/clienti/' || (a.dati->>'cliente_id'));
    ELSIF p_tipo = 'appuntamento' THEN
      IF length(btrim(coalesce(a.dati->>'titolo', ''))) < 2 THEN RAISE EXCEPTION 'Manca il titolo'; END IF;
      IF (a.dati->>'data')::date < (now() AT TIME ZONE 'Europe/Rome')::date THEN RAISE EXCEPTION 'La data è già passata'; END IF;
      INSERT INTO public.eventi (user_id, titolo, descrizione, data, orario_inizio, luogo, cliente_id)
      VALUES (v_uid, left(btrim(a.dati->>'titolo'), 200), nullif(a.dati->>'descrizione', ''), (a.dati->>'data')::date,
        nullif(a.dati->>'ora', '')::time, nullif(a.dati->>'luogo', ''),
        (SELECT c.id FROM public.clienti c WHERE c.id = nullif(a.dati->>'cliente_id', '')::uuid AND c.deleted_at IS NULL))
      RETURNING id INTO v_id;
      v_esito := jsonb_build_object('evento_id', v_id);
    ELSIF p_tipo = 'promemoria_fatto' THEN
      UPDATE public.ai_promemoria SET stato = 'fatto' WHERE id = (a.dati->>'promemoria_id')::uuid AND user_id = v_uid RETURNING id INTO v_id;
      IF v_id IS NULL THEN RAISE EXCEPTION 'Promemoria non trovato'; END IF;
      v_esito := jsonb_build_object('promemoria_id', v_id, 'link', '/promemoria');
    ELSE
      DELETE FROM public.assistente_memoria WHERE id = (a.dati->>'memoria_id')::uuid AND user_id = v_uid RETURNING id INTO v_id;
      IF v_id IS NULL THEN RAISE EXCEPTION 'Memoria non trovata o di un altro profilo'; END IF;
      v_esito := jsonb_build_object('memoria_id', v_id);
    END IF;
    UPDATE public.assistente_azioni SET stato = 'eseguita', esito = v_esito, errore = NULL, eseguita_at = now() WHERE id = p_id RETURNING * INTO a;
  EXCEPTION WHEN OTHERS THEN
    -- L'effetto si annulla, il tentativo fallito resta nel registro.
    UPDATE public.assistente_azioni SET stato = 'errore', errore = left(SQLERRM, 300) WHERE id = p_id RETURNING * INTO a;
  END;
  RETURN to_jsonb(a);
END $$;
REVOKE ALL ON FUNCTION public.assistente_esegui(uuid, uuid, text, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assistente_esegui(uuid, uuid, text, jsonb, boolean) TO authenticated;

-- ── 5. Attività: interruzione e consumo ──────────────────────────────────────

CREATE OR REPLACE FUNCTION public.assistente_ferma(p_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ok boolean;
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  PERFORM set_config('assistente.sistema', '1', true);
  UPDATE public.assistente_processi SET stato = 'annullata', finito_at = now(), errore = 'Interrotta da te'
  WHERE id = p_id AND user_id = auth.uid() AND stato IN ('in_attesa','in_esecuzione');
  v_ok := FOUND;
  PERFORM set_config('assistente.sistema', '', true);
  RETURN v_ok;
END $$;
REVOKE ALL ON FUNCTION public.assistente_ferma(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assistente_ferma(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.assistente_uso()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH p AS (
    SELECT * FROM public.assistente_processi
    WHERE user_id = auth.uid() AND created_at >= (date_trunc('month', now() AT TIME ZONE 'Europe/Rome') AT TIME ZONE 'Europe/Rome')
  )
  SELECT jsonb_build_object(
    'oggi', public.assistente_uso_oggi(),
    'richieste_mese', count(*) FILTER (WHERE tipo = 'chat'),
    'chiamate_mese', coalesce(sum(chiamate_ai), 0),
    'token_ingresso', sum(token_ingresso), 'token_uscita', sum(token_uscita),
    'richieste_misurate', count(*) FILTER (WHERE token_ingresso IS NOT NULL),
    'costo', sum(costo),
    'tempo_medio_ms', round(avg(extract(epoch FROM (finito_at - iniziato_at)) * 1000) FILTER (WHERE tipo = 'chat' AND stato = 'completata'))
  ) FROM p;
$$;
REVOKE ALL ON FUNCTION public.assistente_uso() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assistente_uso() TO authenticated;

-- ── 6. Quadro della giornata (conteggi reali del CRM) ────────────────────────

CREATE OR REPLACE FUNCTION public.assistente_quadro_dati(p_uid uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public.agency_data_owner(p_uid); v_oggi date := (now() AT TIME ZONE 'Europe/Rome')::date; v_mezzanotte timestamptz := v_oggi::timestamp AT TIME ZONE 'Europe/Rome';
BEGIN
  RETURN jsonb_build_object(
    'data', v_oggi,
    'aggiornato_at', now(),
    'ordini_nuovi', (SELECT count(*) FROM public.ordini_contabili o WHERE o.user_id = v_owner AND o.created_at > now() - interval '24 hours'),
    'ordini_da_inviare', (SELECT count(*) FROM public.ordini_contabili o WHERE o.user_id = v_owner AND o.status = 'in_attesa' AND o.data_ordine >= v_oggi - 14
        AND NOT o.verificato_conferma AND NOT EXISTS (SELECT 1 FROM public.order_email_sends s WHERE s.ordine_id = o.id AND s.status = 'sent')),
    'ordini_da_verificare', (SELECT count(*) FROM public.ordini_contabili o WHERE o.user_id = v_owner AND NOT o.verificato_conferma AND o.data_ordine >= v_oggi - 60
        AND EXISTS (SELECT 1 FROM public.order_email_sends s WHERE s.ordine_id = o.id AND s.status = 'sent')),
    'appuntamenti_oggi', (SELECT count(*) FROM public.eventi e WHERE e.user_id = v_owner AND e.data = v_oggi),
    'promemoria_oggi', (SELECT count(*) FROM public.ai_promemoria p WHERE p.user_id = p_uid AND p.stato = 'da_fare' AND NOT p.senza_scadenza AND p.data_promemoria >= v_mezzanotte AND p.data_promemoria < v_mezzanotte + interval '1 day'),
    'promemoria_scaduti', (SELECT count(*) FROM public.ai_promemoria p WHERE p.user_id = p_uid AND p.stato = 'da_fare' AND NOT p.senza_scadenza AND p.data_promemoria < v_mezzanotte),
    'fatture_scadute', (SELECT count(*) FROM public.scadenziario_fatture f WHERE f.user_id = v_owner AND f.stato <> 'pagata' AND f.data_scadenza < v_oggi),
    'fatture_scadute_importo', (SELECT coalesce(sum(f.importo), 0) FROM public.scadenziario_fatture f WHERE f.user_id = v_owner AND f.stato <> 'pagata' AND f.data_scadenza < v_oggi),
    -- Clienti con almeno un ordine nell'ultimo anno e nessuno da oltre 60 giorni.
    'clienti_fermi', (SELECT count(*) FROM (SELECT o.cliente_id FROM public.ordini_contabili o JOIN public.clienti c ON c.id = o.cliente_id AND c.deleted_at IS NULL
        WHERE o.user_id = v_owner AND o.data_ordine > v_oggi - 365 GROUP BY o.cliente_id HAVING max(o.data_ordine) < v_oggi - 60) x),
    -- Ultimo controllo del motore riordini (reorder-alerts); assente = N/D.
    'riordini_in_ritardo', (SELECT (n.metadata->>'clienti_in_ritardo')::int FROM public.notifiche n
        WHERE n.recipient_id = p_uid AND n.categoria = 'riordino' AND n.metadata->>'tipo' = 'riepilogo_giornaliero' AND n.created_at > now() - interval '36 hours'
        ORDER BY n.created_at DESC LIMIT 1)
  );
END $$;
REVOKE ALL ON FUNCTION public.assistente_quadro_dati(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.assistente_quadro()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_agency_member(auth.uid()) THEN RAISE EXCEPTION 'Riservato ai membri dell''agenzia' USING ERRCODE = '42501'; END IF;
  RETURN public.assistente_quadro_dati(auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.assistente_quadro() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assistente_quadro() TO authenticated;

-- ── 7. Coda delle automazioni (worker su Railway) ────────────────────────────

-- Crea le attività dovute (una per automazione e giorno) e ne assegna UNA con
-- un lease di 3 minuti. Un worker riavviato lascia scadere il lease e l'attività
-- riparte; dopo 5 tentativi passa in errore. Finestra di recupero: 6 ore.
CREATE OR REPLACE FUNCTION public.assistente_lavori_prendi(p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid; v_loc timestamp := now() AT TIME ZONE 'Europe/Rome'; p public.assistente_processi; a public.assistente_automazioni;
BEGIN
  v_uid := public.agente_email_titolare(p_token);
  PERFORM set_config('assistente.sistema', '1', true);
  -- Il riepilogo del mattino esisteva già: resta attivo finché non lo si spegne.
  INSERT INTO public.assistente_automazioni (user_id, tipo) VALUES (v_uid, 'riepilogo') ON CONFLICT DO NOTHING;

  INSERT INTO public.assistente_processi (user_id, tipo, titolo, chiave, automazione)
  SELECT v_uid, 'automazione',
    CASE x.tipo WHEN 'riepilogo' THEN 'Riepilogo giornaliero' WHEN 'mail_senza_risposta' THEN 'Mail senza risposta'
      WHEN 'conferme' THEN 'Conferme da verificare' ELSE 'Clienti da ricontattare' END,
    x.tipo || ':' || to_char(v_loc, 'YYYY-MM-DD'), x.tipo
  FROM public.assistente_automazioni x
  WHERE x.user_id = v_uid AND x.attiva AND extract(isodow FROM v_loc)::int = ANY (x.giorni)
    AND v_loc >= v_loc::date + x.ora AND v_loc < v_loc::date + x.ora + interval '6 hours'
  ON CONFLICT (user_id, chiave) DO NOTHING;

  -- Automazione spenta dopo la programmazione: non parte.
  UPDATE public.assistente_processi q SET stato = 'annullata', finito_at = now(), errore = 'Automazione sospesa'
  WHERE q.user_id = v_uid AND q.tipo = 'automazione' AND q.stato = 'in_attesa'
    AND NOT EXISTS (SELECT 1 FROM public.assistente_automazioni x WHERE x.user_id = v_uid AND x.tipo = q.automazione AND x.attiva);
  UPDATE public.assistente_processi SET stato = 'errore', finito_at = now(), errore = coalesce(errore, 'Interrotta più volte dal riavvio del servizio')
  WHERE user_id = v_uid AND tipo = 'automazione' AND stato = 'in_esecuzione' AND lease_fino < now() AND tentativi >= 5;

  SELECT * INTO p FROM public.assistente_processi
  WHERE user_id = v_uid AND tipo = 'automazione' AND tentativi < 5
    AND ((stato = 'in_attesa' AND prossimo_tentativo <= now()) OR (stato = 'in_esecuzione' AND lease_fino < now()))
  ORDER BY prossimo_tentativo LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF p.id IS NULL THEN RETURN NULL; END IF;
  UPDATE public.assistente_processi SET stato = 'in_esecuzione', tentativi = tentativi + 1, lease_fino = now() + interval '3 minutes', iniziato_at = coalesce(iniziato_at, now())
  WHERE id = p.id RETURNING * INTO p;
  SELECT * INTO a FROM public.assistente_automazioni WHERE user_id = v_uid AND tipo = p.automazione;
  RETURN jsonb_build_object('id', p.id, 'tipo', p.automazione, 'tentativo', p.tentativi, 'opzioni', coalesce(a.opzioni, '{}'::jsonb), 'quadro', public.assistente_quadro_dati(v_uid));
END $$;
REVOKE ALL ON FUNCTION public.assistente_lavori_prendi(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.assistente_lavori_prendi(text) TO anon, authenticated;

-- Esito e notifica nella stessa transazione: mai due notifiche per la stessa
-- attività. p_tentativo evita che un worker lento chiuda il lavoro di un altro.
CREATE OR REPLACE FUNCTION public.assistente_lavoro_chiudi(p_token text, p_id uuid, p_tentativo integer, p_ok boolean, p_esito jsonb, p_titolo text, p_testo text, p_link text, p_errore text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid; p public.assistente_processi; i public.assistente_impostazioni; v_ora time := (now() AT TIME ZONE 'Europe/Rome')::time; v_silenzio boolean := false; v_oggi integer; v_n integer := 0;
BEGIN
  v_uid := public.agente_email_titolare(p_token);
  PERFORM set_config('assistente.sistema', '1', true);
  SELECT * INTO p FROM public.assistente_processi WHERE id = p_id AND user_id = v_uid AND tipo = 'automazione' FOR UPDATE;
  IF p.id IS NULL THEN RAISE EXCEPTION 'Attività non trovata'; END IF;
  IF p.stato <> 'in_esecuzione' OR p.tentativi <> p_tentativo THEN RETURN 'superata'; END IF;
  IF NOT p_ok THEN
    IF p.tentativi >= 5 THEN
      UPDATE public.assistente_processi SET stato = 'errore', finito_at = now(), lease_fino = NULL, errore = left(coalesce(p_errore, 'Errore'), 300) WHERE id = p.id;
      RETURN 'errore';
    END IF;
    UPDATE public.assistente_processi SET stato = 'in_attesa', lease_fino = NULL, prossimo_tentativo = now() + (interval '1 minute' * power(2, p.tentativi)), errore = left(coalesce(p_errore, 'Errore'), 300) WHERE id = p.id;
    RETURN 'riprova';
  END IF;
  IF p_link IS NOT NULL AND p_link !~ '^/[A-Za-z0-9/_?=&.-]*$' THEN RAISE EXCEPTION 'Collegamento non ammesso'; END IF;
  IF p_titolo IS NOT NULL THEN
    SELECT * INTO i FROM public.assistente_impostazioni WHERE user_id = v_uid;
    IF i.silenzio_dal IS NOT NULL AND i.silenzio_al IS NOT NULL THEN
      v_silenzio := CASE WHEN i.silenzio_dal <= i.silenzio_al THEN v_ora >= i.silenzio_dal AND v_ora < i.silenzio_al ELSE v_ora >= i.silenzio_dal OR v_ora < i.silenzio_al END;
    END IF;
    SELECT count(*) INTO v_oggi FROM public.notifiche n WHERE n.recipient_id = v_uid AND n.categoria = 'assistente' AND n.push_mode = 'push'
      AND n.created_at >= (date_trunc('day', now() AT TIME ZONE 'Europe/Rome') AT TIME ZONE 'Europe/Rome');
    -- In silenzio o oltre il massimo la notifica resta nell'app, senza push.
    v_silenzio := v_silenzio OR v_oggi >= coalesce(i.max_notifiche_giorno, 6);
    v_n := public.enqueue_notifica('assistente_' || p.chiave, 'assistente', ARRAY[v_uid], left(p_titolo, 120), left(coalesce(p_testo, ''), 240),
      coalesce(p_link, '/assistente?vista=attivita'), NULL, NULL, NULL, NULL, NULL, NULL, jsonb_build_object('fonte', 'assistente', 'attivita', p.id),
      CASE WHEN v_silenzio THEN 'silenzioso' ELSE 'push' END);
  END IF;
  UPDATE public.assistente_processi SET stato = 'completata', finito_at = now(), lease_fino = NULL, errore = NULL,
    esito = coalesce(p_esito, '{}'::jsonb) || jsonb_build_object('notifica', CASE WHEN p_titolo IS NULL THEN 'niente_da_dire' WHEN v_n = 0 THEN 'non_inviata' WHEN v_silenzio THEN 'solo_app' ELSE 'inviata' END)
  WHERE id = p.id;
  RETURN 'completata';
END $$;
REVOKE ALL ON FUNCTION public.assistente_lavoro_chiudi(text, uuid, integer, boolean, jsonb, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.assistente_lavoro_chiudi(text, uuid, integer, boolean, jsonb, text, text, text, text) TO anon, authenticated;
