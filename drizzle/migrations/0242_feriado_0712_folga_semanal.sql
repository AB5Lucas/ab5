-- Feriado municipal trocado para segunda 07/12/2026: quem tinha folga semanal lançada nesse dia passa para o
-- quadro "feriado" (caixa personalizada) da Programação de 07/12 e a folga semanal do dia é apagada.
-- Gilmar Jose Pinto (428) e Marcelo da Silva Duran (1777). Pedido do usuário em 08/12/2026.
DELETE FROM public.days_off d
 USING public.collaborators c
 WHERE c.id = d.collaborator_id
   AND c.registration_number IN ('428', '1777')
   AND d.date = DATE '2026-12-07' AND d.end_date IS NULL
   AND d.reason = 'FOLGA SEMANAL';

DELETE FROM public.daily_status_entries e
 USING public.collaborators c, public.daily_schedules s
 WHERE c.id = e.collaborator_id AND s.id = e.schedule_id
   AND c.registration_number IN ('428', '1777')
   AND s.schedule_date = DATE '2026-12-07' AND e.box_key = 'folga';

INSERT INTO public.daily_status_entries (schedule_id, collaborator_id, box_key)
SELECT s.id, c.id, 'personalizada'
  FROM public.daily_schedules s, public.collaborators c
 WHERE s.schedule_date = DATE '2026-12-07'
   AND c.registration_number IN ('428', '1777')
   AND NOT EXISTS (SELECT 1 FROM public.daily_status_entries e WHERE e.schedule_id = s.id AND e.collaborator_id = c.id AND e.box_key = 'personalizada');
