-- Novos Clientes: os 3 acompanhamentos abertos em CRISTÁLIA JAG passam para CRISTÁLIA ITA
-- (Ivando Moreira de Souza, Jonathan Tellini Pedro e Miguel Valdecir Carmona Ortiz). Pedido do usuário em 08/12/2026.
UPDATE public.client_onboardings o
   SET client_id = '8b362d87-8a88-41c4-89d7-be781a371844'
 WHERE o.client_id = '5a003d8a-b2bc-4a0a-8d3d-2852ba1f7c51'
   AND o.status IN ('pendente', 'liberado')
   AND o.id IN ('2810b79d-c46a-45bf-b0c2-1055bd4e915f', '5a2c397c-b638-47cd-a057-a2c7508a2ec8', '7a55ba47-0a84-4a31-b1bd-021a4b0d195f')
   AND NOT EXISTS (SELECT 1 FROM public.client_onboardings x
                    WHERE x.collaborator_id = o.collaborator_id AND x.client_id = '8b362d87-8a88-41c4-89d7-be781a371844'
                      AND x.status IN ('pendente', 'liberado'));
