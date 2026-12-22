-- 22/12/2026 (pedido do usuário): SP ENGENHARIA trabalha das 07:00 às 16:24.
-- 1) Serviços da SP ENGENHARIA: horário 07:00 às 16:24 (RDOs novos já abrem assim; fim de semana segue 07:00–16:00).
UPDATE public.works w
   SET entry_time = '07:00', exit_time = '16:24', exit_time_weekend = '16:24'
  FROM public.clients c
 WHERE c.id = w.client_id AND c.name = 'SP ENGENHARIA';

-- 2) RDOs do turno do dia da SP ENGENHARIA de 16/12/2026 em diante (também os já enviados): toggle em 07:00–16:24 e
--    todo o efetivo das 07:00 às 16:24, menos dia dividido com outro serviço. Quem saiu ao meio-dia (saída 12:00, em
--    21/12) mantém a saída e só a entrada passa para 07:00.
UPDATE public.rdos r
   SET day_hours = '0700'
  FROM public.works w JOIN public.clients c ON c.id = w.client_id
 WHERE w.id = r.work_id AND c.name = 'SP ENGENHARIA' AND r.report_date >= DATE '2026-12-16'
   AND coalesce(r.shift, 'day') = 'day';

UPDATE public.rdo_workforce rw
   SET entry_time = '07:00',
       exit_time = CASE WHEN rw.exit_time = time '12:00' THEN rw.exit_time ELSE time '16:24' END
  FROM public.rdos r JOIN public.works w ON w.id = r.work_id JOIN public.clients c ON c.id = w.client_id
 WHERE r.id = rw.rdo_id AND c.name = 'SP ENGENHARIA' AND r.report_date >= DATE '2026-12-16'
   AND coalesce(r.shift, 'day') = 'day' AND extract(dow FROM r.report_date) NOT IN (0, 6)
   AND rw.split_from_id IS NULL
   AND NOT EXISTS (SELECT 1 FROM public.rdo_workforce k WHERE k.split_from_id = rw.id);
