-- Novos Clientes: com a integração na UNILEVER agendada para 10/12/2026, Jacó de Souza Abrantes (232),
-- Marcelo Henrique Nery de Carvalho (1243) e Ricardo Cenedesi (289), que estavam "pendente", vão para o histórico
-- (concluido), seguindo a regra de 08/12: quem tem integração agendada no cliente sai de Novos Clientes. Pedido do usuário.
UPDATE public.client_onboardings o
   SET status = 'concluido', completed_at = coalesce(o.completed_at, now())
  FROM public.collaborators c, public.clients cl
 WHERE c.id = o.collaborator_id AND cl.id = o.client_id
   AND cl.name = 'UNILEVER' AND c.registration_number IN ('232', '1243', '289')
   AND o.status IN ('pendente', 'liberado')
   AND EXISTS (SELECT 1 FROM public.appointments a WHERE a.type = 'integracao' AND a.status = 'agendado'
                AND a.collaborator_id = o.collaborator_id AND a.client_id = o.client_id);
