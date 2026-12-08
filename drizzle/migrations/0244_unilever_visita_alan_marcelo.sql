-- Visita na Unilever (Sanitização) de Alan Denilson Ferreira (2110) e Marcelo Henrique Nery de Carvalho (1243):
-- sai de hoje (08/12/2026) e vai para 14/12 a 18/12 (seg a sex); 07/12 fica como estava.
-- Em 08/12: Alan vai para INDUSTRIA › Apoio e Marcelo para TRÊS CORAÇÕES no rateio (sem serviço distribuído,
-- Limpeza Setor de Yokitos com service_assigned = false), os dois com VT e sem prêmio viagem.
-- Marcelo sai do quadro "REUNIÃO CIPA" de 14/12 para ir à Unilever. Pedido do usuário em 08/12/2026.
UPDATE public.daily_allocations a
   SET work_id = '6818f3ba-7f10-4118-b735-dd0e174c0596', service_assigned = true,
       vt_override = true, travel_bonus_override = false, updated_at = now()
  FROM public.collaborators c, public.daily_schedules s
 WHERE c.id = a.collaborator_id AND s.id = a.schedule_id
   AND c.registration_number = '2110' AND s.schedule_date = DATE '2026-12-08'
   AND a.work_id = 'c168d62b-fc87-4fe1-8e0d-6f01fefc32b3';

UPDATE public.daily_allocations a
   SET work_id = '57b57257-5656-4a30-b3a8-ba82f4605a13', service_assigned = false,
       vt_override = true, travel_bonus_override = false, updated_at = now()
  FROM public.collaborators c, public.daily_schedules s
 WHERE c.id = a.collaborator_id AND s.id = a.schedule_id
   AND c.registration_number = '1243' AND s.schedule_date = DATE '2026-12-08'
   AND a.work_id = 'c168d62b-fc87-4fe1-8e0d-6f01fefc32b3';

DELETE FROM public.daily_status_entries e
 USING public.collaborators c, public.daily_schedules s
 WHERE c.id = e.collaborator_id AND s.id = e.schedule_id
   AND c.registration_number = '1243'
   AND s.schedule_date = DATE '2026-12-14' AND e.box_key = 'personalizada';

INSERT INTO public.daily_allocations (schedule_id, work_id, collaborator_id, position_id, driver, source, confirmation_status, service_assigned, sort_order)
SELECT public.ensure_schedule(d::date), 'c168d62b-fc87-4fe1-8e0d-6f01fefc32b3', c.id,
       CASE c.registration_number WHEN '2110' THEN '35bd6573-be45-4ff3-8230-598c09d7a1e4'::uuid ELSE 'bc500597-0c61-4a3b-87bf-b38e03a31722'::uuid END,
       false, 'manual', 'pending', true, CASE c.registration_number WHEN '2110' THEN 0 ELSE 1 END
  FROM generate_series(DATE '2026-12-14', DATE '2026-12-18', interval '1 day') d
 CROSS JOIN public.collaborators c
 WHERE c.registration_number IN ('2110', '1243')
   AND NOT EXISTS (SELECT 1 FROM public.daily_allocations x JOIN public.daily_schedules s ON s.id = x.schedule_id
                    WHERE s.schedule_date = d::date AND x.collaborator_id = c.id);
