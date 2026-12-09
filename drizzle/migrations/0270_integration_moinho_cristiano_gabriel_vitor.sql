-- Integração na MOINHO de 01/12/2026 a 01/12/2030: Cristiano Aparecido (1056), Gabriel Henrique Costa (1577), Vitor Hugo Costa (1057)
INSERT INTO public.client_integrations (collaborator_id, client_id, integration_date, expires_at)
SELECT c.id, cl.id, DATE '2026-12-01', DATE '2030-12-01'
  FROM public.collaborators c
  JOIN public.clients cl ON cl.name = 'MOINHO'
 WHERE c.registration_number IN ('1056', '1577', '1057')
   AND NOT EXISTS (SELECT 1 FROM public.client_integrations x WHERE x.collaborator_id = c.id AND x.client_id = cl.id);
