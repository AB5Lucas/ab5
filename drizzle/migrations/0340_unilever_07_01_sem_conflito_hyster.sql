-- Integração UNILEVER: Eliano e Valdemir estão no efetivo da HYSTER (Contrato de Limpeza 2027) em 07/01/2027.
-- Eles passam para 11/01 e, no lugar deles em 07/01, vão Kauê e Aparecido (sem escala em 07/01).
-- Carros de 07/01: Gabriel (Eder, Lucas Quirino, Aparecido, Thiago Barbosa) e Cristiano Aparecido (Kauê, Guilherme, Sihdnei, Matheus Jonathan).
-- Carros de 11/01: Gilmar (Marcos Andre, Valdemir, Victor Hugo de Jesus, Celino) e Vitor Hugo Costa (Eliano, Maycon, Ricardo, Marcio Fernandes).
CREATE TEMP TABLE _u (cid uuid, d date) ON COMMIT DROP;
INSERT INTO _u VALUES
  ('92737681-7a0a-449c-871e-6226183011c2', '2027-01-11'), -- Eliano Tobias de Araujo
  ('86f23504-78b1-4092-9bd3-8835592dbb92', '2027-01-11'), -- Valdemir de Carvalho
  ('0963fd3f-bc55-4c1a-9b59-06bceeea6c19', '2027-01-07'), -- Kauê Oliveira Pinto
  ('8107f934-9f18-48b3-ab10-ec20e82216d0', '2027-01-07'); -- Aparecido da Silva

UPDATE public.appointments a
   SET reschedules = coalesce(a.reschedules, '[]'::jsonb)
         || jsonb_build_array(jsonb_build_object('at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                                                 'from_date', a.scheduled_date, 'from_time', a.scheduled_time)),
       scheduled_date = u.d
  FROM _u u
 WHERE a.collaborator_id = u.cid AND a.client_id = '9c24f614-1a7b-4876-9d01-62069d0ecfd0'
   AND a.type = 'integracao' AND a.status = 'agendado' AND a.scheduled_date <> u.d;
