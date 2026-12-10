-- Chat per cliente con l'assistente AI (richiesta dell'agente il 10/12/2026).
-- Ogni cliente ha la sua conversazione: l'agente scrive o detta, l'AI risponde
-- e salva subito promemoria, appuntamenti, note e resoconti visita nelle
-- tabelle che esistono già (ai_promemoria, eventi, client_notes,
-- client_visits). Qui si conservano solo i messaggi e, per ogni risposta,
-- l'elenco di ciò che è stato salvato (azioni), così dalla chat si può
-- aprire o annullare ogni salvataggio.
--
-- Come ai_promemoria (0033) e posta_lavoro (0039) i messaggi sono PERSONALI:
-- niente riscrittura verso il titolare dell'agenzia, ogni riga è visibile solo
-- a chi l'ha scritta, anche agli amministratori.
--
-- Solo aggiunte: nessuna tabella, dato o regola esistente viene modificata.

CREATE TABLE IF NOT EXISTS public.chat_cliente_messaggi (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  cliente_id uuid NOT NULL REFERENCES public.clienti(id) ON DELETE CASCADE,
  ruolo text NOT NULL CHECK (ruolo IN ('utente','assistente')),
  testo text NOT NULL CHECK (length(testo) <= 8000),
  -- [{ tipo, stato, record_id, titolo, dettaglio, dati }]
  azioni jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_cliente_messaggi_cliente_idx
  ON public.chat_cliente_messaggi (user_id, cliente_id, created_at);
CREATE INDEX IF NOT EXISTS chat_cliente_messaggi_recenti_idx
  ON public.chat_cliente_messaggi (user_id, created_at DESC);

-- Permessi: solo utenti autenticati, solo righe proprie
REVOKE ALL ON public.chat_cliente_messaggi FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_cliente_messaggi TO authenticated;
GRANT ALL ON public.chat_cliente_messaggi TO service_role;

ALTER TABLE public.chat_cliente_messaggi ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own client chat read" ON public.chat_cliente_messaggi;
CREATE POLICY "Own client chat read" ON public.chat_cliente_messaggi
  FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Own client chat create" ON public.chat_cliente_messaggi;
CREATE POLICY "Own client chat create" ON public.chat_cliente_messaggi
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "Own client chat update" ON public.chat_cliente_messaggi;
CREATE POLICY "Own client chat update" ON public.chat_cliente_messaggi
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "Own client chat delete" ON public.chat_cliente_messaggi;
CREATE POLICY "Own client chat delete" ON public.chat_cliente_messaggi
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- Il proprietario è sempre l'utente collegato e non si cambia; cliente, ruolo
-- e data del messaggio restano quelli originali (si aggiorna solo lo stato
-- delle azioni, per "Annulla").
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
      NEW.cliente_id := OLD.cliente_id;
      NEW.ruolo := OLD.ruolo;
      NEW.created_at := OLD.created_at;
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS aaa_chat_cliente_guard ON public.chat_cliente_messaggi;
CREATE TRIGGER aaa_chat_cliente_guard BEFORE INSERT OR UPDATE ON public.chat_cliente_messaggi
  FOR EACH ROW EXECUTE FUNCTION public.chat_cliente_guard();
