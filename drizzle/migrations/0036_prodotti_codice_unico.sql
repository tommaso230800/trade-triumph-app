-- Blocco permanente dei doppioni di codice prodotto (richiesto dall'agente il 03/12/2026).
-- Un codice può esistere UNA sola volta tra i prodotti attivi (non nel cestino)
-- della stessa azienda. Il confronto usa il codice normalizzato, come nell'app
-- (src/lib/codiceProdotto.ts): minuscole, solo lettere e numeri, senza zeri
-- iniziali. Vale per ogni inserimento: import PDF, import ordini, nuovo
-- prodotto rapido, modifica prodotto.
--
-- Se oggi esistono già doppioni, l'indice NON viene creato e niente si rompe:
-- l'app li mostra, l'agente li unisce con "Unifica prodotti" e poi attiva il
-- blocco dall'app (funzione attiva_blocco_codici_prodotti). Nessun dato viene
-- modificato o cancellato da questa migrazione.

CREATE OR REPLACE FUNCTION public.norm_codice_prodotto(c text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT nullif(ltrim(regexp_replace(lower(c), '[^a-z0-9]', '', 'g'), '0'), '')
$$;

-- Vero se l'indice unico esiste già.
CREATE OR REPLACE FUNCTION public.stato_blocco_codici_prodotti()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND tablename = 'prodotti' AND indexname = 'prodotti_codice_unico'
  )
$$;

-- Crea l'indice solo se non ci sono doppioni. Risponde:
-- 'attivo' (c'era già), 'attivato' (creato ora) oppure 'doppioni:N' (N gruppi da unire prima).
CREATE OR REPLACE FUNCTION public.attiva_blocco_codici_prodotti()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_doppi integer;
BEGIN
  IF public.stato_blocco_codici_prodotti() THEN
    RETURN 'attivo';
  END IF;
  SELECT count(*) INTO v_doppi FROM (
    SELECT 1 FROM public.prodotti
    WHERE deleted_at IS NULL AND public.norm_codice_prodotto(codice) IS NOT NULL
    GROUP BY azienda_id, public.norm_codice_prodotto(codice)
    HAVING count(*) > 1
  ) d;
  IF v_doppi > 0 THEN
    RETURN 'doppioni:' || v_doppi;
  END IF;
  CREATE UNIQUE INDEX IF NOT EXISTS prodotti_codice_unico
    ON public.prodotti (azienda_id, public.norm_codice_prodotto(codice))
    WHERE deleted_at IS NULL AND codice IS NOT NULL AND public.norm_codice_prodotto(codice) IS NOT NULL;
  RETURN 'attivato';
END
$$;

REVOKE ALL ON FUNCTION public.stato_blocco_codici_prodotti() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.attiva_blocco_codici_prodotti() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stato_blocco_codici_prodotti() TO authenticated;
GRANT EXECUTE ON FUNCTION public.attiva_blocco_codici_prodotti() TO authenticated;

-- Attivazione subito, se il catalogo è già pulito.
SELECT public.attiva_blocco_codici_prodotti();
