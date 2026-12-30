-- Último RDO ou última escala (até hoje) de cada serviço. Usado por Compras: compra de cliente sem movimentação
-- no mês vai para o serviço dele que se mexeu por último, em vez de criar o Almoxarifado (pedido do usuário, 30/12/2026).
CREATE OR REPLACE FUNCTION public.works_last_move()
 RETURNS TABLE(work_id uuid, last_date date)
 LANGUAGE sql STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT x.work_id, max(x.d) FROM (
    SELECT r.work_id, r.report_date AS d FROM rdos r
    UNION ALL
    SELECT a.work_id, s.schedule_date FROM daily_allocations a JOIN daily_schedules s ON s.id = a.schedule_id
     WHERE a.work_id IS NOT NULL AND a.collaborator_id IS NOT NULL AND s.schedule_date <= (now() AT TIME ZONE 'America/Sao_Paulo')::date
  ) x WHERE x.work_id IS NOT NULL GROUP BY x.work_id
$function$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.works_last_move() FROM PUBLIC, anon, authenticated;
