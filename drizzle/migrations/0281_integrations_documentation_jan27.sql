-- Integrações que vencem em janeiro/2027 sem agendamento, na CASTERTECH, YPÊ AMPARO e CRISTÁLIA JAG, passam para
-- "Documentação" (pedido do usuário em 11/12/2026). Só a integração mais recente de cada pessoa no cliente.
UPDATE public.client_integrations ci SET documentation = true, updated_at = now()
  FROM public.clients c, public.collaborators co
 WHERE c.id = ci.client_id AND co.id = ci.collaborator_id
   AND c.name IN ('CASTERTECH', 'YPÊ AMPARO', 'CRISTÁLIA JAG')
   AND co.status = 'active'
   AND ci.expires_at BETWEEN DATE '2027-01-01' AND DATE '2027-01-31'
   AND NOT coalesce(ci.documentation, false)
   AND NOT EXISTS (SELECT 1 FROM public.client_integrations n WHERE n.collaborator_id = ci.collaborator_id
                     AND n.client_id = ci.client_id AND n.expires_at > ci.expires_at)
   AND NOT EXISTS (SELECT 1 FROM public.appointments ap WHERE ap.collaborator_id = ci.collaborator_id AND ap.type = 'integracao'
                     AND ap.client_id = ci.client_id AND ap.status <> 'cancelado' AND ap.scheduled_date >= DATE '2026-12-11');
