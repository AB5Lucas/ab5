-- 18/12/2026: todos os colaboradores ativos ainda não alocados nesse dia (exceto PJ e intermitente) vão para a MARS MM,
-- com o serviço em aberto (service_assigned = false), para ser definido na aba Serviços.
-- Ficam de fora: férias, atestado, folga, caixa de status e agendamento (treinamento/integração etc.) em 18/12.
-- Serviço: o último serviço ativo da MARS MM usado pela pessoa; senão, o 1º serviço ativo em ordem alfabética (como o quadro faz).
-- Pedido do usuário em 15/12/2026.
WITH sched AS (
  SELECT public.ensure_schedule(DATE '2026-12-18') AS id
), mars AS (
  SELECT w.id, w.name FROM public.works w
   WHERE w.client_id = '2bdaa336-23f9-473c-93bb-c3188c134545' AND w.active
), rep AS (
  SELECT id FROM mars ORDER BY name COLLATE "C" LIMIT 1
), people AS (
  SELECT c.id, c.position_id, c.full_name
    FROM public.collaborators c
   WHERE c.status = 'active'
     AND coalesce(c.contract_type::text, '') NOT IN ('pj', 'intermitente')
     AND NOT EXISTS (SELECT 1 FROM public.daily_allocations x, sched WHERE x.schedule_id = sched.id AND x.collaborator_id = c.id)
     AND NOT EXISTS (SELECT 1 FROM public.daily_status_entries e, sched WHERE e.schedule_id = sched.id AND e.collaborator_id = c.id)
     AND NOT EXISTS (SELECT 1 FROM public.vacations v WHERE v.collaborator_id = c.id AND coalesce(v.status, '') <> 'cancelada'
                      AND DATE '2026-12-18' BETWEEN v.start_date AND v.end_date)
     AND NOT EXISTS (SELECT 1 FROM public.medical_leaves m WHERE m.collaborator_id = c.id
                      AND DATE '2026-12-18' BETWEEN m.start_date AND m.end_date)
     AND NOT EXISTS (SELECT 1 FROM public.days_off d WHERE d.collaborator_id = c.id
                      AND DATE '2026-12-18' BETWEEN d.date AND coalesce(d.end_date, d.date))
     AND NOT EXISTS (SELECT 1 FROM public.appointments a WHERE a.collaborator_id = c.id
                      AND a.scheduled_date = DATE '2026-12-18' AND coalesce(a.status::text, '') <> 'cancelado')
), base AS (
  SELECT coalesce(max(x.sort_order), 0) AS mx
    FROM public.daily_allocations x, sched
   WHERE x.schedule_id = sched.id AND x.work_id IN (SELECT id FROM mars)
)
INSERT INTO public.daily_allocations (schedule_id, work_id, collaborator_id, position_id, driver, source, confirmation_status,
                                      has_pending_requirement, service_assigned, sort_order)
SELECT sched.id,
       coalesce((SELECT x.work_id FROM public.daily_allocations x JOIN public.daily_schedules s ON s.id = x.schedule_id
                  WHERE x.collaborator_id = p.id AND x.work_id IN (SELECT id FROM mars)
                  ORDER BY s.schedule_date DESC LIMIT 1),
                (SELECT id FROM rep)),
       p.id, p.position_id, false, 'manual', 'pending', false, false,
       base.mx + row_number() OVER (ORDER BY p.full_name)
  FROM people p, sched, base;
