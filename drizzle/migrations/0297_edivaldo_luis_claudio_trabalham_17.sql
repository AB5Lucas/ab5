-- Edivaldo Souza de Almeida e Luis Claudio Silva Pereira já folgaram nesta semana (Edivaldo 14/12, Luis Claudio 15/12):
-- saem da FOLGA REMUNERADA de 17/12 e trabalham na MARS MM nesse dia, no mesmo serviço de 16/12 (cópia da escala de 16/12).
-- Luis Claudio: folga semanal em 15/12 e sai da escala desse dia (ainda sem RDO). Sábado 19/12 na MARS continua.
-- Pedido do usuário em 15/12/2026.
DELETE FROM public.days_off
 WHERE id IN ('1a1b5187-1d7e-4555-8a72-8e423dffd718', '18d14fd5-4a66-4ef3-8cf8-ff64d1bd08f0')
   AND reason = 'FOLGA REMUNERADA' AND date = DATE '2026-12-17';

INSERT INTO public.daily_allocations (schedule_id, work_id, collaborator_id, position_id, driver, source, confirmation_status,
                                      service_assigned, sort_order, vt_override, travel_bonus_override)
SELECT public.ensure_schedule(DATE '2026-12-17'), a.work_id, a.collaborator_id, a.position_id, a.driver, 'manual', 'pending',
       a.service_assigned, a.sort_order, a.vt_override, a.travel_bonus_override
  FROM public.daily_allocations a
 WHERE a.id IN ('2e928fc3-3d74-4bd7-adfc-9d80dbf00dcd', '0210b8ee-98a0-42de-a408-8e6c94a6f02d')
   AND NOT EXISTS (SELECT 1 FROM public.daily_allocations x JOIN public.daily_schedules s ON s.id = x.schedule_id
                    WHERE s.schedule_date = DATE '2026-12-17' AND x.collaborator_id = a.collaborator_id);

INSERT INTO public.days_off (collaborator_id, date, end_date, reason)
SELECT '924579d0-b047-427e-828c-d7d17b5b084c', DATE '2026-12-15', DATE '2026-12-15', 'FOLGA SEMANAL'
 WHERE NOT EXISTS (SELECT 1 FROM public.days_off WHERE collaborator_id = '924579d0-b047-427e-828c-d7d17b5b084c'
                    AND date <= DATE '2026-12-15' AND coalesce(end_date, date) >= DATE '2026-12-15');

DELETE FROM public.daily_allocations
 WHERE id = '3c767c5b-680d-4de6-aee9-f953b810d473' AND collaborator_id = '924579d0-b047-427e-828c-d7d17b5b084c'
   AND NOT EXISTS (SELECT 1 FROM public.rdo_workforce f WHERE f.collaborator_id = '924579d0-b047-427e-828c-d7d17b5b084c'
                    AND f.report_date = DATE '2026-12-15');
