-- Agendamentos de integração (sem horário): UNILEVER em 10/12/2026 para Marcelo Henrique Nery de Carvalho (1243),
-- Jacó de Souza Abrantes (232), Alan Denilson Ferreira (2110) e Ricardo Cenedesi (289); CRISTÁLIA ITA em 09/12/2026 para
-- Miguel Valdecir Carmona Ortiz. Quem estava "liberado" em Novos Clientes nesse cliente vai sozinho ao histórico
-- (trg_onboarding_close_on_appointment). Pedido do usuário em 08/12/2026.
INSERT INTO public.appointments (type, collaborator_id, scheduled_date, client_id)
SELECT 'integracao', c.id, DATE '2026-12-10', cl.id
  FROM public.collaborators c, public.clients cl
 WHERE c.registration_number IN ('1243', '232', '2110', '289') AND cl.name = 'UNILEVER'
   AND NOT EXISTS (SELECT 1 FROM public.appointments a WHERE a.type = 'integracao' AND a.collaborator_id = c.id
                    AND a.client_id = cl.id AND a.scheduled_date = DATE '2026-12-10' AND a.status <> 'cancelado');

INSERT INTO public.appointments (type, collaborator_id, scheduled_date, client_id)
SELECT 'integracao', o.collaborator_id, DATE '2026-12-09', o.client_id
  FROM public.client_onboardings o
 WHERE o.id = '7a55ba47-0a84-4a31-b1bd-021a4b0d195f'
   AND NOT EXISTS (SELECT 1 FROM public.appointments a WHERE a.type = 'integracao' AND a.collaborator_id = o.collaborator_id
                    AND a.client_id = o.client_id AND a.scheduled_date = DATE '2026-12-09' AND a.status <> 'cancelado');
