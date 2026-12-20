-- 0059 · Assistente AMG (richiesta del 20/12/2026): chat globale con
-- consultazione dei dati reali del CRM e delle mail, azioni proposte che
-- l'agente conferma, invio di email solo dopo approvazione.
--
-- Tabelle PERSONALI come ai_promemoria (0033) e chat_cliente_messaggi (0053):
-- niente riscrittura verso il titolare dell'agenzia, ogni riga è visibile solo
-- a chi l'ha scritta, anche agli amministratori.
--   assistente_conversazioni  cronologia delle chat
--   assistente_messaggi       messaggi, fonti consultate e azioni proposte
--   assistente_memoria        cose che l'agente ha chiesto ESPLICITAMENTE di
--                             ricordare (mai supposizioni del modello)
--   assistente_azioni         registro delle operazioni eseguite: l'id è la
--                             chiave di idempotenza (doppio tocco o rete
--                             instabile non ripetono l'operazione)
-- In più:
--   agente_email_notifica()   notifica del riepilogo del mattino dal worker
--                             agente email (stessa chiave di collegamento,
--                             una sola notifica per evento)
--
-- SOLO AGGIUNTE: nessuna tabella, dato, regola o funzione esistente cambia.
-- Rollback (in quest'ordine):
--   DROP FUNCTION IF EXISTS public.agente_email_notifica(text, text, text, text, text);
--   DROP FUNCTION IF EXISTS public.assistente_uso_oggi();
--   DROP TABLE IF EXISTS public.assistente_azioni, public.assistente_memoria,
--     public.assistente_messaggi, public.assistente_conversazioni;
--   DROP FUNCTION IF EXISTS public.assistente_guard();

CREATE TABLE IF NOT EXISTS public.assistente_conversazioni (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  titolo text NOT NULL DEFAULT 'Nuova conversazione' CHECK (length(titolo) <= 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assistente_conversazioni_recenti_idx ON public.assistente_conversazioni (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.assistente_messaggi (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversazione_id uuid NOT NULL REFERENCES public.assistente_conversazioni(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  ruolo text NOT NULL CHECK (ruolo IN ('utente','assistente')),
  testo text NOT NULL CHECK (length(testo) <= 12000),
  -- Fonti consultate: [{ etichetta, tipo, id, link }]
  fonti jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- Azioni proposte: [{ id, tipo, stato, dati }] (stato aggiornato dall'app)
  proposte jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assistente_messaggi_conv_idx ON public.assistente_messaggi (conversazione_id, created_at);
CREATE INDEX IF NOT EXISTS assistente_messaggi_uso_idx ON public.assistente_messaggi (user_id, created_at DESC) WHERE ruolo = 'assistente';

CREATE TABLE IF NOT EXISTS public.assistente_memoria (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('preferenza','stile_email','correzione','fatto')),
  testo text NOT NULL CHECK (length(testo) BETWEEN 3 AND 500),
  attiva boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assistente_memoria_utente_idx ON public.assistente_memoria (user_id, attiva, created_at DESC);

CREATE TABLE IF NOT EXISTS public.assistente_azioni (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  conversazione_id uuid REFERENCES public.assistente_conversazioni(id) ON DELETE SET NULL,
  tipo text NOT NULL CHECK (tipo IN ('promemoria','email','memoria','abbina_conferma')),
  stato text NOT NULL DEFAULT 'in_esecuzione' CHECK (stato IN ('in_esecuzione','eseguita','errore','incerta','annullata')),
  -- Cosa è stato chiesto (destinatari, oggetto, testo, mail di partenza, ...).
  dati jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Esito confermato dal server (id del promemoria, id Gmail, ...).
  esito jsonb NOT NULL DEFAULT '{}'::jsonb,
  errore text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  eseguita_at timestamptz
);
CREATE INDEX IF NOT EXISTS assistente_azioni_utente_idx ON public.assistente_azioni (user_id, created_at DESC);

-- Permessi: solo utenti autenticati, solo righe proprie
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['assistente_conversazioni','assistente_messaggi','assistente_memoria','assistente_azioni'] LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "Own rows read" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Own rows read" ON public.%I FOR SELECT TO authenticated USING (user_id = auth.uid())', t);
    EXECUTE format('DROP POLICY IF EXISTS "Own rows create" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Own rows create" ON public.%I FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid())', t);
    EXECUTE format('DROP POLICY IF EXISTS "Own rows update" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Own rows update" ON public.%I FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())', t);
    EXECUTE format('DROP POLICY IF EXISTS "Own rows delete" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Own rows delete" ON public.%I FOR DELETE TO authenticated USING (user_id = auth.uid())', t);
  END LOOP;
END $$;

-- Il proprietario è sempre l'utente collegato e non si cambia; un messaggio
-- appartiene a una conversazione dello stesso utente. Nel registro azioni,
-- tipo e dati richiesti non cambiano dopo l'inserimento (cambiano solo stato
-- ed esito).
CREATE OR REPLACE FUNCTION public.assistente_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  -- I campi propri di una tabella si leggono solo dentro il suo blocco
  -- (PL/pgSQL non salta le condizioni: NEW.campo inesistente darebbe errore).
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL THEN
      NEW.user_id := auth.uid();
    END IF;
    IF TG_TABLE_NAME = 'assistente_messaggi' THEN
      IF NOT EXISTS (SELECT 1 FROM public.assistente_conversazioni c WHERE c.id = NEW.conversazione_id AND c.user_id = NEW.user_id) THEN
        RAISE EXCEPTION 'Conversazione non trovata';
      END IF;
    END IF;
  ELSE
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'Il proprietario non può essere cambiato';
    END IF;
    IF TG_TABLE_NAME = 'assistente_messaggi' THEN
      IF NEW.conversazione_id IS DISTINCT FROM OLD.conversazione_id OR NEW.ruolo IS DISTINCT FROM OLD.ruolo
         OR NEW.testo IS DISTINCT FROM OLD.testo OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'Un messaggio non si modifica: si aggiorna solo lo stato delle azioni';
      END IF;
    ELSIF TG_TABLE_NAME = 'assistente_azioni' THEN
      IF NEW.tipo IS DISTINCT FROM OLD.tipo OR NEW.dati IS DISTINCT FROM OLD.dati THEN
        RAISE EXCEPTION 'Un''operazione registrata non si modifica';
      END IF;
    END IF;
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['assistente_conversazioni','assistente_messaggi','assistente_memoria','assistente_azioni'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS aaa_assistente_guard ON public.%I', t);
    EXECUTE format('CREATE TRIGGER aaa_assistente_guard BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.assistente_guard()', t);
  END LOOP;
END $$;

-- Risposte dell'assistente date oggi (Europe/Rome) all'utente collegato: tetto giornaliero dei costi AI.
CREATE OR REPLACE FUNCTION public.assistente_uso_oggi()
RETURNS integer LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT count(*)::int FROM public.assistente_messaggi
  WHERE user_id = auth.uid() AND ruolo = 'assistente'
    AND created_at >= (date_trunc('day', now() AT TIME ZONE 'Europe/Rome') AT TIME ZONE 'Europe/Rome');
$$;
REVOKE ALL ON FUNCTION public.assistente_uso_oggi() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assistente_uso_oggi() TO authenticated;

-- Notifica personale dal worker agente email (riepilogo del mattino).
-- Solo al titolare collegato, categoria esistente 'agente_email', evento
-- obbligatoriamente "assistente_riepilogo:<data>": una notifica al giorno.
CREATE OR REPLACE FUNCTION public.agente_email_notifica(p_token text, p_evento text, p_titolo text, p_testo text, p_link text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_tit uuid; v_n integer;
BEGIN
  v_tit := public.agente_email_titolare(p_token);
  IF p_evento !~ '^assistente_riepilogo:\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'Evento non ammesso'; END IF;
  IF p_link IS NOT NULL AND p_link !~ '^/[A-Za-z0-9/_?=&.-]*$' THEN RAISE EXCEPTION 'Collegamento non ammesso'; END IF;
  v_n := public.enqueue_notifica(p_evento, 'agente_email', ARRAY[v_tit], left(coalesce(p_titolo, 'Assistente AMG'), 120),
    left(coalesce(p_testo, ''), 240), coalesce(p_link, '/assistente'), NULL, NULL, NULL, NULL, NULL, NULL,
    jsonb_build_object('fonte', 'assistente'), 'push');
  RETURN CASE WHEN v_n > 0 THEN 'inviata' ELSE 'gia_inviata' END;
END $$;
REVOKE ALL ON FUNCTION public.agente_email_notifica(text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agente_email_notifica(text, text, text, text, text) TO anon, authenticated;
