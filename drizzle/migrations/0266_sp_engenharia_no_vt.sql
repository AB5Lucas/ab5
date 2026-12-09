-- SP ENGENHARIA não paga VT (pedido do usuário em 09/12/2026): quem era puxado para lá entrava com VT porque o cliente
-- estava com needs_transport_voucher = true. Desliga no cadastro do cliente e no VT do serviço por dia (schedule_work_vt)
-- de hoje em diante. Os dias anteriores ficam como estão.
UPDATE public.clients SET needs_transport_voucher = false WHERE name = 'SP ENGENHARIA';

UPDATE public.schedule_work_vt v
   SET pays_vt = false
  FROM public.works w, public.clients cl, public.daily_schedules s
 WHERE w.id = v.work_id AND cl.id = w.client_id AND s.id = v.schedule_id
   AND cl.name = 'SP ENGENHARIA' AND s.schedule_date >= DATE '2026-12-09' AND v.pays_vt;
