-- Aurindo da Silva Dias e Davi Mota Machado, 11/12/2026: RDO do Adicional PG Engenharia Klaus (SUZANO) das 05:30 às 16:00 e,
-- das 16:00 às 17:00, no RDO da manutenção (Contrato Andaimes, já aberto no dia). Dia dividido como faz o botão "Dividir dia"
-- (faixa depois da saída: o serviço principal fica igual). Pedido do usuário em 14/12/2026 (a Tailane não conseguiu dividir).
INSERT INTO public.rdo_workforce (rdo_id, work_id, report_date, collaborator_id, allocation_id, position_id, planned, present,
                                  entry_time, exit_time, break_minutes, split_from_id, split_restore)
SELECT rb.id, rb.work_id, a.report_date, a.collaborator_id, NULL, a.position_id, false, true, TIME '16:00', TIME '17:00', 0, a.id,
       jsonb_build_object('entry_time', a.entry_time, 'exit_time', a.exit_time, 'break_minutes', a.break_minutes)
  FROM public.rdo_workforce a
  JOIN public.collaborators c ON c.id = a.collaborator_id
  JOIN public.works wa ON wa.id = a.work_id
  JOIN public.clients cl ON cl.id = wa.client_id
  JOIN public.works wb ON wb.client_id = cl.id AND wb.name = 'Contrato Andaimes'
  JOIN public.rdos rb ON rb.work_id = wb.id AND rb.report_date = a.report_date
 WHERE cl.name = 'SUZANO' AND wa.name = 'Adicional PG Engenahria Klaus' AND a.report_date = DATE '2026-12-11'
   AND c.full_name IN ('Aurindo da Silva Dias', 'Davi Mota Machado')
   AND a.present AND a.exit_time = TIME '16:00'
   AND NOT EXISTS (SELECT 1 FROM public.rdo_workforce x WHERE x.rdo_id = rb.id AND x.collaborator_id = a.collaborator_id)
   AND NOT EXISTS (SELECT 1 FROM public.rdo_workforce x WHERE x.split_from_id = a.id);
