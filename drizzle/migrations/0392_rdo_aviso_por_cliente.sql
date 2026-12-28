-- 28/12/2026 (pedido do usuário): aviso de RDO pendente e cobrança de RDO atrasado saem em uma mensagem por cliente, com todos os serviços.
-- Só serviço com gente escalada no dia (rdo_required_days). A Meta corta em 1000 letras: lista maior continua em outra mensagem.
CREATE OR REPLACE FUNCTION public.rdo_pending_send(_from date, _to date, _key text, _skip uuid[] DEFAULT '{}')
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE g record; _id uuid; n int := 0;
BEGIN
  FOR g IN
    WITH l AS (
      -- Vai só para o responsável pelo RDO (sem ele, o gestor; PATIO nunca vai ao gestor).
      SELECT CASE WHEN r.client_name = 'PATIO' THEN public.purchase_user_of_collaborator(r.supervisor_id)
               ELSE coalesce(public.purchase_user_of_collaborator(r.supervisor_id), public.purchase_user_of_collaborator(r.manager_id)) END AS u,
             coalesce(r.client_name, 'Sem cliente') AS client, r.work_name || ' (' || string_agg(to_char(r.d, 'DD/MM'), ', ' ORDER BY r.d) || ')' AS line
        FROM public.rdo_required_days(_from, _to) r WHERE NOT r.done
       GROUP BY 1, 2, r.work_id, r.work_name
    ), p AS (SELECT l.*, sum(length(l.line) + 3) OVER (PARTITION BY l.u, l.client ORDER BY l.line) / 850 AS part FROM l WHERE l.u IS NOT NULL AND l.u <> ALL (_skip))
    SELECT p.u, p.client, p.part, string_agg(p.line, E'\n' ORDER BY p.line) AS lista FROM p GROUP BY 1, 2, 3
  LOOP
    _id := public.notify_user(g.u, 'rdo', 'rdo_pendente', 'RDO pendente: ' || g.client, 'Serviços com equipe escalada e sem RDO:' || E'\n' || g.lista,
      '/externo/relatorio-diario', 'RDO ' || g.client, NULL, NULL, 'rdo_pendente:' || g.u || ':' || g.client || ':' || _key || ':' || g.part);
    IF _id IS NOT NULL THEN
      -- Push e WhatsApp sempre, mesmo sem ligar nas preferências.
      INSERT INTO notification_deliveries (notification_id, channel) VALUES (_id, 'push'), (_id, 'whatsapp') ON CONFLICT (notification_id, channel) DO NOTHING;
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END $function$;

-- Dia anterior; segunda-feira olha sexta, sábado e domingo.
CREATE OR REPLACE FUNCTION public.rdo_pending_notify(_today date DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date)
 RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT CASE WHEN extract(isodow FROM _today) < 6 THEN public.rdo_pending_send(_today - CASE WHEN extract(isodow FROM _today) = 1 THEN 3 ELSE 1 END, _today - 1, _today::text) ELSE 0 END;
$function$;
DROP FUNCTION IF EXISTS public.rdo_pending_list(date);

CREATE OR REPLACE FUNCTION public.rdo_overdue_notify(_today date DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE g record; _id uuid; n int := 0;
BEGIN
  IF NOT public.rdo_counts_day(NULL, _today) THEN RETURN 0; END IF;
  FOR g IN
    WITH o AS (
      SELECT x.*, coalesce(x.client_name, 'Sem cliente') AS client, x.work_name || ': ' || x.days || ' dias úteis, desde ' || to_char(x.since, 'DD/MM') || ' ('
               || coalesce((SELECT c.full_name FROM collaborators c WHERE c.id = x.supervisor_id), 'sem responsável') || ')' AS line
        FROM public.rdo_overdue_list(_today) x
    ), s AS (SELECT * FROM rdo_alert_settings WHERE id = 1),
    t AS (
      SELECT public.purchase_user_of_collaborator(o.manager_id) AS u, o.client, o.work_id, o.line FROM o
      UNION SELECT c, o.client, o.work_id, o.line FROM o, s, unnest(s.copy_user_ids) c
      UNION SELECT c, o.client, o.work_id, o.line FROM o, s, unnest(s.director_user_ids) c WHERE o.director
    ), p AS (SELECT t.*, sum(length(t.line) + 3) OVER (PARTITION BY t.u, t.client ORDER BY t.line, t.work_id) / 850 AS part FROM t WHERE t.u IS NOT NULL)
    SELECT p.u, p.client, p.part, string_agg(p.line, E'\n' ORDER BY p.line) AS lista FROM p GROUP BY 1, 2, 3
  LOOP
    _id := public.notify_user(g.u, 'rdo', 'rdo_atrasado', 'RDO atrasado: ' || g.client, 'Serviços sem RDO:' || E'\n' || g.lista,
      '/externo/relatorio-diario', 'RDO ' || g.client, NULL, NULL, 'rdo_atrasado:' || g.u || ':' || g.client || ':' || _today || ':' || g.part);
    IF _id IS NOT NULL THEN
      INSERT INTO notification_deliveries (notification_id, channel) VALUES (_id, 'push'), (_id, 'whatsapp') ON CONFLICT (notification_id, channel) DO NOTHING;
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END $function$;
REVOKE ALL ON FUNCTION public.rdo_pending_send(date, date, text, uuid[]), public.rdo_pending_notify(date), public.rdo_overdue_notify(date) FROM public, anon, authenticated;

-- Envio único das pendências de 21 a 27/12 para quem ainda não tinha recebido nenhum aviso (push ou WhatsApp) na semana.
SELECT public.rdo_pending_send('2026-12-21', '2026-12-27', 'semana-2026-12-21', ARRAY(
  SELECT DISTINCT n.user_id FROM notifications n JOIN notification_deliveries d ON d.notification_id = n.id
   WHERE n.kind = 'rdo_pendente' AND d.status = 'sent' AND n.created_at >= '2026-12-21'));
