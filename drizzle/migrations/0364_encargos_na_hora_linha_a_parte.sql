-- Encargos diluídos no valor da hora (22/12/2026, pedido do usuário): férias, 13º, rescisões, INSS, FGTS, feriados e
-- comissões entram no custo da hora de cada pessoa; o demonstrativo (detail) e os descontos do extrato (faltas, afastados
-- pagos pelo INSS, café) ficam em payroll_people. Meses já lidos são relidos sozinhos no Comparativo (totals.v < 2).
ALTER TABLE public.payroll_people ADD COLUMN IF NOT EXISTS deductions jsonb;
ALTER TABLE public.payroll_people ADD COLUMN IF NOT EXISTS detail jsonb;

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
    work_pay, work_cost, other_pay, paid_eq_hours, hourly_cost, rubrics, deductions, detail)
  SELECT v_ym, x.code,
    (SELECT c.id FROM public.collaborators c
      WHERE length(x.cpf) = 11 AND regexp_replace(coalesce(c.cpf, ''), '\D', '', 'g') = x.cpf
      ORDER BY (c.status::text = 'active') DESC, c.updated_at DESC LIMIT 1),
    x.cpf, x.name, x.vinculo, x.situacao, x.cc, x.cargo, x.salary, x.proventos, x.base_inss, x.fgts,
    x.work_pay, x.work_cost, x.other_pay, x.paid_eq_hours, x.hourly_cost, x.rubrics, x.deductions, x.detail
  FROM jsonb_to_recordset(p->'people') AS x(code integer, cpf text, name text, vinculo text, situacao text, cc integer, cargo text,
    salary numeric, proventos numeric, base_inss numeric, fgts numeric, work_pay numeric, work_cost numeric, other_pay numeric,
    paid_eq_hours numeric, hourly_cost numeric, rubrics jsonb, deductions jsonb, detail jsonb)
  ON CONFLICT (ym, emp_code) DO NOTHING;
  INSERT INTO public.payroll_hourly (collaborator_id, ym, hourly_cost)
  SELECT collaborator_id, v_ym, max(hourly_cost) FROM public.payroll_people
  WHERE ym = v_ym AND collaborator_id IS NOT NULL AND hourly_cost > 0 AND paid_eq_hours >= 8
  GROUP BY collaborator_id;
  SELECT count(*), count(collaborator_id) INTO v_people, v_matched FROM public.payroll_people WHERE ym = v_ym;
  RETURN jsonb_build_object('people', v_people, 'matched', v_matched, 'hourly', (SELECT count(*) FROM public.payroll_hourly WHERE ym = v_ym));
END $$;

-- Demonstrativo da hora (clique no valor hora em Resultados): só administradores e coordenadores, sem CPF nem rubricas.
CREATE OR REPLACE FUNCTION public.payroll_hour_detail(p_collaborator uuid, p_yms text[])
RETURNS TABLE (ym text, cargo text, salary numeric, work_cost numeric, paid_eq_hours numeric, hourly_cost numeric, detail jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.ym, p.cargo, p.salary, p.work_cost, p.paid_eq_hours, p.hourly_cost, p.detail
  FROM public.payroll_people p
  WHERE (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'coordenador'))
    AND p.collaborator_id = p_collaborator AND p.ym = ANY (p_yms)
  ORDER BY p.ym
$$;
REVOKE ALL ON FUNCTION public.payroll_hour_detail(uuid, text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.payroll_hour_detail(uuid, text[]) TO authenticated;

-- Linha à parte do Fechamento: treinamentos, ASOs e segurança do trabalho das compras (SIDE_WORK_ID em purchase-policy.ts).
-- Serviço do ADM encerrado e inativo: não aparece na Programação nem recebe escala.
INSERT INTO public.works (id, name, client_id, client, status, active, notes)
SELECT '7b1f3a52-6c0d-4e8a-9b54-2f6d1c9e0363', 'Treinamentos, ASOs e segurança do trabalho', c.id, c.name, 'completed', false,
  'Linha à parte do Fechamento (custos das compras RH00013, SA00030 e RH00023). Não usar na escala.'
FROM public.clients c WHERE c.id = 'dcb56bca-61eb-4490-91f3-db59f342e106'
ON CONFLICT (id) DO NOTHING;
