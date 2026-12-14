-- Renovação (periódico) dos treinamentos que vencem em jan/2027 do pessoal da MARS, feita na semana passada em dias que
-- trabalharam, mais NR-33 e NR-35 do Jean Carlo Pintor (TST, NR-35 vence 12/01 e NR-33 02/03/2027). Pedido do usuário em
-- 14/12/2026. TST responsável: Neilson de Sousa.
--   NR-18 em 08/12: Marcio Luiz Adriano Rodrigues
--   NR-33 em 09/12: Jair, Marcelo Irineu, Reginaldo Costa, Luis Claudio, Jean Carlo Pintor
--   NR-34 em 10/12: Jair, Marcelo Irineu, Celio de Paiva Moreira
--   NR-35 em 11/12: Jean Carlo Pintor
-- (um treinamento por dia: mesmo instrutor, 8 h cada).
-- "Feito" segue o padrão da 0236: agendamento realizado + item da Conferência concluído + collaborator_trainings
-- (vencimento = conclusão + validade - 1 dia) + certificado (Periódico) e lista de presença em nome do Neilson.
CREATE TEMP TABLE _trn (collaborator_id uuid, training_id uuid, done_date date);
INSERT INTO _trn VALUES
  ('22d67da4-269a-4143-b994-9b2281a0ec1f', '12519cc4-871b-4f9e-8bfe-c159117ba9c7', DATE '2026-12-08'), -- Marcio Luiz · NR-18
  ('deece702-c829-44bb-ba79-c0463eb991dd', 'c76d1f69-575e-46ec-9c07-ed4a1b8c17e6', DATE '2026-12-11'), -- Jean · NR-35
  ('a6872bf1-f6b0-42dd-89fc-3832881f8e2a', '0e7e3f3b-dfbc-49c1-839b-23605a1834a6', DATE '2026-12-09'), -- Jair · NR-33
  ('1eba4e0b-fa9e-4046-bed4-0de56f58260c', '0e7e3f3b-dfbc-49c1-839b-23605a1834a6', DATE '2026-12-09'), -- Marcelo Irineu · NR-33
  ('620de2d6-c4a9-4a22-8174-2b9c376ba446', '0e7e3f3b-dfbc-49c1-839b-23605a1834a6', DATE '2026-12-09'), -- Reginaldo · NR-33
  ('924579d0-b047-427e-828c-d7d17b5b084c', '0e7e3f3b-dfbc-49c1-839b-23605a1834a6', DATE '2026-12-09'), -- Luis Claudio · NR-33
  ('deece702-c829-44bb-ba79-c0463eb991dd', '0e7e3f3b-dfbc-49c1-839b-23605a1834a6', DATE '2026-12-09'), -- Jean · NR-33
  ('a6872bf1-f6b0-42dd-89fc-3832881f8e2a', 'dfeced10-58da-4c00-be93-476bd44eb4df', DATE '2026-12-10'), -- Jair · NR-34
  ('1eba4e0b-fa9e-4046-bed4-0de56f58260c', 'dfeced10-58da-4c00-be93-476bd44eb4df', DATE '2026-12-10'), -- Marcelo Irineu · NR-34
  ('05a56ad0-86d1-4976-a1be-e1de6809e5c0', 'dfeced10-58da-4c00-be93-476bd44eb4df', DATE '2026-12-10'); -- Celio · NR-34

-- 1) Agendamentos realizados (08:00, horário do treinamento).
INSERT INTO public.appointments (type, collaborator_id, training_id, scheduled_date, scheduled_time, original_date, original_time,
                                 status, completed_date, completed_time, completed_at)
SELECT 'treinamento', t.collaborator_id, t.training_id, t.done_date, TIME '08:00', t.done_date, TIME '08:00',
       'realizado', t.done_date, TIME '08:00', now()
  FROM _trn t
 WHERE NOT EXISTS (SELECT 1 FROM public.appointments a WHERE a.collaborator_id = t.collaborator_id AND a.training_id = t.training_id
                     AND a.type = 'treinamento' AND a.scheduled_date = t.done_date AND a.status <> 'cancelado');

-- 2) Conferência concluída.
INSERT INTO public.conference_items (appointment_id, collaborator_id, type, training_id, client_id, document_date, status, completed_at)
SELECT a.id, a.collaborator_id, 'treinamento', a.training_id, NULL, t.done_date, 'concluido', now()
  FROM _trn t
  JOIN public.appointments a ON a.collaborator_id = t.collaborator_id AND a.training_id = t.training_id AND a.type = 'treinamento'
                            AND a.scheduled_date = t.done_date AND a.status = 'realizado'
 WHERE NOT EXISTS (SELECT 1 FROM public.conference_items ci WHERE ci.appointment_id = a.id);

-- 3) Cadastro de treinamentos (uma linha por pessoa e treinamento): renovação atualiza conclusão e vencimento.
INSERT INTO public.collaborator_trainings (collaborator_id, training_id, completed_at, expires_at)
SELECT t.collaborator_id, t.training_id, t.done_date,
       (t.done_date + make_interval(months => tr.validity_months) - INTERVAL '1 day')::date
  FROM _trn t JOIN public.trainings tr ON tr.id = t.training_id
ON CONFLICT (collaborator_id, training_id) DO UPDATE
   SET completed_at = EXCLUDED.completed_at, expires_at = EXCLUDED.expires_at, updated_at = now()
 WHERE public.collaborator_trainings.completed_at IS NULL OR public.collaborator_trainings.completed_at < EXCLUDED.completed_at;

-- 4) Certificados (Periódico, carga do periódico, 1 dia) em nome do Neilson.
INSERT INTO public.training_certificates (collaborator_id, training_id, training_date, tst_id, kind, kind_manual, version, snapshot, issued_by)
SELECT t.collaborator_id, t.training_id, t.done_date, i.id, 'renovacao', false,
       coalesce((SELECT max(version) FROM public.training_certificates x
                  WHERE x.collaborator_id = t.collaborator_id AND x.training_id = t.training_id), 0) + 1,
       jsonb_build_object(
         'name', upper(c.full_name), 'cpf', c.cpf, 'registration', c.registration_number,
         'trainingName', tr.name, 'subject', coalesce(cd.subject, tr.name), 'kind', 'renovacao',
         'phrase', replace(coalesce(cd.cert_phrase, ''), '{tipo}', 'Periódico'),
         'legalBasis', coalesce(cd.legal_basis, ''),
         'hours', coalesce(cd.workload_hours_periodic, cd.workload_hours),
         'date', t.done_date, 'startDate', NULL,
         'location', coalesce(cd.default_location, 'Mogi Guaçu'), 'program', coalesce(cd.program, ''),
         'tstName', upper(i.full_name),
         'tstTitle', concat_ws(' ', i.role_title, i.council, i.registration)),
       NULL
  FROM _trn t
  JOIN public.collaborators c ON c.id = t.collaborator_id
  JOIN public.trainings tr ON tr.id = t.training_id
  JOIN public.training_cert_data cd ON cd.training_id = t.training_id
  JOIN public.tst_instructors i ON upper(i.full_name) = 'NEILSON DE SOUSA'
 WHERE NOT EXISTS (SELECT 1 FROM public.training_certificates x WHERE x.collaborator_id = t.collaborator_id
                     AND x.training_id = t.training_id AND x.training_date = t.done_date AND x.tst_id = i.id);

-- 5) Lista de presença por treinamento e dia, em nome do Neilson.
INSERT INTO public.attendance_lists (training_id, training_date, tst_id, version, snapshot, issued_by)
SELECT g.training_id, g.done_date, i.id,
       (SELECT count(*) FROM public.attendance_lists x WHERE x.training_id = g.training_id AND x.training_date = g.done_date) + 1,
       jsonb_build_object(
         'subject', coalesce(cd.subject, upper(tr.name)), 'tstName', upper(i.full_name), 'date', g.done_date,
         'schedule', coalesce(cd.schedule_text, ''), 'hours', coalesce(cd.workload_hours_periodic, cd.workload_hours),
         'people', (SELECT jsonb_agg(jsonb_build_object('name', upper(c.full_name), 'cpf', c.cpf) ORDER BY upper(c.full_name))
                      FROM _trn t JOIN public.collaborators c ON c.id = t.collaborator_id
                     WHERE t.training_id = g.training_id AND t.done_date = g.done_date)),
       NULL
  FROM (SELECT DISTINCT training_id, done_date FROM _trn) g
  JOIN public.trainings tr ON tr.id = g.training_id
  JOIN public.training_cert_data cd ON cd.training_id = g.training_id
  JOIN public.tst_instructors i ON upper(i.full_name) = 'NEILSON DE SOUSA'
 WHERE NOT EXISTS (SELECT 1 FROM public.attendance_lists x WHERE x.training_id = g.training_id AND x.training_date = g.done_date
                     AND x.tst_id = i.id AND x.snapshot->'people' @> (SELECT jsonb_agg(jsonb_build_object('cpf', c.cpf))
                       FROM _trn t JOIN public.collaborators c ON c.id = t.collaborator_id
                      WHERE t.training_id = g.training_id AND t.done_date = g.done_date));

DROP TABLE _trn;
