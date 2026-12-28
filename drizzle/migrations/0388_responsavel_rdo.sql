-- 28/12/2026 (pedido do usuário): works.supervisor_id passa a ser o "Responsável pelo RDO" do serviço, e o aviso de RDO pendente vai
-- só para ele (não mais também para quem fez o último RDO); sem responsável com usuário, vai para o gestor. TENNECO: Ricardo Cenedesi.
UPDATE works w SET supervisor_id = p.id
  FROM clients c, collaborators p
 WHERE c.id = w.client_id AND c.name = 'TENNECO' AND p.full_name = 'Ricardo Cenedesi' AND p.status = 'active';

CREATE OR REPLACE FUNCTION public.rdo_pending_list(_today date DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date)
 RETURNS TABLE (user_id uuid, work_id uuid, work_name text, client_name text, report_date date)
 LANGUAGE sql STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH days AS (
    SELECT d::date AS d
      FROM generate_series(_today - CASE extract(isodow FROM _today)::int WHEN 1 THEN 3 WHEN 2 THEN 1 WHEN 3 THEN 1 WHEN 4 THEN 1 WHEN 5 THEN 1 ELSE 0 END,
                           _today - 1, interval '1 day') d
     WHERE extract(isodow FROM _today) BETWEEN 1 AND 5
  ), act AS (
    SELECT ds.schedule_date AS d, w.id AS work_id, w.name AS work_name, w.client_id, c.name AS client_name
      FROM daily_allocations a
      JOIN daily_schedules ds ON ds.id = a.schedule_id
      JOIN days ON days.d = ds.schedule_date
      JOIN works w ON w.id = a.work_id AND NOT w.rdo_general
      LEFT JOIN clients c ON c.id = w.client_id
     WHERE upper(coalesce(c.name, '')) NOT IN ('ADM', 'COMERCIAL')
       AND upper(trim(w.name)) <> 'ADMINISTRATIVO' -- serviço Administrativo (MARS MM) não faz RDO (pedido do usuário, 22/12)
     GROUP BY ds.schedule_date, w.id, w.name, w.client_id, c.name
    -- TRÊS CORAÇÕES só com mais de 2 colaboradores no serviço no dia (pedido do usuário, 22/12).
    HAVING upper(coalesce(c.name, '')) <> 'TRÊS CORAÇÕES' OR count(DISTINCT a.collaborator_id) > 2
  ), pend AS (
    SELECT act.* FROM act
     WHERE NOT EXISTS (SELECT 1 FROM rdos r WHERE r.work_id = act.work_id AND r.report_date = act.d)
       AND NOT EXISTS (SELECT 1 FROM rdos r JOIN works g ON g.id = r.work_id AND g.rdo_general
                        WHERE g.client_id = act.client_id AND r.report_date = act.d)
  ), resp AS ( -- usuários do responsável pelo RDO e do gestor cadastrados no serviço
    SELECT w.id AS work_id, w.supervisor_id, public.purchase_user_of_collaborator(w.supervisor_id) AS foreman, public.purchase_user_of_collaborator(w.manager_id) AS manager
      FROM works w WHERE w.id IN (SELECT work_id FROM pend)
  )
  SELECT x.u, p.work_id, p.work_name, p.client_name, p.d
    FROM pend p JOIN resp s ON s.work_id = p.work_id
   CROSS JOIN LATERAL (SELECT CASE WHEN p.client_name = 'PATIO' THEN s.foreman ELSE coalesce(s.foreman, s.manager) END AS u) x
   WHERE x.u IS NOT NULL
     AND (coalesce(p.client_name, '') <> 'PATIO' OR EXISTS (
       SELECT 1 FROM daily_allocations a JOIN daily_schedules ds ON ds.id = a.schedule_id
        WHERE a.work_id = p.work_id AND a.collaborator_id = s.supervisor_id AND ds.schedule_date = p.d))
$function$;
REVOKE ALL ON FUNCTION public.rdo_pending_list(date) FROM public, anon, authenticated;
