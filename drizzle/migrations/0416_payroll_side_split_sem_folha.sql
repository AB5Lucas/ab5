-- Pessoal fora de serviço também no mês sem folha lida (pedido do usuário, 30/12/2026): folga, licença, consulta e,
-- como estimativa (est_atestado, est_afastamento), os dias de atestado da Programação, pelo custo da hora da pessoa na
-- folha mais recente até o mês. Dia de atestado dentro de um atestado de mais de 15 dias: só os 15 primeiros contam, como
-- afastamento (o resto é do INSS). Dias até hoje, úteis e sem presença em RDO. As linhas da folha (atestado, afastamento)
-- seguem como em 0415.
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
    WHERE s.schedule_date BETWEEN (p_year || '-01-01')::date AND least((p_year || '-12-31')::date, (now() AT TIME ZONE 'America/Sao_Paulo')::date)
      AND e.box_key IN ('folga', 'licenca', 'medico', 'atestado') AND extract(isodow FROM s.schedule_date) < 6
      AND NOT EXISTS (SELECT 1 FROM rdo_workforce f WHERE f.collaborator_id = e.collaborator_id AND f.report_date = s.schedule_date AND f.present)
  ), costed AS (
    SELECT st.ym,
      CASE WHEN st.box_key <> 'atestado' THEN st.box_key
           WHEN lv.start_date IS NULL THEN 'est_atestado'
           WHEN st.d - lv.start_date < 15 THEN 'est_afastamento' END AS kind,
      h.hourly_cost * CASE WHEN extract(isodow FROM st.d) = 5 THEN 8 ELSE 9 END AS amount
    FROM st
    JOIN LATERAL (SELECT q.hourly_cost FROM payroll_people q WHERE q.collaborator_id = st.collaborator_id AND q.ym <= st.ym AND q.hourly_cost > 0
                   ORDER BY q.ym DESC LIMIT 1) h ON true
    LEFT JOIN LATERAL (SELECT ml.start_date FROM medical_leaves ml WHERE ml.collaborator_id = st.collaborator_id AND ml.end_date - ml.start_date >= 15
                        AND st.d BETWEEN ml.start_date AND ml.end_date ORDER BY ml.start_date LIMIT 1) lv ON true
  )
  SELECT away.ym, away.kind, round(sum(away.amount), 2), count(*)::int FROM away GROUP BY 1, 2
  UNION ALL
  SELECT c.ym, c.kind, round(sum(c.amount), 2), count(*)::int FROM costed c WHERE c.kind IS NOT NULL GROUP BY 1, 2
$function$;
