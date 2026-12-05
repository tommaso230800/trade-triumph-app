-- 0043 · Provenienza delle conferme d'ordine (manuale / da email).
-- La migrazione supabase 20260728074804 aggiungeva questa colonna ma in
-- produzione non è mai stata applicata: faceva riferimento a email_import_log,
-- tabella che non esiste. Senza la colonna l'agente email non può salvare le
-- conferme ("column fonte of relation ordini_conferme does not exist").
-- SOLO AGGIUNTE: le conferme esistenti diventano 'manuale' (il significato di
-- oggi), l'app continua a funzionare uguale. Nessun riferimento ad altre tabelle.
ALTER TABLE public.ordini_conferme
  ADD COLUMN IF NOT EXISTS fonte TEXT NOT NULL DEFAULT 'manuale';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ordini_conferme_fonte_check') THEN
    ALTER TABLE public.ordini_conferme ADD CONSTRAINT ordini_conferme_fonte_check CHECK (fonte IN ('manuale','email'));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_ordini_conferme_fonte
  ON public.ordini_conferme(user_id, fonte, verificato_manualmente);
