-- 28/12/2026 (pedido do usuário): gera agora o resumo semanal de 21 a 27/12 e manda cópia ao Lucas só destes; copy_user_ids = quem mais
-- recebe aquele relatório, além do gestor (vazio nos automáticos).
ALTER TABLE public.work_reports ADD COLUMN IF NOT EXISTS copy_user_ids uuid[] NOT NULL DEFAULT '{}';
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
SELECT public.work_reports_enqueue_weekly('2026-12-28');
UPDATE public.work_reports SET copy_user_ids = ARRAY(SELECT id FROM users_profiles WHERE full_name = 'Lucas Garcia' AND active)
 WHERE kind = 'semanal' AND period_from = '2026-12-21';
