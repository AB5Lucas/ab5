-- Integração UNILEVER: Thiago Barbosa de Souza (2140) vai de 14/12 para 17/12/2026. Pedido do usuário em 08/12/2026.
UPDATE public.appointments a
   SET scheduled_date = DATE '2026-12-17'
  FROM public.collaborators c, public.clients cl
 WHERE c.id = a.collaborator_id AND cl.id = a.client_id
   AND cl.name = 'UNILEVER' AND a.type = 'integracao' AND a.status = 'agendado'
   AND c.registration_number = '2140' AND a.scheduled_date = DATE '2026-12-14';
