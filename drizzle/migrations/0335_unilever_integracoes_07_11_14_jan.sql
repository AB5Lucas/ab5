-- Integração UNILEVER: 2 carros cheios (5 cada, com motorista) em 07/01 e 11/01/2027, misturando as obras de origem;
-- 14/01 fica de reposição para quem não fizer (1 pessoa já agendada). Os agendados (todos estavam em 11/01) mudam de data com o
-- histórico de remarcação; os liberados da aba Novos Clientes (efetivos) ganham agendamento às 08:00 com transporte.
CREATE TEMP TABLE _u (cid uuid, d date) ON COMMIT DROP;
INSERT INTO _u VALUES
  -- 07/01 (carro 1: Gabriel dirige, com Eder, Lucas Quirino, Valdemir e Thiago Barbosa;
  --        carro 2: Cristiano Aparecido dirige, com Eliano, Guilherme Gonçalves, Sihdnei e Matheus Jonathan)
  ('8c83ab88-7ffe-4aaa-8af0-a97d569661a0', '2027-01-07'), -- Gabriel Henrique Costa (motorista)
  ('f022c9e0-4699-4d4d-b814-f819bf328143', '2027-01-07'), -- Eder de Freitas da Silva
  ('6eecf27e-558b-4933-9e9a-9bc101fe127b', '2027-01-07'), -- Lucas Gabriel Quirino
  ('86f23504-78b1-4092-9bd3-8835592dbb92', '2027-01-07'), -- Valdemir de Carvalho
  ('b3b5044a-539b-4ba0-8a4d-10f2dcc80fd7', '2027-01-07'), -- Thiago Barbosa de Souza
  ('59a5ff2c-bb26-4040-993e-b1949a7c6e2f', '2027-01-07'), -- Cristiano Aparecido Petekevicius (motorista)
  ('92737681-7a0a-449c-871e-6226183011c2', '2027-01-07'), -- Eliano Tobias de Araujo (liberado)
  ('fb9b32e7-f6ef-4e8b-99ce-c2434596673c', '2027-01-07'), -- Guilherme Goncalves da Silva
  ('c6716bf0-de65-467c-8dee-a5c4ef5a9585', '2027-01-07'), -- Sihdnei Junior Andre
  ('b943106b-91a1-4269-bae9-8267355ca978', '2027-01-07'), -- Matheus Jonathan Braz de Viveiros (liberado)
  -- 11/01 (carro 1: Gilmar dirige, com Marcos Andre, Aparecido, Victor Hugo de Jesus e Celino;
  --        carro 2: Kauê dirige, com Vitor Hugo Costa, Maycon, Ricardo Cenedesi e Marcio Fernandes)
  ('d6428a6c-3fe6-41cc-b7c2-493de3bd1315', '2027-01-11'), -- Gilmar Jose Pinto (motorista)
  ('bcf94206-c568-487f-99a8-ab49b37977d7', '2027-01-11'), -- Marcos Andre Coimbra Costa
  ('8107f934-9f18-48b3-ab10-ec20e82216d0', '2027-01-11'), -- Aparecido da Silva
  ('b053fff9-3033-4139-a92d-1b31ff226306', '2027-01-11'), -- Victor Hugo de Jesus Augusto Nascimento
  ('053db52c-c765-4618-9f1e-e9698994b2a3', '2027-01-11'), -- Celino Dair Ferreira (liberado)
  ('0963fd3f-bc55-4c1a-9b59-06bceeea6c19', '2027-01-11'), -- Kauê Oliveira Pinto (motorista)
  ('25c02786-0869-489b-b4c9-aec61aadcb88', '2027-01-11'), -- Vitor Hugo Costa
  ('05127975-fefe-4f67-b109-ad971b89b0dd', '2027-01-11'), -- Maycon Roberto Ribeiro dos Santos
  ('e1fd6a03-69bb-4ec7-89dd-8bafaa8847a5', '2027-01-11'), -- Ricardo Cenedesi
  ('3daf1a7e-8d32-40d2-9637-f005170876d3', '2027-01-11'), -- Marcio Fernandes Pereira da Silva (liberado)
  -- 14/01: reposição para quem não fizer nos dois primeiros dias
  ('02c23478-6d4a-413c-822e-7442e6fedade', '2027-01-14'); -- Matheus Valentim Anselmo (liberado)

-- Agendados: muda a data e registra a remarcação (mesmo formato que a tela grava).
UPDATE public.appointments a
   SET reschedules = coalesce(a.reschedules, '[]'::jsonb)
         || jsonb_build_array(jsonb_build_object('at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                                                 'from_date', a.scheduled_date, 'from_time', a.scheduled_time)),
       scheduled_date = u.d
  FROM _u u
 WHERE a.collaborator_id = u.cid AND a.client_id = '9c24f614-1a7b-4876-9d01-62069d0ecfd0'
   AND a.type = 'integracao' AND a.status = 'agendado' AND a.scheduled_date <> u.d;

-- Liberados sem agendamento: cria a integração (o gatilho de onboarding tira da aba Novos Clientes).
INSERT INTO public.appointments (collaborator_id, client_id, type, status, scheduled_date, scheduled_time, needs_transport)
SELECT u.cid, '9c24f614-1a7b-4876-9d01-62069d0ecfd0', 'integracao', 'agendado', u.d, '08:00', true
  FROM _u u
 WHERE NOT EXISTS (SELECT 1 FROM public.appointments a
                    WHERE a.collaborator_id = u.cid AND a.client_id = '9c24f614-1a7b-4876-9d01-62069d0ecfd0'
                      AND a.type = 'integracao' AND a.status = 'agendado');
