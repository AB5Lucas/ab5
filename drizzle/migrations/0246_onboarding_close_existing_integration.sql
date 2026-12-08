-- Novos Clientes: quem já tem integração válida naquele cliente (client_integrations sem validade ou vencendo a partir
-- de hoje) ou integração agendada/realizada nele (appointments) vai para o histórico (concluido), esteja pendente ou
-- liberado. Em 08/12/2026: Marcelo Irineu da Silva (COCA e MARS MM) e André Jesus de Souza (MARS MM).
-- Pedido do usuário em 08/12/2026.
UPDATE public.client_onboardings o
   SET status = 'concluido', completed_at = coalesce(o.completed_at, now())
 WHERE o.status IN ('pendente', 'liberado')
   AND (EXISTS (SELECT 1 FROM public.client_integrations ci
                 WHERE ci.collaborator_id = o.collaborator_id AND ci.client_id = o.client_id
                   AND (ci.expires_at IS NULL OR ci.expires_at >= DATE '2026-12-08'))
        OR EXISTS (SELECT 1 FROM public.appointments ap
                    WHERE ap.type = 'integracao' AND ap.collaborator_id = o.collaborator_id AND ap.client_id = o.client_id
                      AND (ap.status = 'agendado' OR (ap.status = 'realizado' AND EXISTS (
                           SELECT 1 FROM public.client_integrations ci2
                            WHERE ci2.collaborator_id = o.collaborator_id AND ci2.client_id = o.client_id
                              AND (ci2.expires_at IS NULL OR ci2.expires_at >= DATE '2026-12-08'))))));
