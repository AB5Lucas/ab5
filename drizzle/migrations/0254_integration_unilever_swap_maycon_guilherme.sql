-- Integração UNILEVER: troca de datas entre Maycon Roberto Ribeiro dos Santos (666), que vai de 17/12 para 14/12/2026,
-- e Guilherme Goncalves da Silva (1125), que vai de 14/12 para 17/12/2026. Pedido do usuário em 08/12/2026.
UPDATE public.appointments a
   SET scheduled_date = CASE c.registration_number WHEN '666' THEN DATE '2026-12-14' ELSE DATE '2026-12-17' END
  FROM public.collaborators c, public.clients cl
 WHERE c.id = a.collaborator_id AND cl.id = a.client_id
   AND cl.name = 'UNILEVER' AND a.type = 'integracao' AND a.status = 'agendado'
   AND ((c.registration_number = '666' AND a.scheduled_date = DATE '2026-12-17')
     OR (c.registration_number = '1125' AND a.scheduled_date = DATE '2026-12-14'));
