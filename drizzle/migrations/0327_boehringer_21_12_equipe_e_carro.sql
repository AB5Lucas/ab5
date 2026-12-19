-- 21/12/2026 (segunda): Maycon Roberto, Carlos Ferreira, Cesar Carlos, Marcelo Moreno e Leonardo Valim saem da MARS MM
-- e vão para a BOEHRINGER (Montagem de Andaimes). O Uno EJZ2930 que o Maycon dirige nesse dia vai para a BOEHRINGER
-- (km da BOEHRINGER: 68). Cesar Carlos não tem integração na BOEHRINGER: entra com pendência de requisito.
UPDATE public.daily_allocations a
   SET work_id = '0a91b75e-e8f5-4cd9-8af3-1abc35fac086', service_assigned = true,
       vt_override = NULL, travel_bonus_override = NULL,
       has_pending_requirement = (a.collaborator_id = '0844981c-447f-4388-9f48-a0a8e0b2d16f')
  FROM public.daily_schedules s
 WHERE s.id = a.schedule_id AND s.schedule_date = DATE '2026-12-21'
   AND a.collaborator_id IN ('05127975-fefe-4f67-b109-ad971b89b0dd', -- Maycon Roberto Ribeiro dos Santos
                             '1cec592f-c329-4682-be5c-39533014c5ff', -- Carlos Ferreira dos Santos
                             '0844981c-447f-4388-9f48-a0a8e0b2d16f', -- Cesar Carlos Barbosa
                             '9968692a-4e47-4a45-951c-195ed351aef7', -- Marcelo Moreno da Silva
                             '0d7149e9-9ed4-400e-8633-fbb77d88420c'); -- Leonardo Alexandre Valim

UPDATE public.vehicle_schedules
   SET client_id = '0ca2ee6e-2e68-4543-a36e-a1165c30b3bf', work_id = NULL, km = 68
 WHERE id = '9a759d9c-eb29-4fcc-a05b-793db4124eb9'
   AND schedule_date = DATE '2026-12-21' AND driver_id = '05127975-fefe-4f67-b109-ad971b89b0dd';
