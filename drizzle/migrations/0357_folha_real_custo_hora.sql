-- Folha real (22/12/2026, pedido do usuário): o extrato mensal do Domínio ("114-Extrato Mensal.pdf" da pasta do mês do
-- FOPAG) é lido no navegador e gravado aqui por import_payroll_month (só admin).
-- payroll_months: totais do mês (custo real da folha por grupo) e conferência do arquivo. Só admin lê.
-- payroll_people: uma linha por empregado (rubricas, custo do trabalho, horas equivalentes pagas, custo real/h). Só admin lê.
-- payroll_hourly: custo real por hora equivalente de cada colaborador no mês; a MO dos serviços usa esse valor no lugar
-- de valor hora × 2,6 (results-engine). Leitura igual à de collaborator_rate_history.
CREATE TABLE IF NOT EXISTS public.payroll_months (
  ym text PRIMARY KEY CHECK (ym ~ '^\d{4}-\d{2}$'),
  calc text NOT NULL,
  file_name text,
  file_modified timestamptz,
  totals jsonb NOT NULL,
  checks jsonb,
  imported_at timestamptz NOT NULL DEFAULT now(),
  imported_by uuid
);
CREATE TABLE IF NOT EXISTS public.payroll_people (
  ym text NOT NULL REFERENCES public.payroll_months(ym) ON DELETE CASCADE,
  emp_code integer NOT NULL,
  collaborator_id uuid REFERENCES public.collaborators(id) ON DELETE SET NULL,
  cpf text,
  name text,
  vinculo text,
  situacao text,
  cc integer,
  cargo text,
  salary numeric,
  proventos numeric,
  base_inss numeric,
  fgts numeric,
  work_pay numeric,
  work_cost numeric,
  other_pay numeric,
  paid_eq_hours numeric,
  hourly_cost numeric,
  rubrics jsonb,
  PRIMARY KEY (ym, emp_code)
);
CREATE TABLE IF NOT EXISTS public.payroll_hourly (
  collaborator_id uuid NOT NULL REFERENCES public.collaborators(id) ON DELETE CASCADE,
  ym text NOT NULL,
  hourly_cost numeric NOT NULL,
  PRIMARY KEY (collaborator_id, ym)
);
ALTER TABLE public.payroll_months ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_people ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_hourly ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS payroll_months_select ON public.payroll_months;
CREATE POLICY payroll_months_select ON public.payroll_months FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS payroll_people_select ON public.payroll_people;
CREATE POLICY payroll_people_select ON public.payroll_people FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS payroll_hourly_select ON public.payroll_hourly;
CREATE POLICY payroll_hourly_select ON public.payroll_hourly FOR SELECT TO authenticated USING ((SELECT public.is_active_user()));
GRANT SELECT ON public.payroll_months, public.payroll_people, public.payroll_hourly TO authenticated;

-- Grava um mês inteiro (substitui o que havia). Colaborador pelo CPF (só dígitos; o ativo primeiro).
-- Custo/h só para quem teve ao menos 8 horas equivalentes pagas no mês (menos que isso, a MO segue valor hora × 2,6).
CREATE OR REPLACE FUNCTION public.import_payroll_month(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_ym text := p->>'ym';
  v_people integer;
  v_matched integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Só administradores importam a folha'; END IF;
  IF v_ym IS NULL OR v_ym !~ '^\d{4}-\d{2}$' THEN RAISE EXCEPTION 'Mês inválido'; END IF;
  IF coalesce(p->>'calc', '') <> 'Folha Mensal' THEN RAISE EXCEPTION 'O arquivo não é o extrato da Folha Mensal'; END IF;
  IF jsonb_typeof(p->'people') <> 'array' OR jsonb_array_length(p->'people') = 0 THEN RAISE EXCEPTION 'Extrato sem empregados'; END IF;
  DELETE FROM public.payroll_hourly WHERE ym = v_ym;
  DELETE FROM public.payroll_months WHERE ym = v_ym;
  INSERT INTO public.payroll_months (ym, calc, file_name, file_modified, totals, checks, imported_by)
  VALUES (v_ym, p->>'calc', p->>'file_name', nullif(p->>'file_modified', '')::timestamptz, coalesce(p->'totals', '{}'::jsonb), p->'checks', auth.uid());
  INSERT INTO public.payroll_people (ym, emp_code, collaborator_id, cpf, name, vinculo, situacao, cc, cargo, salary, proventos, base_inss, fgts,
    work_pay, work_cost, other_pay, paid_eq_hours, hourly_cost, rubrics)
  SELECT v_ym, x.code,
    (SELECT c.id FROM public.collaborators c
      WHERE length(x.cpf) = 11 AND regexp_replace(coalesce(c.cpf, ''), '\D', '', 'g') = x.cpf
      ORDER BY (c.status::text = 'active') DESC, c.updated_at DESC LIMIT 1),
    x.cpf, x.name, x.vinculo, x.situacao, x.cc, x.cargo, x.salary, x.proventos, x.base_inss, x.fgts,
    x.work_pay, x.work_cost, x.other_pay, x.paid_eq_hours, x.hourly_cost, x.rubrics
  FROM jsonb_to_recordset(p->'people') AS x(code integer, cpf text, name text, vinculo text, situacao text, cc integer, cargo text,
    salary numeric, proventos numeric, base_inss numeric, fgts numeric, work_pay numeric, work_cost numeric, other_pay numeric,
    paid_eq_hours numeric, hourly_cost numeric, rubrics jsonb)
  ON CONFLICT (ym, emp_code) DO NOTHING;
  INSERT INTO public.payroll_hourly (collaborator_id, ym, hourly_cost)
  SELECT collaborator_id, v_ym, max(hourly_cost) FROM public.payroll_people
  WHERE ym = v_ym AND collaborator_id IS NOT NULL AND hourly_cost > 0 AND paid_eq_hours >= 8
  GROUP BY collaborator_id;
  SELECT count(*), count(collaborator_id) INTO v_people, v_matched FROM public.payroll_people WHERE ym = v_ym;
  RETURN jsonb_build_object('people', v_people, 'matched', v_matched, 'hourly', (SELECT count(*) FROM public.payroll_hourly WHERE ym = v_ym));
END $$;
REVOKE ALL ON FUNCTION public.import_payroll_month(jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.import_payroll_month(jsonb) TO authenticated;
