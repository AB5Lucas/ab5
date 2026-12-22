-- 22/12/2026 (pedido do usuário): o serviço "Administrativo" (MARS MM) não precisa de RDO e sai do aviso de RDO pendente.
-- O resto da regra é o das migrações 0350 e 0351.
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
  ), last_resp AS (
    SELECT DISTINCT ON (r.work_id) r.work_id, r.user_id
      FROM rdos r JOIN users_profiles u ON u.id = r.user_id AND u.active
     WHERE r.work_id IN (SELECT work_id FROM pend)
     ORDER BY r.work_id, r.report_date DESC, r.created_at DESC
  ), foremen AS (
    SELECT fw.work_id, fw.user_id,
           bool_or(coalesce(ag.name, '') = 'Liderança de Campo') OVER (PARTITION BY fw.work_id) AS has_field,
           coalesce(ag.name, '') = 'Liderança de Campo' AS is_field
      FROM foreman_works fw
      JOIN users_profiles u ON u.id = fw.user_id AND u.active
      LEFT JOIN access_groups ag ON ag.id = u.access_group_id
     WHERE fw.work_id IN (SELECT work_id FROM pend)
  ), who AS (
    SELECT work_id, user_id FROM last_resp
    UNION
    SELECT f.work_id, f.user_id FROM foremen f
     WHERE NOT EXISTS (SELECT 1 FROM last_resp l WHERE l.work_id = f.work_id) AND (f.is_field OR NOT f.has_field)
  )
  SELECT who.user_id, p.work_id, p.work_name, p.client_name, p.d
    FROM pend p JOIN who ON who.work_id = p.work_id
$function$;
REVOKE ALL ON FUNCTION public.rdo_pending_list(date) FROM public, anon, authenticated;
