-- 9 ajudantes do DRY (MARS MM) saem da FOLGA REMUNERADA de 17/12 e trabalham nesse dia no mesmo serviço DRY
-- de 16/12 (cópia da escala de 16/12). Pedido do usuário em 16/12/2026. Edivaldo Souza e Luis Claudio,
-- da mesma lista, já estavam escalados no DRY em 17/12 (migração 0297).
CREATE TEMP TABLE _dry (cid uuid) ON COMMIT DROP;
INSERT INTO _dry VALUES
  ('f022c9e0-4699-4d4d-b814-f819bf328143'), -- Eder de Freitas da Silva
  ('bf8c074f-4d92-447f-a2f1-efbb8fc43681'), -- Marcelo da Silva Duran
  ('8c83ab88-7ffe-4aaa-8af0-a97d569661a0'), -- Gabriel Henrique Costa
  ('02c23478-6d4a-413c-822e-7442e6fedade'), -- Matheus Valentim Anselmo
  ('d6428a6c-3fe6-41cc-b7c2-493de3bd1315'), -- Gilmar Jose Pinto
  ('02c4daf9-34fb-4058-a630-d334f8c09673'), -- Lucas Roberto Prete
  ('221a14a1-f24d-4a99-b664-13a03f708aa0'), -- Gustavo Henrique de Oliveira
  ('05a56ad0-86d1-4976-a1be-e1de6809e5c0'), -- Celio de Paiva Moreira
  ('b1d84ce0-e87d-4208-8bad-66924afac269'); -- Everaldo de Brito

DELETE FROM public.days_off o USING _dry d
 WHERE o.collaborator_id = d.cid AND o.reason = 'FOLGA REMUNERADA'
   AND o.date = DATE '2026-12-17' AND coalesce(o.end_date, o.date) = DATE '2026-12-17';

INSERT INTO public.daily_allocations (schedule_id, work_id, collaborator_id, position_id, driver, source, confirmation_status,
                                      service_assigned, sort_order, vt_override, travel_bonus_override)
SELECT public.ensure_schedule(DATE '2026-12-17'), a.work_id, a.collaborator_id, a.position_id, a.driver, 'manual', 'pending',
       a.service_assigned, a.sort_order, a.vt_override, a.travel_bonus_override
  FROM public.daily_allocations a
  JOIN public.daily_schedules s ON s.id = a.schedule_id AND s.schedule_date = DATE '2026-12-16'
  JOIN _dry d ON d.cid = a.collaborator_id
  JOIN public.works w ON w.id = a.work_id AND w.name ILIKE '%DRY%'
 WHERE NOT EXISTS (SELECT 1 FROM public.daily_allocations x JOIN public.daily_schedules s2 ON s2.id = x.schedule_id
                    WHERE s2.schedule_date = DATE '2026-12-17' AND x.collaborator_id = a.collaborator_id);
