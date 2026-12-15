-- Escala 5x2 (a partir de 16/12/2026): 46 colaboradores folgam na quinta 17/12 (FOLGA REMUNERADA) para trabalhar
-- no sábado 19/12 na MARS MM. No sábado entram no quadro da MARS MM sem serviço distribuído (service_assigned = false),
-- para o encarregado alocar nos trabalhos pela aba Serviços. Pedido do usuário em 15/12/2026.
CREATE TEMP TABLE _p (id uuid);
INSERT INTO _p (id) VALUES
  ('8ff8135e-a34d-43d9-8077-9e24a6f40973'::uuid) /* 10000002 Felipe Hideki Oki */,
  ('d5fb75fd-819d-40c6-94bf-30826bc42048'::uuid) /* 1548 Genivaldo Ribeiro Costa */,
  ('26d04cc6-bad3-440b-923c-8dc414f9403b'::uuid) /* 232 Jaco de Souza Abrantes */,
  ('892c342e-0136-4e90-9f75-1b63b5dcbdf6'::uuid) /* 1987 Rikelme Augusto da Silva Calixto */,
  ('d4763083-3f13-4bdb-8183-24657493fc9f'::uuid) /* 2130 Alex Aparecido Queiroga */,
  ('760328a0-280f-45b8-9d42-df755d234564'::uuid) /* 307 Cristiano Oliveira Marquez */,
  ('0963fd3f-bc55-4c1a-9b59-06bceeea6c19'::uuid) /* 1996 Kauê Oliveira Pinto */,
  ('86f23504-78b1-4092-9bd3-8835592dbb92'::uuid) /* 1388 Valdemir de Carvalho */,
  ('57de16f7-e698-477c-bf98-2dbb31686295'::uuid) /* 1981 Guilherme Fernando de Oliveira */,
  ('620de2d6-c4a9-4a22-8174-2b9c376ba446'::uuid) /* 284 Reginaldo Costa */,
  ('59a5ff2c-bb26-4040-993e-b1949a7c6e2f'::uuid) /* 1056 Cristiano Aparecido Petekevicius */,
  ('02c23478-6d4a-413c-822e-7442e6fedade'::uuid) /* 2120 Matheus Valentim Anselmo */,
  ('25c02786-0869-489b-b4c9-aec61aadcb88'::uuid) /* 1057 Vitor Hugo Costa */,
  ('02c4daf9-34fb-4058-a630-d334f8c09673'::uuid) /* 1781 Lucas Roberto Prete */,
  ('221a14a1-f24d-4a99-b664-13a03f708aa0'::uuid) /* 2129 Gustavo Henrique de Oliveira */,
  ('f022c9e0-4699-4d4d-b814-f819bf328143'::uuid) /* 1270 Eder de Freitas da Silva */,
  ('3daf1a7e-8d32-40d2-9637-f005170876d3'::uuid) /* 1848 Marcio Fernandes Pereira da Silva */,
  ('e41aaed0-1e5a-40e2-8172-c7ebfd86529b'::uuid) /* 1258 Cristiano Rodrigues da Silva */,
  ('67b5d086-af47-4180-912a-8780faf943d5'::uuid) /* 1124 Joaquim Pereira Dourado */,
  ('22d67da4-269a-4143-b994-9b2281a0ec1f'::uuid) /* 2060 Marcio Luiz Adriano Rodrigues */,
  ('be674ddd-1558-4a5f-970d-b39617f2dc90'::uuid) /* 1914 Julio Cesar Goulart de Freitas */,
  ('9968692a-4e47-4a45-951c-195ed351aef7'::uuid) /* 1574 Marcelo Moreno da Silva */,
  ('b14543b6-29ba-4571-90c7-c8e21cce3943'::uuid) /* 243 Marcelo Cenedesi */,
  ('1cec592f-c329-4682-be5c-39533014c5ff'::uuid) /* 1463 Carlos Ferreira dos Santos */,
  ('74ef45dc-f69d-4816-adba-57a111b3e6e1'::uuid) /* 1364 Leandro Moacir Rodrigues da Silva */,
  ('67a5f1ad-b076-4909-8e7a-6b2c8d79c44a'::uuid) /* 2096 Edivaldo Souza de Almeida */,
  ('d6428a6c-3fe6-41cc-b7c2-493de3bd1315'::uuid) /* 428 Gilmar Jose Pinto */,
  ('8c83ab88-7ffe-4aaa-8af0-a97d569661a0'::uuid) /* 1577 Gabriel Henrique Costa */,
  ('ac3c16be-7dc0-4800-95d8-98b01f27a739'::uuid) /* 2170 João Pedro de Alkimi Bruneto */,
  ('b1d84ce0-e87d-4208-8bad-66924afac269'::uuid) /* 605 Everaldo de Brito */,
  ('9e5be384-9a63-441f-9f23-35b22b53039b'::uuid) /* 10000000 Silvio Luiz Lauro */,
  ('1eba4e0b-fa9e-4046-bed4-0de56f58260c'::uuid) /* 2055 Marcelo Irineu da Silva */,
  ('a6872bf1-f6b0-42dd-89fc-3832881f8e2a'::uuid) /* 2052 Jair Carlos Ferreira */,
  ('c6716bf0-de65-467c-8dee-a5c4ef5a9585'::uuid) /* 587 Sihdnei Junior Andre */,
  ('0844981c-447f-4388-9f48-a0a8e0b2d16f'::uuid) /* 1434 Cesar Carlos Barbosa */,
  ('8107f934-9f18-48b3-ab10-ec20e82216d0'::uuid) /* 2100 Aparecido da Silva */,
  ('bf8c074f-4d92-447f-a2f1-efbb8fc43681'::uuid) /* 1777 Marcelo da Silva Duran */,
  ('57e550a3-3562-471e-98c8-202ac4990dc5'::uuid) /* 1895 Mauro Antonio da Costa Oliveira */,
  ('924579d0-b047-427e-828c-d7d17b5b084c'::uuid) /* 1578 Luis Claudio Silva Pereira */,
  ('6eecf27e-558b-4933-9e9a-9bc101fe127b'::uuid) /* 1644 Lucas Gabriel Quirino */,
  ('05a56ad0-86d1-4976-a1be-e1de6809e5c0'::uuid) /* 1294 Celio de Paiva Moreira */,
  ('2253fd1b-454a-4b6a-a4c6-4162bbd5a87a'::uuid) /* 1985 Carlos Alberto Correia Costa */,
  ('adf38150-4d66-44ac-a0ec-fd6448c12235'::uuid) /* 1923 Gleydson Roberto da Silva Duarte */,
  ('661da662-b8dc-415f-91d0-f7e54907e845'::uuid) /* 2202 Rodrigo Pereira da Silva */,
  ('fc3305b8-9d65-4413-8b39-06ff8b91288c'::uuid) /* 2032 Joel dos Santos Tomaz */,
  ('3ee97c05-4311-47dc-ab37-407eb581f0ce'::uuid) /* 2182 José Carlos Lopes de Oliveira */;

INSERT INTO public.days_off (collaborator_id, date, end_date, reason)
SELECT p.id, DATE '2026-12-17', DATE '2026-12-17', 'FOLGA REMUNERADA'
  FROM _p p
 WHERE NOT EXISTS (SELECT 1 FROM public.days_off d WHERE d.collaborator_id = p.id
                    AND d.date <= DATE '2026-12-17' AND coalesce(d.end_date, d.date) >= DATE '2026-12-17');

-- Mesmo serviço que o sistema usa ao pôr alguém no quadro do cliente sem distribuir (1º serviço ativo pelo nome).
INSERT INTO public.daily_allocations (schedule_id, work_id, collaborator_id, position_id, driver, source, confirmation_status, service_assigned, sort_order)
SELECT public.ensure_schedule(DATE '2026-12-19'),
       (SELECT w.id FROM public.works w WHERE w.client_id = '2bdaa336-23f9-473c-93bb-c3188c134545' AND w.active ORDER BY w.name LIMIT 1),
       p.id, c.position_id, false, 'manual', 'pending', false, 0
  FROM _p p JOIN public.collaborators c ON c.id = p.id
 WHERE NOT EXISTS (SELECT 1 FROM public.daily_allocations x JOIN public.daily_schedules s ON s.id = x.schedule_id
                    WHERE s.schedule_date = DATE '2026-12-19' AND x.collaborator_id = p.id);

UPDATE public.schedule_client_visibility SET visible = true, updated_at = now()
 WHERE schedule_date = DATE '2026-12-19' AND client_id = '2bdaa336-23f9-473c-93bb-c3188c134545';
INSERT INTO public.schedule_client_visibility (schedule_date, client_id, visible)
SELECT DATE '2026-12-19', '2bdaa336-23f9-473c-93bb-c3188c134545', true
 WHERE NOT EXISTS (SELECT 1 FROM public.schedule_client_visibility
                    WHERE schedule_date = DATE '2026-12-19' AND client_id = '2bdaa336-23f9-473c-93bb-c3188c134545');
DROP TABLE _p;
