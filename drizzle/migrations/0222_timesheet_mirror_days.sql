-- Espelho de ponto dia a dia (tabela diária do PDF), ligado a timesheet_mirrors. Permite separar no Comparativo:
-- abonos (dia pago sem trabalho: abono, folga compensatória, atestado, ASO, declaração, aviso de demitido),
-- ponto batido sem nenhum apontamento no HUB (sem escala e sem RDO: treinamentos, motorista etc.) e a diferença
-- real entre RDO e ponto. day_kind: 'trabalho' (marcações), 'abono' (pago sem trabalho), 'folga' (sem horas).
CREATE TABLE IF NOT EXISTS public.timesheet_mirror_days (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mirror_id uuid NOT NULL REFERENCES public.timesheet_mirrors(id) ON DELETE CASCADE,
  work_date date NOT NULL,
  mark text,
  justification text,
  day_kind text NOT NULL DEFAULT 'trabalho' CHECK (day_kind IN ('trabalho','abono','folga')),
  normal_min integer NOT NULL DEFAULT 0,
  extra_min integer NOT NULL DEFAULT 0,
  holiday_min integer NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS timesheet_mirror_days_uniq ON public.timesheet_mirror_days (mirror_id, work_date);

ALTER TABLE public.timesheet_mirror_days ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS timesheet_mirror_days_select ON public.timesheet_mirror_days;
CREATE POLICY timesheet_mirror_days_select ON public.timesheet_mirror_days FOR SELECT TO authenticated
  USING (public.can_access_page('/relatorios/comparativo'));
DROP POLICY IF EXISTS timesheet_mirror_days_write ON public.timesheet_mirror_days;
CREATE POLICY timesheet_mirror_days_write ON public.timesheet_mirror_days FOR ALL TO authenticated
  USING (public.can_access_page('/relatorios/comparativo'))
  WITH CHECK (public.can_access_page('/relatorios/comparativo'));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.timesheet_mirror_days TO authenticated;
