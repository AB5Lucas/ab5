-- Integrações na SP ENGENHARIA que venciam em 13/01/2027 ou 14/01/2027 passam a vencer em 01/03/2027
-- (pedido do usuário em 15/12/2026). Só a integração mais recente de cada pessoa no cliente.
UPDATE public.client_integrations ci SET expires_at = DATE '2027-03-01', updated_at = now()
  FROM public.clients c
 WHERE c.id = ci.client_id AND c.name = 'SP ENGENHARIA'
   AND ci.expires_at IN (DATE '2027-01-13', DATE '2027-01-14')
   AND NOT EXISTS (SELECT 1 FROM public.client_integrations n WHERE n.collaborator_id = ci.collaborator_id
                     AND n.client_id = ci.client_id AND n.expires_at > ci.expires_at);
