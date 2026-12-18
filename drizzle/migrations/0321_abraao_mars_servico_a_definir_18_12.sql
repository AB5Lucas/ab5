-- 18/12/2026: Abraao Franco da Rocha Montagnoli mantém o treinamento NR-06 de hoje (agendamento não muda)
-- e fica escalado na MARS MM com serviço a definir (service_assigned = false, no serviço que o quadro usa para
-- os pendentes da MARS).
INSERT INTO public.daily_allocations (schedule_id, work_id, collaborator_id, position_id, source, confirmation_status, service_assigned)
SELECT public.ensure_schedule(DATE '2026-12-18'), '470f8ff9-1b8a-4dfa-94e4-3e3d88c2e25a', c.id, c.position_id, 'manual', 'pending', false
  FROM public.collaborators c
 WHERE c.id = 'aa8ec4b5-9f9c-4a05-954a-40acaa15877c'
   AND NOT EXISTS (SELECT 1 FROM public.daily_allocations x JOIN public.daily_schedules s ON s.id = x.schedule_id
                    WHERE s.schedule_date = DATE '2026-12-18' AND x.collaborator_id = c.id);
