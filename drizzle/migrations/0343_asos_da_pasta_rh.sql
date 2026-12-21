-- ASO dos ativos que estavam sem ASO no HUB, lidos das pastas do RH (OneDrive RH/01 DEPARTAMENTO PESSOAL/00 FUNCIONARIOS ATIVOS)
-- em 21/12/2026 a pedido do usuário. Data do exame = data do ASO; vencimento = exame + 12 meses − 1 dia (doc-status.ts asoExpiry).
-- Só entra quem continua sem ASO. Gustavo Rodrigues de Lima ficou de fora (pasta sem ASO).
INSERT INTO public.asos (collaborator_id, exam_date, expires_at, notes)
SELECT v.id, v.d, (v.d + interval '12 months' - interval '1 day')::date, 'Lançado da pasta do RH: ' || v.f
FROM (VALUES
  ('20c2618f-e37c-4b9c-8ea2-32a02cc89863'::uuid, DATE '2026-12-02', 'ASO - ALESSANDRO MARQUES.pdf'),
  ('a17a242b-a6c0-44d7-b064-36a18b5f65bf'::uuid, DATE '2026-12-03', 'ASO 03.12.2026  - ANDRE GOMES.pdf'),
  ('38b81318-a28a-464c-807a-5f1b2727c099'::uuid, DATE '2026-11-13', 'ASO - BETUEL TIAGO DA SILVA.pdf'),
  ('1a9dd54e-9f04-420d-95eb-1e4d35113925'::uuid, DATE '2026-11-18', 'ASO - COSME HENRIQUE RACAU JUNIOR.pdf'),
  ('b1725b41-999a-4be3-b87f-ae0d331d2321'::uuid, DATE '2026-12-10', 'ASO 10.12.2026 -  CRISTIANO BINATTI.pdf'),
  ('1f18bd76-5b0d-4dfe-a42c-78de6e5ab53e'::uuid, DATE '2026-11-11', 'ASO 11.11.2026 - DANIEL CANDIDO.pdf'),
  ('7f7c122b-a4a2-4bab-9480-191d430ec53d'::uuid, DATE '2026-11-12', 'ASO - DANILO DANDILO DE SOUZA DOS SANTOS.pdf'),
  ('ed0727a4-6a51-4dd1-a748-1ec755feda1d'::uuid, DATE '2026-12-11', 'ASO 11.12.2026 - FRANCISCO DONIZETE.pdf'),
  ('378b4438-6391-4ae0-837f-865de11a538c'::uuid, DATE '2026-12-11', 'ASO - FRANCISCO MARDNEY.pdf'),
  ('51ae9a5c-95b6-46af-abc2-30de721af669'::uuid, DATE '2026-09-29', 'FRANKLIN NUNES PEGO - ASO.pdf'),
  ('c64e00b8-7776-41ee-a4fa-b2d812fca486'::uuid, DATE '2026-12-11', 'ASO 11.12.2026 - JAIRO CANDIDO ALVES.pdf'),
  ('06f51f9d-5da5-469a-a36f-276fb8b4197c'::uuid, DATE '2026-11-12', 'ASO - JALISSON VELOSO DOS SANTOS.pdf'),
  ('82426c6b-7e03-4217-aa95-4f58d4889169'::uuid, DATE '2026-12-11', 'ASO 11.12.26- JOSE ASSIS DE OLIVEIRA.pdf'),
  ('a48e18c9-1774-4b88-9d99-2b5381aec99f'::uuid, DATE '2026-12-15', 'ASO 15.12.2026 Julio Cesar Ribeiro Per 2026.pdf'),
  ('726bce55-bf26-4569-8964-41be8f84f4f9'::uuid, DATE '2026-12-07', 'ASO 07.12.2026 - WAGNER MIRANDA.pdf'),
  ('fb3f2de4-4d9b-40f7-9a09-ef52ac57867a'::uuid, DATE '2026-12-11', 'ASO 11.12.2026 - WAGNER RIBEIRO.pdf')
) v(id, d, f)
WHERE NOT EXISTS (SELECT 1 FROM public.asos a WHERE a.collaborator_id = v.id);
