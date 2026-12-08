-- Integração UNILEVER: Ryan Matheus Veiga de Souza (2107) sai da integração de 17/12/2026 (agendamento cancelado).
-- Pedido do usuário em 08/12/2026.
UPDATE public.appointments a
   SET status = 'cancelado'
  FROM public.collaborators c, public.clients cl
 WHERE c.id = a.collaborator_id AND cl.id = a.client_id
   AND cl.name = 'UNILEVER' AND a.type = 'integracao' AND a.status = 'agendado'
   AND c.registration_number = '2107' AND a.scheduled_date = DATE '2026-12-17';
