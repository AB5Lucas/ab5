-- Agendamentos de integração na UNILEVER (sem horário), pedido do usuário em 08/12/2026:
--   14/12/2026: Marcos Andre (201), Valdemir (1388), Thiago (2140), Victor Hugo de Jesus (2145), Kauê (1996),
--               Guilherme (1125), Cristiano (1056), Eder (1270), Gabriel (1577).
--   17/12/2026: Sihdnei (587) e Aparecido (2100), que estão na YARA, Ryan (2107), Maycon (666), Henrique (2115),
--               Gilmar (428), Lucas Quirino (1644), Vitor Hugo Costa (1057).
-- Alan Denilson Ferreira (2110) fica só com a integração de 10/12. Quem tem a integração agendada sai de Novos Clientes.
INSERT INTO public.appointments (type, collaborator_id, scheduled_date, client_id)
SELECT 'integracao', c.id, v.d, cl.id
  FROM (VALUES ('201', DATE '2026-12-14'), ('1388', DATE '2026-12-14'), ('2140', DATE '2026-12-14'),
               ('2145', DATE '2026-12-14'), ('1996', DATE '2026-12-14'), ('1125', DATE '2026-12-14'),
               ('1056', DATE '2026-12-14'), ('1270', DATE '2026-12-14'), ('1577', DATE '2026-12-14'),
               ('587', DATE '2026-12-17'), ('2100', DATE '2026-12-17'), ('2107', DATE '2026-12-17'),
               ('666', DATE '2026-12-17'), ('2115', DATE '2026-12-17'), ('428', DATE '2026-12-17'),
               ('1644', DATE '2026-12-17'), ('1057', DATE '2026-12-17')) AS v(reg, d)
  JOIN public.collaborators c ON c.registration_number = v.reg
  JOIN public.clients cl ON cl.name = 'UNILEVER'
 WHERE NOT EXISTS (SELECT 1 FROM public.appointments a WHERE a.type = 'integracao' AND a.collaborator_id = c.id
                    AND a.client_id = cl.id AND a.scheduled_date = v.d AND a.status <> 'cancelado');

UPDATE public.client_onboardings o
   SET status = 'concluido', completed_at = coalesce(o.completed_at, now())
  FROM public.collaborators c, public.clients cl
 WHERE c.id = o.collaborator_id AND cl.id = o.client_id
   AND cl.name = 'UNILEVER'
   AND c.registration_number IN ('201','1388','2140','2145','1996','1125','1056','1270','1577',
                                 '587','2100','2107','666','2115','428','1644','1057')
   AND o.status IN ('pendente', 'liberado')
   AND EXISTS (SELECT 1 FROM public.appointments a WHERE a.type = 'integracao' AND a.status = 'agendado'
                AND a.collaborator_id = o.collaborator_id AND a.client_id = o.client_id);
