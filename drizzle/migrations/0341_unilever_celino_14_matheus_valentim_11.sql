-- Integração UNILEVER: Celino passa para 14/01/2027 (reposição) e Matheus Valentim entra no lugar dele em 11/01.
-- Motoristas combinados (não ficam gravados no agendamento):
--   07/01: Cristiano Aparecido e Sihdnei Junior;  11/01: Maycon Roberto e Ricardo Cenedesi.
CREATE TEMP TABLE _u (cid uuid, d date) ON COMMIT DROP;
INSERT INTO _u VALUES
  ('053db52c-c765-4618-9f1e-e9698994b2a3', '2027-01-14'), -- Celino Dair Ferreira
  ('02c23478-6d4a-413c-822e-7442e6fedade', '2027-01-11'); -- Matheus Valentim Anselmo

UPDATE public.appointments a
   SET reschedules = coalesce(a.reschedules, '[]'::jsonb)
         || jsonb_build_array(jsonb_build_object('at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                                                 'from_date', a.scheduled_date, 'from_time', a.scheduled_time)),
       scheduled_date = u.d
  FROM _u u
 WHERE a.collaborator_id = u.cid AND a.client_id = '9c24f614-1a7b-4876-9d01-62069d0ecfd0'
   AND a.type = 'integracao' AND a.status = 'agendado' AND a.scheduled_date <> u.d;
