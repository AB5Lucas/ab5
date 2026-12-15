-- Treinamentos da semana de 14/12/2026 lançados por engano para Wagner Ribeiro de Jesus: são do Wagner Miranda.
-- Move agendamentos (NR-33 14/12, NR-35 16/12, NR-18 17/12), o item de conferência, os certificados
-- (NR-34 15/12, NR-35 16/12, NR-18 17/12) e troca nome/CPF/matrícula nos certificados e nas listas de presença.
UPDATE appointments SET collaborator_id = '726bce55-bf26-4569-8964-41be8f84f4f9', updated_at = now()
WHERE collaborator_id = 'fb3f2de4-4d9b-40f7-9a09-ef52ac57867a'
  AND id IN ('f90855ba-e85b-46b3-96c2-d1ba7e1f94cf', '89252311-0f33-4d5b-b690-34310a78d282', 'fdf46239-cde9-4e6b-a77f-2deabc5726b3');

UPDATE conference_items SET collaborator_id = '726bce55-bf26-4569-8964-41be8f84f4f9', updated_at = now()
WHERE collaborator_id = 'fb3f2de4-4d9b-40f7-9a09-ef52ac57867a' AND id = '86e83198-260c-4cf2-a6bf-3fe04ca5540b';

UPDATE training_certificates
SET collaborator_id = '726bce55-bf26-4569-8964-41be8f84f4f9',
    snapshot = snapshot || '{"name": "WAGNER MIRANDA", "cpf": "141.463.928-70", "registration": "2210"}'::jsonb
WHERE collaborator_id = 'fb3f2de4-4d9b-40f7-9a09-ef52ac57867a'
  AND id IN ('89e85738-3682-4b47-96e3-97ff020eaefd', '2c853ee1-54ce-4dad-a59f-c235a710cf08', '3e7bfe1b-08fb-4e74-a3bd-5449ce084cd2');

UPDATE attendance_lists
SET snapshot = jsonb_set(snapshot, '{people}', (
  SELECT jsonb_agg(CASE WHEN p->>'cpf' = '024.886.458-00' THEN '{"name": "WAGNER MIRANDA", "cpf": "141.463.928-70"}'::jsonb ELSE p END)
  FROM jsonb_array_elements(snapshot->'people') p))
WHERE id IN ('cbc817ad-96d9-466b-a725-0c056fcc304b', '4d5fd610-6891-4fe5-b107-d686ad439359', '66d8d175-9e6d-4870-977b-fe4fc938db9a',
             '65a9a7d8-7907-4712-bd47-b87151f5b2e2', 'd1372a4f-33b4-45d8-b878-8c0651ca7104', '5d116744-88e9-419a-82d4-6e74972a7367');
