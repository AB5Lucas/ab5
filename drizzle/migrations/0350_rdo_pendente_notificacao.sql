-- 22/12/2026 (pedido do usuário): aviso no celular de RDO não feito.
-- Serviço com escala (daily_allocations) num dia e SEM nenhum RDO desse dia (nem do serviço nem o RDO Geral do cliente)
-- = pendente. RDO em rascunho (não enviado) conta como feito.
-- Quando: de segunda a sexta às 08:00 (Brasília). Terça a sexta olham o dia anterior; segunda olha sexta, sábado e
-- domingo (atividade de sexta é avisada na segunda). Sábado e domingo não enviam.
-- Para quem: o responsável do último RDO do serviço (rdos.user_id); serviço sem RDO ainda = encarregado(s) vinculado(s)
-- ao serviço (foreman_works do grupo Liderança de Campo; sem ninguém desse grupo, os vinculados).
-- Mesma pessoa com vários serviços = uma notificação só, com a lista. Fora: clientes ADM e COMERCIAL (não fazem RDO).
-- O push sai mesmo sem a pessoa ter ligado o celular nas preferências (precisa ter o app/navegador registrado para push);
-- os canais das preferências continuam valendo.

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
    SELECT DISTINCT ds.schedule_date AS d, w.id AS work_id, w.name AS work_name, w.client_id, c.name AS client_name
      FROM daily_allocations a
      JOIN daily_schedules ds ON ds.id = a.schedule_id
      JOIN days ON days.d = ds.schedule_date
      JOIN works w ON w.id = a.work_id AND NOT w.rdo_general
      LEFT JOIN clients c ON c.id = w.client_id
     WHERE upper(coalesce(c.name, '')) NOT IN ('ADM', 'COMERCIAL')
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

CREATE OR REPLACE FUNCTION public.rdo_pending_notify(_today date DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date)
 RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE g record; _id uuid; n int := 0;
BEGIN
  FOR g IN
    SELECT l.user_id, count(*) AS qty,
           string_agg(coalesce(l.client_name || ' · ', '') || l.work_name || ' (' || to_char(l.report_date, 'DD/MM') || ')',
                      E'\n' ORDER BY l.report_date, l.client_name, l.work_name) AS lista
      FROM public.rdo_pending_list(_today) l
     GROUP BY l.user_id
  LOOP
    _id := public.notify_user(g.user_id, 'rdo', 'rdo_pendente',
      CASE WHEN g.qty = 1 THEN 'RDO pendente' ELSE g.qty || ' RDOs pendentes' END,
      'Serviço com atividade e sem RDO:' || E'\n' || g.lista,
      '/externo/relatorio-diario', NULL, NULL, NULL,
      'rdo_pendente:' || g.user_id || ':' || _today);
    IF _id IS NOT NULL THEN
      -- Push sempre, mesmo sem o celular ligado nas preferências.
      INSERT INTO notification_deliveries (notification_id, channel) VALUES (_id, 'push')
      ON CONFLICT (notification_id, channel) DO NOTHING;
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END $function$;
REVOKE ALL ON FUNCTION public.rdo_pending_notify(date) FROM public, anon, authenticated;

SELECT cron.unschedule('rdo-pending-notifications') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'rdo-pending-notifications');
-- 11:00 UTC = 08:00 em Brasília, de segunda a sexta.
SELECT cron.schedule('rdo-pending-notifications', '0 11 * * 1-5', 'select public.rdo_pending_notify()');
