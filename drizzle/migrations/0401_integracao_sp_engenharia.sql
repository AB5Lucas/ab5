-- 29/12/2026 (pedido do usuário): integração na SP Engenharia de Agnaldo Miranda de Jesus e Marcio Luiz Adriano Rodrigues, com o
-- vencimento do grupo (01/03/2027). Data da integração não informada: um ano antes do vencimento (admitidos depois de 15/01/2026).
INSERT INTO public.client_integrations (collaborator_id, client_id, integration_date, expires_at, notes)
SELECT c.id, k.id, '2026-03-01', '2027-03-01', 'Vencimento informado pelo Lucas em 29/12/2026; confirmar a data da integração.'
  FROM public.collaborators c JOIN public.clients k ON k.id = '1d1485de-c753-4344-a8ed-daf4a822e176'
 WHERE c.id IN ('f4f8ab95-493d-46ff-92d2-c9f01453f803', '22d67da4-269a-4143-b994-9b2281a0ec1f')
   AND NOT EXISTS (SELECT 1 FROM public.client_integrations i WHERE i.collaborator_id = c.id AND i.client_id = k.id);
