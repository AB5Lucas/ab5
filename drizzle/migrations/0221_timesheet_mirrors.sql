-- Espelhos de ponto lidos dos PDFs agrupados do RH (FOPAG/<AAAA>/<MMAAAA>/Espelhos_agrupados e
-- INTERMITENTES/Espelhos_agrupados), um registro por pessoa e período do espelho, em minutos.
-- cycle_month = mês do ciclo 26–25 (pasta MMAAAA). Usado em Remuneração (horas apontadas × espelho) e na aba
-- Comparativo (/relatorios/comparativo). A leitura do PDF é feita no navegador e gravada aqui (reimportar troca o mês).
CREATE TABLE IF NOT EXISTS public.timesheet_mirrors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_month text NOT NULL CHECK (cycle_month ~ '^\d{4}-\d{2}$'),
  kind text NOT NULL CHECK (kind IN ('efetivo','intermitente')),
  registration_number text NOT NULL,
  name text NOT NULL,
  collaborator_id uuid REFERENCES public.collaborators(id) ON DELETE SET NULL,
  period_start date,
  period_end date,
  normal_min integer NOT NULL DEFAULT 0,
  he60_min integer NOT NULL DEFAULT 0,
  he100_min integer NOT NULL DEFAULT 0,
  abonadas_min integer NOT NULL DEFAULT 0,
  dsr_min integer NOT NULL DEFAULT 0,
  days_worked integer NOT NULL DEFAULT 0,
  source_file text,
  imported_at timestamptz NOT NULL DEFAULT now(),
  imported_by uuid DEFAULT auth.uid()
);
CREATE UNIQUE INDEX IF NOT EXISTS timesheet_mirrors_uniq ON public.timesheet_mirrors (cycle_month, kind, registration_number, period_start);
CREATE INDEX IF NOT EXISTS timesheet_mirrors_month ON public.timesheet_mirrors (cycle_month);

ALTER TABLE public.timesheet_mirrors ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS timesheet_mirrors_select ON public.timesheet_mirrors;
CREATE POLICY timesheet_mirrors_select ON public.timesheet_mirrors FOR SELECT TO authenticated
  USING (public.can_access_page('/relatorios/comparativo'));
DROP POLICY IF EXISTS timesheet_mirrors_write ON public.timesheet_mirrors;
CREATE POLICY timesheet_mirrors_write ON public.timesheet_mirrors FOR ALL TO authenticated
  USING (public.can_access_page('/relatorios/comparativo'))
  WITH CHECK (public.can_access_page('/relatorios/comparativo'));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.timesheet_mirrors TO authenticated;

-- Acesso à aba nova igual ao de Premiações (/fechamento): copia as regras por perfil e por pessoa.
INSERT INTO public.role_page_access (role, path, allowed, updated_at)
  SELECT role, '/relatorios/comparativo', allowed, now() FROM public.role_page_access r
  WHERE r.path = '/fechamento'
    AND NOT EXISTS (SELECT 1 FROM public.role_page_access x WHERE x.role = r.role AND x.path = '/relatorios/comparativo');
INSERT INTO public.user_page_access (user_id, path, allowed, updated_at)
  SELECT user_id, '/relatorios/comparativo', allowed, now() FROM public.user_page_access u
  WHERE u.path = '/fechamento'
    AND NOT EXISTS (SELECT 1 FROM public.user_page_access x WHERE x.user_id = u.user_id AND x.path = '/relatorios/comparativo');
