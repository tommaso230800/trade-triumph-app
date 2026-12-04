-- Posta di lavoro (richiesta dell'agente il 03/12/2026).
-- L'app legge la casella Gmail di lavoro di UN solo profilo (username "tommaso",
-- casella tommasosalti@gmail.com: stessa regola di send-order-email/senders.ts),
-- classifica ogni email e la collega ad azienda, cliente e ordine.
--
-- Come ai_promemoria (0033), questi dati sono PERSONALI: niente riscrittura
-- verso il titolare dell'agenzia, ogni riga è visibile solo a chi la possiede,
-- anche agli amministratori. Le righe le scrive solo la funzione server
-- `posta-lavoro` (service role); l'utente può solo leggerle e aggiornarne lo
-- stato (fatta / ignorata / collegamenti corretti a mano).
--
-- Solo aggiunte: nessuna tabella, dato o regola esistente viene modificata,
-- tranne l'elenco delle categorie di notifica (si aggiunge "posta").

-- 1. Email lette
CREATE TABLE IF NOT EXISTS public.posta_lavoro (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  casella text NOT NULL,
  gmail_id text NOT NULL,
  thread_id text,
  message_id text,
  mittente_email text,
  mittente_nome text,
  destinatari text,
  oggetto text,
  anteprima text,
  corpo text,
  ricevuta_at timestamptz NOT NULL,
  categoria text NOT NULL DEFAULT 'da_classificare' CHECK (categoria IN (
    'da_classificare','conferma_ordine','ordine_cliente','canvass','listino','promemoria',
    'provvigioni','fattura','statistiche','altro_lavoro','non_lavoro')),
  riepilogo text,
  azienda_id uuid REFERENCES public.aziende(id) ON DELETE SET NULL,
  cliente_id uuid REFERENCES public.clienti(id) ON DELETE SET NULL,
  ordine_id uuid REFERENCES public.ordini(id) ON DELETE SET NULL,
  conferma_id uuid REFERENCES public.ordini_conferme(id) ON DELETE SET NULL,
  urgente boolean NOT NULL DEFAULT false,
  motivo_urgenza text,
  dati jsonb NOT NULL DEFAULT '{}'::jsonb,
  stato text NOT NULL DEFAULT 'da_rivedere' CHECK (stato IN ('da_rivedere','fatta','ignorata','errore')),
  esito text,
  errore text,
  letta boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, gmail_id)
);
CREATE INDEX IF NOT EXISTS posta_lavoro_user_ricevuta_idx ON public.posta_lavoro (user_id, ricevuta_at DESC);
CREATE INDEX IF NOT EXISTS posta_lavoro_user_stato_idx ON public.posta_lavoro (user_id, stato);

-- 2. Allegati (file nel bucket privato posta-lavoro, cartella = user_id)
CREATE TABLE IF NOT EXISTS public.posta_lavoro_allegati (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  posta_id uuid NOT NULL REFERENCES public.posta_lavoro(id) ON DELETE CASCADE,
  nome_file text NOT NULL,
  mime_type text,
  dimensione integer,
  storage_path text,
  saltato_motivo text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS posta_lavoro_allegati_posta_idx ON public.posta_lavoro_allegati (posta_id);

-- 3. Stato della lettura (una riga per profilo)
CREATE TABLE IF NOT EXISTS public.posta_lavoro_stato (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  casella text NOT NULL,
  ultimo_controllo timestamptz,
  ultima_ricevuta timestamptz,
  ultimo_esito text,
  ultimo_errore text,
  riepilogo_inviato_il date,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Permessi: solo utenti autenticati, solo righe proprie
REVOKE ALL ON public.posta_lavoro, public.posta_lavoro_allegati, public.posta_lavoro_stato FROM anon;
GRANT SELECT, UPDATE ON public.posta_lavoro TO authenticated;
GRANT SELECT ON public.posta_lavoro_allegati TO authenticated;
GRANT SELECT ON public.posta_lavoro_stato TO authenticated;
GRANT ALL ON public.posta_lavoro, public.posta_lavoro_allegati, public.posta_lavoro_stato TO service_role;

ALTER TABLE public.posta_lavoro ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posta_lavoro_allegati ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posta_lavoro_stato ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Own work mail read" ON public.posta_lavoro;
CREATE POLICY "Own work mail read" ON public.posta_lavoro FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Own work mail update" ON public.posta_lavoro;
CREATE POLICY "Own work mail update" ON public.posta_lavoro FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "Own work mail attachments read" ON public.posta_lavoro_allegati;
CREATE POLICY "Own work mail attachments read" ON public.posta_lavoro_allegati FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Own work mail state read" ON public.posta_lavoro_stato;
CREATE POLICY "Own work mail state read" ON public.posta_lavoro_stato FOR SELECT TO authenticated USING (user_id = auth.uid());

-- L'utente non può spostare una riga a un altro profilo né cambiarne l'origine.
CREATE OR REPLACE FUNCTION public.posta_lavoro_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  IF auth.uid() IS NOT NULL THEN
    NEW.user_id := OLD.user_id;
    NEW.casella := OLD.casella;
    NEW.gmail_id := OLD.gmail_id;
    NEW.ricevuta_at := OLD.ricevuta_at;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS posta_lavoro_guard ON public.posta_lavoro;
CREATE TRIGGER posta_lavoro_guard BEFORE UPDATE ON public.posta_lavoro
  FOR EACH ROW EXECUTE FUNCTION public.posta_lavoro_guard();

-- 5. Bucket privato per gli allegati: lettura solo della propria cartella
INSERT INTO storage.buckets (id, name, public) VALUES ('posta-lavoro', 'posta-lavoro', false) ON CONFLICT (id) DO NOTHING;
DROP POLICY IF EXISTS "Own work mail files read" ON storage.objects;
CREATE POLICY "Own work mail files read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'posta-lavoro' AND auth.uid()::text = (storage.foldername(name))[1]);

-- 6. Categoria di notifica "posta" (email urgenti e riepilogo giornaliero).
-- Le categorie esistenti restano invariate (stesso schema di 0030).
ALTER TABLE public.notifiche DROP CONSTRAINT IF EXISTS notifiche_categoria_check;
ALTER TABLE public.notifiche ADD CONSTRAINT notifiche_categoria_check
  CHECK (categoria IN ('nuovo_ordine','ordine_inviato','riordino','test','promemoria','posta'));
ALTER TABLE public.notifiche_preferenze DROP CONSTRAINT IF EXISTS notifiche_preferenze_categoria_check;
ALTER TABLE public.notifiche_preferenze ADD CONSTRAINT notifiche_preferenze_categoria_check
  CHECK (categoria IN ('nuovo_ordine','ordine_inviato','riordino','promemoria','posta'));
