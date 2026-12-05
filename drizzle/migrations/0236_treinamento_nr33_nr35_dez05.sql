-- Treinamento de 05/12/2026: só Nicolas, Victor (Jesus), Victor (Tagliolatto), Breno e João Vitor compareceram, e fizeram
-- apenas NR-33 e NR-35, ambos iniciais. Pedido do usuário em 05/12/2026:
--   NR-35 (8h) em 03/12 (quinta); NR-33 Autorizados/Vigia (16h) em 04/12 e 05/12 (sexta e sábado).
--   Marcar os 10 treinamentos como feitos e emitir os certificados em nome do TST Danilo de Oliveira.
-- "Feito" segue o padrão dos treinamentos concluídos na semana: agendamento realizado + item da Conferência concluído +
-- collaborator_trainings (vencimento = conclusão + validade - 1 dia). Certificados: nova versão (reemissão), mantendo
-- a v1 pré-emitida em 30/11 em nome da Ana Claudia.

-- 1) TST Danilo de Oliveira no cadastro de instrutores.
INSERT INTO public.tst_instructors (full_name, cpf, registration, council, role_title, active)
SELECT 'DANILO DE OLIVEIRA', c.cpf, '032892/SP', 'MTE', 'Téc. Seg. Trabalho', true
  FROM public.collaborators c
 WHERE c.id = 'aac05e2b-23cf-4aef-ac67-8e3ee787b193'
   AND NOT EXISTS (SELECT 1 FROM public.tst_instructors WHERE upper(full_name) = 'DANILO DE OLIVEIRA');

-- Os 10 agendamentos (5 pessoas x NR-33/NR-35) e a data real de cada treinamento.
CREATE TEMP TABLE _trn AS
SELECT a.id AS appointment_id, a.collaborator_id, a.training_id, a.type, a.client_id, a.notes, a.scheduled_time,
       CASE WHEN a.training_id = 'c76d1f69-575e-46ec-9c07-ed4a1b8c17e6' THEN DATE '2026-12-03' ELSE DATE '2026-12-05' END AS done_date,
       CASE WHEN a.training_id = 'c76d1f69-575e-46ec-9c07-ed4a1b8c17e6' THEN NULL ELSE DATE '2026-12-04' END AS start_date
  FROM public.appointments a
 WHERE a.id IN (
   -- NR-33
   'cea95118-db6d-4f9d-bf82-a1d82b94eaa6', '8cbb7022-7d4f-47b8-b0bb-1b92f4b00966', 'ea079951-a2b3-4448-a07f-6819ff65499b',
   '077cb14d-0301-481d-90fd-2b83c237e348', '5aba5f40-1000-4b20-a1e0-e96ee44a12cd',
   -- NR-35
   '5fb4e6e7-9e1e-459d-9201-e17fbb10a6a1', 'cd0d8727-7a8e-4b9d-bbf2-a09591cc612f', '65ce2a75-848e-4e10-bd0d-9d35d94281e9',
   '6ca971b2-eb1e-41d4-afae-d914351dfd18', 'cfff469c-8f0f-4300-ad15-91c485e7d674');

-- 2) Agendamentos realizados.
UPDATE public.appointments a
   SET status = 'realizado', completed_date = t.done_date, completed_time = coalesce(t.scheduled_time, TIME '07:00'),
       completed_at = now()
  FROM _trn t
 WHERE a.id = t.appointment_id;

-- 3) Conferência concluída.
INSERT INTO public.conference_items (appointment_id, collaborator_id, type, training_id, client_id, document_date, notes,
                                     status, completed_at)
SELECT t.appointment_id, t.collaborator_id, t.type, t.training_id, t.client_id, t.done_date, t.notes, 'concluido', now()
  FROM _trn t
 WHERE NOT EXISTS (SELECT 1 FROM public.conference_items ci WHERE ci.appointment_id = t.appointment_id);
UPDATE public.conference_items ci
   SET status = 'concluido', document_date = t.done_date, completed_at = coalesce(ci.completed_at, now())
  FROM _trn t
 WHERE ci.appointment_id = t.appointment_id AND ci.status <> 'concluido';

-- 4) Cadastro de treinamentos (NR-33: 12 meses; NR-35: 24 meses).
INSERT INTO public.collaborator_trainings (collaborator_id, training_id, completed_at, expires_at)
SELECT t.collaborator_id, t.training_id, t.done_date,
       (t.done_date + make_interval(months => tr.validity_months) - INTERVAL '1 day')::date
  FROM _trn t JOIN public.trainings tr ON tr.id = t.training_id
 WHERE NOT EXISTS (SELECT 1 FROM public.collaborator_trainings ct
                    WHERE ct.collaborator_id = t.collaborator_id AND ct.training_id = t.training_id
                      AND ct.completed_at = t.done_date);

-- 5) Certificados em nome do Danilo: nova versão por pessoa/curso, com as datas e carga horária do treinamento inicial.
INSERT INTO public.training_certificates (collaborator_id, training_id, training_date, tst_id, kind, kind_manual, version,
                                          snapshot, issued_by)
SELECT t.collaborator_id, t.training_id, DATE '2026-12-05', i.id, 'inicial', false,
       coalesce((SELECT max(version) FROM public.training_certificates x
                  WHERE x.collaborator_id = t.collaborator_id AND x.training_id = t.training_id), 0) + 1,
       jsonb_build_object(
         'name', upper(c.full_name),
         'cpf', c.cpf,
         'registration', c.registration_number,
         'trainingName', tr.name,
         'subject', coalesce(cd.subject, tr.name),
         'kind', 'inicial',
         'phrase', replace(coalesce(cd.cert_phrase, ''), '{tipo}', 'Inicial'),
         'legalBasis', coalesce(cd.legal_basis, ''),
         'hours', cd.workload_hours,
         'date', t.done_date,
         'startDate', t.start_date,
         'location', coalesce(cd.default_location, 'Mogi Guaçu'),
         'program', coalesce(cd.program, ''),
         'tstName', 'DANILO DE OLIVEIRA',
         'tstTitle', 'Téc. Seg. Trabalho MTE 032892/SP'),
       NULL
  FROM _trn t
  JOIN public.collaborators c ON c.id = t.collaborator_id
  JOIN public.trainings tr ON tr.id = t.training_id
  JOIN public.training_cert_data cd ON cd.training_id = t.training_id
  JOIN public.tst_instructors i ON upper(i.full_name) = 'DANILO DE OLIVEIRA'
 WHERE NOT EXISTS (SELECT 1 FROM public.training_certificates x
                    WHERE x.collaborator_id = t.collaborator_id AND x.training_id = t.training_id AND x.tst_id = i.id);

DROP TABLE _trn;
