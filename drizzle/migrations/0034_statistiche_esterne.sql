-- Statistiche di vendita importate dalle aziende (manuali o da PDF/Excel).
-- NON sono ordini: ogni riga è il fatturato progressivo di un cliente con
-- un'azienda dal "periodo_dal" fino al "periodo_al". L'app ne ricava le
-- voci di fatturato per statistiche e provvigioni; la tabella ordini non
-- viene mai toccata.
CREATE TABLE IF NOT EXISTS public.statistiche_esterne (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  azienda_id uuid NOT NULL REFERENCES public.aziende(id) ON DELETE CASCADE,
  cliente_id uuid NOT NULL REFERENCES public.clienti(id) ON DELETE CASCADE,
  periodo_dal date NOT NULL,
  periodo_al date NOT NULL,
  fatturato numeric(14,2) NOT NULL,
  fonte text NOT NULL DEFAULT 'manuale',
  import_id uuid,
  nome_cliente_documento text,
  note text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT statistiche_esterne_fatturato_check CHECK (fatturato >= 0),
  CONSTRAINT statistiche_esterne_periodo_check CHECK (periodo_al >= periodo_dal),
  CONSTRAINT statistiche_esterne_fonte_check CHECK (fonte IN ('manuale', 'pdf', 'excel')),
  CONSTRAINT statistiche_esterne_unica UNIQUE (azienda_id, cliente_id, periodo_dal, periodo_al)
);

COMMENT ON TABLE public.statistiche_esterne IS 'Fatturato progressivo cliente×azienda importato dalle statistiche dell''azienda. Non crea ordini.';

CREATE INDEX IF NOT EXISTS statistiche_esterne_azienda_idx ON public.statistiche_esterne (azienda_id, periodo_al);
CREATE INDEX IF NOT EXISTS statistiche_esterne_cliente_idx ON public.statistiche_esterne (cliente_id, periodo_al);

-- Stesso spazio dati condiviso dell'agenzia (come clienti, aziende, ordini).
DROP TRIGGER IF EXISTS aaa_agency_data_owner ON public.statistiche_esterne;
CREATE TRIGGER aaa_agency_data_owner BEFORE INSERT OR UPDATE OF user_id ON public.statistiche_esterne
  FOR EACH ROW EXECUTE FUNCTION public.agency_assign_data_owner();

DROP TRIGGER IF EXISTS statistiche_esterne_updated_at ON public.statistiche_esterne;
CREATE TRIGGER statistiche_esterne_updated_at BEFORE UPDATE ON public.statistiche_esterne
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

REVOKE ALL ON public.statistiche_esterne FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.statistiche_esterne TO authenticated;
GRANT ALL ON public.statistiche_esterne TO service_role;

ALTER TABLE public.statistiche_esterne ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Agency shared all" ON public.statistiche_esterne;
CREATE POLICY "Agency shared all" ON public.statistiche_esterne FOR ALL TO authenticated
  USING (public.is_agency_member(auth.uid()) AND public.is_agency_member(user_id))
  WITH CHECK (public.is_agency_member(auth.uid()) AND public.is_agency_member(user_id));
DROP POLICY IF EXISTS "Own rows all" ON public.statistiche_esterne;
CREATE POLICY "Own rows all" ON public.statistiche_esterne FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
