-- 28/12/2026 (pedido do usuário): aviso do relatório com o texto "Segue o Relatório de Obra da … referente à semana de …",
-- sem "Confira antes de enviar ao cliente" (os pontos continuam só na tela do relatório).
CREATE OR REPLACE FUNCTION public.work_report_notify(_report uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r record; _u uuid; _id uuid; n int := 0; _users uuid[];
BEGIN
  SELECT x.*, c.name AS client_name, w.name AS work_name, public.purchase_user_of_collaborator(coalesce(w.manager_id, c.manager_id)) AS manager
    INTO r FROM work_reports x JOIN clients c ON c.id = x.client_id LEFT JOIN works w ON w.id = x.work_id WHERE x.id = _report AND x.status = 'pronto';
  IF NOT FOUND THEN RETURN 0; END IF;
  -- Semanal pronto antes das 8h de segunda espera o cron work-reports-weekly-send; o que atrasar sai assim que ficar pronto.
  IF r.kind = 'semanal' AND (now() AT TIME ZONE 'America/Sao_Paulo') < r.period_to + 1 + time '08:00' THEN RETURN 0; END IF;
  _users := CASE WHEN r.manager IS NOT NULL THEN ARRAY[r.manager] ELSE (SELECT copy_user_ids FROM rdo_alert_settings WHERE id = 1) END;
  FOR _u IN SELECT DISTINCT x FROM unnest(coalesce(_users, '{}') || r.copy_user_ids) x LOOP
    _id := public.notify_user(_u, 'rdo', 'relatorio_obra', 'Relatório de Obra: ' || r.client_name,
      'Segue o Relatório de Obra da ' || r.client_name || ' referente à ' || CASE r.kind
        WHEN 'semanal' THEN 'semana de ' || to_char(r.period_from, 'DD/MM') || ' a ' || to_char(r.period_to, 'DD/MM')
        ELSE 'entrega do serviço ' || coalesce(r.work_name, '') END || '.',
      '/externo/relatorio-diario?relatorio=' || r.id, NULL, 'work_report', r.id, 'relatorio_obra:' || r.id || ':' || _u);
    IF _id IS NOT NULL THEN
      INSERT INTO notification_deliveries (notification_id, channel) VALUES (_id, 'push'), (_id, 'whatsapp') ON CONFLICT (notification_id, channel) DO NOTHING;
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END $function$;

-- WhatsApp do relatório espera o modelo da Meta ser aprovado: até 7 dias na fila (os demais, 24 h).
CREATE OR REPLACE FUNCTION public.notification_deliveries_claim(_limit integer DEFAULT 100)
 RETURNS TABLE(id uuid, channel text, attempts integer, user_id uuid, kind text, title text, body text, link text, ref text, email text, phone text)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
#variable_conflict use_column
BEGIN
  UPDATE notification_deliveries d SET status = 'failed', error = left(concat_ws('; ', 'Expirada na fila', d.error), 400), updated_at = now()
    FROM notifications n
   WHERE n.id = d.notification_id AND d.status = 'pending'
     AND d.created_at < now() - CASE WHEN d.channel = 'whatsapp' AND n.kind = 'relatorio_obra' THEN interval '7 days' ELSE interval '24 hours' END;
  RETURN QUERY
  WITH c AS (
    SELECT d.id FROM notification_deliveries d
    WHERE d.status = 'pending' AND (d.locked_until IS NULL OR d.locked_until < now())
    ORDER BY d.created_at LIMIT greatest(1, least(_limit, 500)) FOR UPDATE SKIP LOCKED
  ), u AS (
    UPDATE notification_deliveries d SET attempts = d.attempts + 1, locked_until = now() + interval '5 minutes', updated_at = now()
    FROM c WHERE d.id = c.id RETURNING d.id, d.channel, d.attempts, d.notification_id
  )
  SELECT u.id, u.channel, u.attempts, n.user_id, n.kind, n.title, n.body, n.link, n.ref, up.email,
    CASE WHEN u.channel = 'whatsapp' THEN public.notif_whatsapp_phone(n.user_id) END
  FROM u JOIN notifications n ON n.id = u.notification_id LEFT JOIN users_profiles up ON up.id = n.user_id;
END $function$;
