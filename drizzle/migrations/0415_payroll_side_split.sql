-- Financeiro, grupo "Pessoal fora de serviço" em linhas separadas (pedido do usuário, 30/12/2026).
-- Por mês da folha: atestado e afastamento = valor bruto pago pela empresa a quem estava doente (rubricas de afastamento
-- menos o que o INSS cobre); é afastamento quem teve dias pelo INSS no mês ou no seguinte, ou atestado de mais de 15 dias
-- no mês (a empresa paga só os 15 primeiros). Folga, licença e consulta médica = dias úteis da Programação sem presença
-- em RDO × jornada (9 h de segunda a quinta, 8 h na sexta) × custo da hora da pessoa na folha do mês.
-- SECURITY INVOKER: quem não lê payroll_people (só admin) recebe vazio.
CREATE OR REPLACE FUNCTION public.payroll_side_split(p_year text)
 RETURNS TABLE(ym text, kind text, amount numeric, n integer)
 LANGUAGE sql STABLE
 SET search_path TO 'public'
AS $function$
  WITH pp AS (
    SELECT p.ym, p.collaborator_id, p.emp_code, p.hourly_cost,
      coalesce((SELECT sum((r->>'value')::numeric) FROM jsonb_array_elements(coalesce(p.rubrics, '[]'::jsonb)) r
                 WHERE upper(r->>'name') ~ 'AFAST|APOSENT|JUSTIFIC|AUSENCIA|DOENCA|ACID'), 0) AS bruto,
      coalesce((SELECT sum((d->>'value')::numeric) FROM jsonb_array_elements(coalesce(p.deductions, '[]'::jsonb)) d
                 WHERE upper(d->>'name') ~ 'HORAS AFASTADAS'), 0) AS inss
    FROM payroll_people p
    WHERE p.ym BETWEEN p_year || '-01' AND to_char((p_year || '-12-01')::date + interval '1 month', 'YYYY-MM') AND p.vinculo ~* 'celetista|aprendiz'
  ), away AS (
    SELECT a.ym,
      CASE WHEN a.inss > 0
             OR EXISTS (SELECT 1 FROM pp nx WHERE nx.emp_code = a.emp_code AND nx.inss > 0 AND nx.ym = to_char((a.ym || '-01')::date + interval '1 month', 'YYYY-MM'))
             OR EXISTS (SELECT 1 FROM medical_leaves ml WHERE ml.collaborator_id = a.collaborator_id AND ml.end_date - ml.start_date >= 15
                         AND ml.start_date <= ((a.ym || '-01')::date + interval '1 month' - interval '1 day')::date AND ml.end_date >= (a.ym || '-01')::date)
           THEN 'afastamento' ELSE 'atestado' END AS kind,
      a.bruto - a.inss AS amount
    FROM pp a WHERE a.ym LIKE p_year || '-%' AND a.bruto - a.inss > 0
  ), st AS (
    SELECT DISTINCT to_char(s.schedule_date, 'YYYY-MM') AS ym, e.box_key, e.collaborator_id, s.schedule_date AS d
    FROM daily_status_entries e JOIN daily_schedules s ON s.id = e.schedule_id
    WHERE s.schedule_date BETWEEN (p_year || '-01-01')::date AND (p_year || '-12-31')::date
      AND e.box_key IN ('folga', 'licenca', 'medico') AND extract(isodow FROM s.schedule_date) < 6
      AND NOT EXISTS (SELECT 1 FROM rdo_workforce f WHERE f.collaborator_id = e.collaborator_id AND f.report_date = s.schedule_date AND f.present)
  )
  SELECT away.ym, away.kind, round(sum(away.amount), 2), count(*)::int FROM away GROUP BY 1, 2
  UNION ALL
  SELECT st.ym, st.box_key, round(sum(pp.hourly_cost * CASE WHEN extract(isodow FROM st.d) = 5 THEN 8 ELSE 9 END), 2), count(*)::int
  FROM st JOIN pp ON pp.ym = st.ym AND pp.collaborator_id = st.collaborator_id WHERE pp.hourly_cost > 0 GROUP BY 1, 2
$function$;
