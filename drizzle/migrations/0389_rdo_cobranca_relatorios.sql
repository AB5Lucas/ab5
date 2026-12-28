-- 28/12/2026 (pedido do usuário): cobrança de RDO em níveis e relatórios automáticos de obra.
-- 1) Dias seguidos sem RDO no serviço: 3 = gestor e Lucas; 5 = também Marcelo Barrella. Só dias úteis: não contam fim de semana,
--    feriado nem emenda. A contagem começa em 28/12/2026.
-- 2) Resumo semanal por cliente (segunda) e relatório de entrega (100% de andamento, exceto serviço mensal) para o gestor.
CREATE TABLE IF NOT EXISTS public.rdo_alert_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  manager_days integer NOT NULL DEFAULT 3 CHECK (manager_days > 0),
  director_days integer NOT NULL DEFAULT 5,
  start_date date NOT NULL DEFAULT '2026-12-28',
  copy_user_ids uuid[] NOT NULL DEFAULT '{}',
  director_user_ids uuid[] NOT NULL DEFAULT '{}',
  CHECK (director_days > manager_days)
);
ALTER TABLE public.rdo_alert_settings ENABLE ROW LEVEL SECURITY;
INSERT INTO public.rdo_alert_settings (id, copy_user_ids, director_user_ids)
SELECT 1, ARRAY(SELECT id FROM users_profiles WHERE full_name = 'Lucas Garcia' AND active), ARRAY(SELECT id FROM users_profiles WHERE full_name = 'Marcelo Barrella Martin' AND active)
ON CONFLICT (id) DO NOTHING;

-- Dia que conta na cobrança: útil para o cliente (feriado municipal só na cidade dele; client_holidays decide quando existe).
CREATE OR REPLACE FUNCTION public.rdo_is_holiday(_client uuid, _d date) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT coalesce((SELECT h.is_holiday FROM client_holidays h WHERE h.client_id = _client AND h.date = _d LIMIT 1),
    EXISTS (SELECT 1 FROM holidays h WHERE h.date = _d AND (h.city IS NULL OR lower(trim(h.city)) = lower(trim((SELECT c.city FROM clients c WHERE c.id = _client))))));
$function$;
CREATE OR REPLACE FUNCTION public.rdo_counts_day(_client uuid, _d date) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT extract(isodow FROM _d) < 6 AND NOT public.rdo_is_holiday(_client, _d)
    AND NOT (extract(isodow FROM _d) = 5 AND public.rdo_is_holiday(_client, _d - 1))  -- emenda: feriado na quinta
    AND NOT (extract(isodow FROM _d) = 1 AND public.rdo_is_holiday(_client, _d + 1)); -- emenda: feriado na terça
$function$;

-- Dias com equipe escalada que pedem RDO, com ou sem RDO (regra única do aviso do dia seguinte e da cobrança).
CREATE OR REPLACE FUNCTION public.rdo_required_days(_from date, _to date)
 RETURNS TABLE (d date, work_id uuid, work_name text, client_id uuid, client_name text, supervisor_id uuid, manager_id uuid, done boolean)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  WITH act AS (
    SELECT ds.schedule_date AS d, w.id, w.name, w.client_id, c.name AS client_name, w.supervisor_id, coalesce(w.manager_id, c.manager_id) AS manager_id
      FROM daily_allocations a
      JOIN daily_schedules ds ON ds.id = a.schedule_id
      JOIN works w ON w.id = a.work_id AND NOT w.rdo_general
      LEFT JOIN clients c ON c.id = w.client_id
     WHERE ds.schedule_date BETWEEN _from AND _to
       AND upper(coalesce(c.name, '')) NOT IN ('ADM', 'COMERCIAL')
       AND upper(trim(w.name)) <> 'ADMINISTRATIVO' -- serviço Administrativo (MARS MM) não faz RDO (pedido do usuário, 22/12)
     GROUP BY ds.schedule_date, w.id, c.name, c.manager_id
    -- TRÊS CORAÇÕES só com mais de 2 colaboradores no dia (22/12); PATIO só com o responsável pelo RDO escalado lá (28/12).
    HAVING (upper(coalesce(c.name, '')) <> 'TRÊS CORAÇÕES' OR count(DISTINCT a.collaborator_id) > 2)
       AND (coalesce(c.name, '') <> 'PATIO' OR bool_or(a.collaborator_id = w.supervisor_id))
  )
  SELECT act.d, act.id, act.name, act.client_id, act.client_name, act.supervisor_id, act.manager_id,
         EXISTS (SELECT 1 FROM rdos r WHERE r.work_id = act.id AND r.report_date = act.d)
         OR EXISTS (SELECT 1 FROM rdos r JOIN works g ON g.id = r.work_id AND g.rdo_general WHERE g.client_id = act.client_id AND r.report_date = act.d)
    FROM act;
$function$;

CREATE OR REPLACE FUNCTION public.rdo_pending_list(_today date DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date)
 RETURNS TABLE (user_id uuid, work_id uuid, work_name text, client_name text, report_date date)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  -- Dia anterior; segunda-feira olha sexta, sábado e domingo. Vai só para o responsável pelo RDO (sem ele, o gestor; PATIO nunca vai ao gestor).
  SELECT x.u, r.work_id, r.work_name, r.client_name, r.d
    FROM public.rdo_required_days(_today - CASE WHEN extract(isodow FROM _today) = 1 THEN 3 ELSE 1 END, _today - 1) r
   CROSS JOIN LATERAL (SELECT CASE WHEN r.client_name = 'PATIO' THEN public.purchase_user_of_collaborator(r.supervisor_id)
     ELSE coalesce(public.purchase_user_of_collaborator(r.supervisor_id), public.purchase_user_of_collaborator(r.manager_id)) END AS u) x
   WHERE extract(isodow FROM _today) < 6 AND NOT r.done AND x.u IS NOT NULL;
$function$;

-- Serviços que passaram de nível desde o último dia útil: 3 dias, 5 dias e depois a cada 5.
CREATE OR REPLACE FUNCTION public.rdo_overdue_list(_today date DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date)
 RETURNS TABLE (work_id uuid, work_name text, client_name text, supervisor_id uuid, manager_id uuid, days integer, since date, director boolean)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  WITH s AS (SELECT * FROM rdo_alert_settings WHERE id = 1),
  prev AS (SELECT max(g::date) AS d FROM generate_series(_today - 15, _today - 1, interval '1 day') g WHERE public.rdo_counts_day(NULL, g::date)),
  req AS (SELECT r.* FROM s, public.rdo_required_days(greatest(s.start_date, _today - 90), _today - 1) r),
  last_done AS (SELECT q.work_id, max(q.d) AS d FROM req q WHERE q.done GROUP BY q.work_id),
  run AS (
    SELECT q.work_id, q.work_name, q.client_name, q.supervisor_id, q.manager_id, count(*)::int AS days,
           count(*) FILTER (WHERE q.d < (SELECT d FROM prev))::int AS before, min(q.d) AS since
      FROM req q LEFT JOIN last_done l ON l.work_id = q.work_id
     WHERE NOT q.done AND (l.d IS NULL OR q.d > l.d) AND public.rdo_counts_day(q.client_id, q.d)
     GROUP BY q.work_id, q.work_name, q.client_name, q.supervisor_id, q.manager_id
  ), lv AS (
    SELECT run.*, s.director_days,
           CASE WHEN days < s.manager_days THEN 0 WHEN days < s.director_days THEN 1 ELSE 1 + days / s.director_days END AS now_level,
           CASE WHEN before < s.manager_days THEN 0 WHEN before < s.director_days THEN 1 ELSE 1 + before / s.director_days END AS old_level
      FROM run, s
  )
  SELECT lv.work_id, lv.work_name, lv.client_name, lv.supervisor_id, lv.manager_id, lv.days, lv.since, lv.days >= lv.director_days
    FROM lv WHERE lv.now_level > lv.old_level;
$function$;

CREATE OR REPLACE FUNCTION public.rdo_overdue_notify(_today date DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE g record; _id uuid; n int := 0;
BEGIN
  IF NOT public.rdo_counts_day(NULL, _today) THEN RETURN 0; END IF;
  FOR g IN
    WITH o AS (SELECT * FROM public.rdo_overdue_list(_today)), s AS (SELECT * FROM rdo_alert_settings WHERE id = 1),
    t AS (
      SELECT public.purchase_user_of_collaborator(o.manager_id) AS u, o.* FROM o
      UNION SELECT c, o.* FROM o, s, unnest(s.copy_user_ids) c
      UNION SELECT c, o.* FROM o, s, unnest(s.director_user_ids) c WHERE o.director
    ), r AS (SELECT t.*, row_number() OVER (PARTITION BY t.u ORDER BY t.days DESC, t.client_name, t.work_name) AS k, count(*) OVER (PARTITION BY t.u) AS qty FROM t WHERE t.u IS NOT NULL)
    SELECT r.u, max(r.qty) AS qty,
           string_agg(coalesce(r.client_name || ' · ', '') || r.work_name || ': ' || r.days || ' dias úteis sem RDO, desde ' || to_char(r.since, 'DD/MM')
             || ' (' || coalesce((SELECT 'responsável ' || c.full_name FROM collaborators c WHERE c.id = r.supervisor_id), 'sem responsável cadastrado') || ')', E'\n' ORDER BY r.k) AS lista
      FROM r WHERE r.k <= 8 GROUP BY r.u
  LOOP
    _id := public.notify_user(g.u, 'rdo', 'rdo_atrasado', CASE WHEN g.qty = 1 THEN 'RDO atrasado' ELSE g.qty || ' serviços com RDO atrasado' END,
      g.lista || CASE WHEN g.qty > 8 THEN E'\n' || 'e mais ' || (g.qty - 8) || ' serviço(s)' ELSE '' END,
      '/externo/relatorio-diario', NULL, NULL, NULL, 'rdo_atrasado:' || g.u || ':' || _today);
    IF _id IS NOT NULL THEN
      INSERT INTO notification_deliveries (notification_id, channel) VALUES (_id, 'push'), (_id, 'whatsapp') ON CONFLICT (notification_id, channel) DO NOTHING;
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END $function$;
REVOKE ALL ON FUNCTION public.rdo_is_holiday(uuid, date), public.rdo_counts_day(uuid, date), public.rdo_required_days(date, date), public.rdo_pending_list(date), public.rdo_overdue_list(date), public.rdo_overdue_notify(date) FROM public, anon, authenticated;
SELECT cron.schedule('rdo-overdue-notifications', '5 11 * * 1-5', 'select public.rdo_overdue_notify()');

-- Relatórios de obra gerados pelo servidor (lib/work-report.server.ts): fila, textos da IA e PDF.
CREATE TABLE IF NOT EXISTS public.work_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('semanal', 'entrega')),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  work_id uuid REFERENCES public.works(id) ON DELETE CASCADE,
  period_from date,
  period_to date,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'pronto', 'sem_rdo', 'erro')),
  attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  data jsonb,
  text jsonb,
  file_path text,
  file_name text,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'entrega') = (work_id IS NOT NULL)),
  CHECK (kind = 'entrega' OR (period_from IS NOT NULL AND period_to IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS work_reports_week_key ON public.work_reports (client_id, period_from) WHERE kind = 'semanal';
CREATE UNIQUE INDEX IF NOT EXISTS work_reports_work_key ON public.work_reports (work_id) WHERE kind = 'entrega';
CREATE INDEX IF NOT EXISTS work_reports_queue_idx ON public.work_reports (created_at) WHERE status = 'pendente';
ALTER TABLE public.work_reports ENABLE ROW LEVEL SECURITY;
-- Leitura como a dos RDOs (equipe interna, nunca o cargo Cliente); gravação só pelo servidor.
CREATE POLICY "work reports read" ON public.work_reports FOR SELECT TO authenticated USING ((SELECT public.can_write()));
INSERT INTO storage.buckets (id, name, public) VALUES ('work-reports', 'work-reports', false) ON CONFLICT (id) DO NOTHING;
CREATE POLICY "work reports pdf read" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'work-reports' AND (SELECT public.can_write()));

CREATE OR REPLACE FUNCTION public.work_reports_enqueue_weekly(_today date DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _to date := _today - extract(isodow FROM _today)::int; n int;
BEGIN
  INSERT INTO work_reports (kind, client_id, period_from, period_to)
  SELECT DISTINCT 'semanal', w.client_id, _to - 6, _to FROM rdos r JOIN works w ON w.id = r.work_id JOIN clients c ON c.id = w.client_id
   WHERE r.report_date BETWEEN _to - 6 AND _to AND length(trim(coalesce(r.activities, '') || coalesce(r.notes, ''))) > 0
     AND upper(c.name) NOT IN ('ADM', 'COMERCIAL', 'INDUSTRIA', 'PATIO')
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $function$;

-- Obra que uma pessoa marca com 100% ou como concluída. A leitura da MARS cria serviço já com 100% e não conta (sem auth.uid()).
CREATE OR REPLACE FUNCTION public.work_reports_enqueue_done(_work uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $function$
  INSERT INTO work_reports (kind, client_id, work_id)
  SELECT 'entrega', w.client_id, w.id FROM works w JOIN clients c ON c.id = w.client_id
   WHERE w.id = _work AND NOT coalesce(w.monthly_enabled, false) AND NOT w.rdo_general AND NOT coalesce(w.is_stock, false) AND NOT coalesce(w.is_billing_saldo, false)
     AND upper(c.name) NOT IN ('ADM', 'COMERCIAL', 'INDUSTRIA', 'PATIO')
     AND EXISTS (SELECT 1 FROM rdos r WHERE r.work_id = w.id AND length(trim(coalesce(r.activities, '') || coalesce(r.notes, ''))) > 0)
  ON CONFLICT DO NOTHING;
$function$;
CREATE OR REPLACE FUNCTION public.work_progress_done() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.percent < 100) THEN PERFORM public.work_reports_enqueue_done(NEW.work_id); END IF;
  RETURN NEW;
END $function$;
DROP TRIGGER IF EXISTS trg_work_progress_done ON public.work_progress;
CREATE TRIGGER trg_work_progress_done AFTER INSERT OR UPDATE OF percent ON public.work_progress FOR EACH ROW WHEN (NEW.percent >= 100) EXECUTE FUNCTION public.work_progress_done();
CREATE OR REPLACE FUNCTION public.works_completed_report() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF auth.uid() IS NOT NULL THEN PERFORM public.work_reports_enqueue_done(NEW.id); END IF;
  RETURN NEW;
END $function$;
DROP TRIGGER IF EXISTS trg_works_completed_report ON public.works;
CREATE TRIGGER trg_works_completed_report AFTER UPDATE OF status ON public.works FOR EACH ROW
  WHEN (NEW.status = 'completed' AND OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION public.works_completed_report();

CREATE OR REPLACE FUNCTION public.work_reports_claim() RETURNS SETOF public.work_reports LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  UPDATE work_reports SET status = 'erro', error = coalesce(error, 'Não terminou em 4 tentativas'), updated_at = now()
   WHERE status = 'pendente' AND attempts >= 4 AND (locked_until IS NULL OR locked_until < now());
  RETURN QUERY UPDATE work_reports w SET attempts = w.attempts + 1, locked_until = now() + interval '5 minutes', updated_at = now()
   WHERE w.id = (SELECT q.id FROM work_reports q WHERE q.status = 'pendente' AND (q.locked_until IS NULL OR q.locked_until < now()) ORDER BY q.created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
  RETURNING w.*;
END $function$;

-- PDF pronto: avisa o gestor (do serviço na entrega, do cliente no semanal); sem gestor com usuário, avisa quem está em copy_user_ids.
CREATE OR REPLACE FUNCTION public.work_report_notify(_report uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r record; _u uuid; _id uuid; n int := 0; _users uuid[];
BEGIN
  SELECT x.*, c.name AS client_name, w.name AS work_name, public.purchase_user_of_collaborator(coalesce(w.manager_id, c.manager_id)) AS manager
    INTO r FROM work_reports x JOIN clients c ON c.id = x.client_id LEFT JOIN works w ON w.id = x.work_id WHERE x.id = _report AND x.status = 'pronto';
  IF NOT FOUND THEN RETURN 0; END IF;
  _users := CASE WHEN r.manager IS NOT NULL THEN ARRAY[r.manager] ELSE (SELECT copy_user_ids FROM rdo_alert_settings WHERE id = 1) END;
  FOREACH _u IN ARRAY coalesce(_users, '{}') LOOP
    _id := public.notify_user(_u, 'rdo', 'relatorio_obra', CASE r.kind WHEN 'semanal' THEN 'Relatório semanal: ' ELSE 'Relatório de entrega: ' END || r.client_name,
      CASE r.kind WHEN 'semanal' THEN 'Semana de ' || to_char(r.period_from, 'DD/MM') || ' a ' || to_char(r.period_to, 'DD/MM') ELSE r.work_name END
        || '. Confira antes de enviar ao cliente'
        || CASE WHEN jsonb_array_length(coalesce(r.text->'conferir', '[]')) > 0 THEN ': há ' || jsonb_array_length(r.text->'conferir') || ' ponto(s) para checar no Hub.' ELSE '.' END,
      '/externo/relatorio-diario?relatorio=' || r.id, NULL, 'work_report', r.id, 'relatorio_obra:' || r.id || ':' || _u);
    IF _id IS NOT NULL THEN
      INSERT INTO notification_deliveries (notification_id, channel) VALUES (_id, 'push'), (_id, 'whatsapp') ON CONFLICT (notification_id, channel) DO NOTHING;
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END $function$;
REVOKE ALL ON FUNCTION public.work_reports_enqueue_weekly(date), public.work_reports_enqueue_done(uuid), public.work_progress_done(), public.works_completed_report(), public.work_reports_claim(), public.work_report_notify(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.work_reports_claim(), public.work_report_notify(uuid) TO service_role;

SELECT cron.schedule('work-reports-weekly', '0 9 * * 1', 'select public.work_reports_enqueue_weekly()'); -- segunda, 6h de Brasília
-- Só chama o servidor quando há relatório na fila; a conexão fica aberta até o PDF sair (IA + fotos).
SELECT cron.schedule('work-reports', '*/3 * * * *',
  regexp_replace(replace(command, '"daily"', '"work-reports"'), '\)\s*FROM pg_catalog\.pg_sleep\(\d+\);?\s*$',
    ', timeout_milliseconds := 170000) WHERE EXISTS (SELECT 1 FROM public.work_reports WHERE status = ''pendente'' AND (locked_until IS NULL OR locked_until < now()));'))
FROM cron.job WHERE jobname = 'billing-excel-daily' AND command LIKE '%"daily"%';
