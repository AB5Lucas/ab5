-- Escala da MARS MM em 18/12/2026, pela lista do usuário (efetivo do dia). Nomes da lista → serviços:
--   Adm → Administrativo; Contrato Wet → Adc - Oficiais de Limpeza Wet; Contrato Sanitation → Contrato Sanitation;
--   Premix → FORNECIMENTO DE MDO PARA LIMPEZA DO PREMIX - C&T (escolha do usuário); Limpeza Inbound → MARS MM - INBOUD;
--   Tubulação Autoclave → MONTAGEM NOVOS TRECHOS DE LINHAS DE AGUA PLANTA WET REV1 (onde estavam em 17/12);
--   Andaime → Contrato Andaimes; Ciclofiltro MA → Adc - Ciclofiltro MA/MT; Ciclofiltro MT → Adc - Ciclfiltro MT;
--   Dinho T1/T3 → MDO AJUDANTES DRY - T1/T3.
CREATE TEMP TABLE _m18 (cid uuid, wid uuid) ON COMMIT DROP;
INSERT INTO _m18 VALUES
  -- Administrativo
  ('8ff8135e-a34d-43d9-8077-9e24a6f40973', '1ebf3d98-bc76-49dd-83d6-594cf5868ceb'), -- Felipe Hideki Oki
  ('d5fb75fd-819d-40c6-94bf-30826bc42048', '1ebf3d98-bc76-49dd-83d6-594cf5868ceb'), -- Genivaldo Ribeiro Costa
  ('26d04cc6-bad3-440b-923c-8dc414f9403b', '1ebf3d98-bc76-49dd-83d6-594cf5868ceb'), -- Jaco de Souza Abrantes
  ('892c342e-0136-4e90-9f75-1b63b5dcbdf6', '1ebf3d98-bc76-49dd-83d6-594cf5868ceb'), -- Rikelme Augusto da Silva Calixto
  ('d4763083-3f13-4bdb-8183-24657493fc9f', '1ebf3d98-bc76-49dd-83d6-594cf5868ceb'), -- Alex Aparecido Queiroga
  -- Adc - Oficiais de Limpeza Wet
  ('86f23504-78b1-4092-9bd3-8835592dbb92', 'f36d1738-cb3f-4f1d-86a7-142497a0afdc'), -- Valdemir de Carvalho
  ('57de16f7-e698-477c-bf98-2dbb31686295', 'f36d1738-cb3f-4f1d-86a7-142497a0afdc'), -- Guilherme Fernando de Oliveira
  -- Contrato Sanitation
  ('760328a0-280f-45b8-9d42-df755d234564', '895a510a-819c-4853-8b10-a417a393cb65'), -- Cristiano Oliveira Marquez
  ('620de2d6-c4a9-4a22-8174-2b9c376ba446', '895a510a-819c-4853-8b10-a417a393cb65'), -- Reginaldo Costa
  -- FORNECIMENTO DE MDO PARA LIMPEZA DO PREMIX - C&T
  ('59a5ff2c-bb26-4040-993e-b1949a7c6e2f', 'afaef952-789c-4380-a3c0-0f32cacff4d1'), -- Cristiano Aparecido Petekevicius
  ('3daf1a7e-8d32-40d2-9637-f005170876d3', 'afaef952-789c-4380-a3c0-0f32cacff4d1'), -- Marcio Fernandes Pereira da Silva
  ('0963fd3f-bc55-4c1a-9b59-06bceeea6c19', 'afaef952-789c-4380-a3c0-0f32cacff4d1'), -- Kauê Oliveira Pinto
  ('25c02786-0869-489b-b4c9-aec61aadcb88', 'afaef952-789c-4380-a3c0-0f32cacff4d1'), -- Vitor Hugo Costa
  ('221a14a1-f24d-4a99-b664-13a03f708aa0', 'afaef952-789c-4380-a3c0-0f32cacff4d1'), -- Gustavo Henrique de Oliveira
  ('6eecf27e-558b-4933-9e9a-9bc101fe127b', 'afaef952-789c-4380-a3c0-0f32cacff4d1'), -- Lucas Gabriel Quirino
  -- MARS MM - INBOUD
  ('92737681-7a0a-449c-871e-6226183011c2', '12e10753-86a2-457e-83d3-b6e08d7ed7f6'), -- Eliano Tobias de Araujo
  ('b1d84ce0-e87d-4208-8bad-66924afac269', '12e10753-86a2-457e-83d3-b6e08d7ed7f6'), -- Everaldo de Brito
  -- MONTAGEM NOVOS TRECHOS DE LINHAS DE AGUA PLANTA WET REV1
  ('2253fd1b-454a-4b6a-a4c6-4162bbd5a87a', 'bd976135-a2f4-46db-a1db-2c08e7746308'), -- Carlos Alberto Correia Costa
  ('adf38150-4d66-44ac-a0ec-fd6448c12235', 'bd976135-a2f4-46db-a1db-2c08e7746308'), -- Gleydson Roberto da Silva Duarte
  ('661da662-b8dc-415f-91d0-f7e54907e845', 'bd976135-a2f4-46db-a1db-2c08e7746308'), -- Rodrigo Pereira da Silva
  ('fc3305b8-9d65-4413-8b39-06ff8b91288c', 'bd976135-a2f4-46db-a1db-2c08e7746308'), -- Joel dos Santos Tomaz
  ('3ee97c05-4311-47dc-ab37-407eb581f0ce', 'bd976135-a2f4-46db-a1db-2c08e7746308'), -- José Carlos Lopes de Oliveira
  -- Contrato Andaimes
  ('96d4c123-3881-43ce-8deb-4cadbd3eed51', 'a0655105-9aa3-4104-a3a0-a5ff1cb596bd'), -- Neilson de Sousa
  ('05127975-fefe-4f67-b109-ad971b89b0dd', 'a0655105-9aa3-4104-a3a0-a5ff1cb596bd'), -- Maycon Roberto Ribeiro dos Santos
  ('e41aaed0-1e5a-40e2-8172-c7ebfd86529b', 'a0655105-9aa3-4104-a3a0-a5ff1cb596bd'), -- Cristiano Rodrigues da Silva
  ('22d67da4-269a-4143-b994-9b2281a0ec1f', 'a0655105-9aa3-4104-a3a0-a5ff1cb596bd'), -- Marcio Luiz Adriano Rodrigues
  ('be674ddd-1558-4a5f-970d-b39617f2dc90', 'a0655105-9aa3-4104-a3a0-a5ff1cb596bd'), -- Julio Cesar Goulart de Freitas
  ('40eec3b5-71c4-40ba-abd9-2e9db72f7b69', 'a0655105-9aa3-4104-a3a0-a5ff1cb596bd'), -- Matheus Fernando Quirino
  ('9968692a-4e47-4a45-951c-195ed351aef7', 'a0655105-9aa3-4104-a3a0-a5ff1cb596bd'), -- Marcelo Moreno da Silva
  ('b14543b6-29ba-4571-90c7-c8e21cce3943', 'a0655105-9aa3-4104-a3a0-a5ff1cb596bd'), -- Marcelo Cenedesi
  ('1cec592f-c329-4682-be5c-39533014c5ff', 'a0655105-9aa3-4104-a3a0-a5ff1cb596bd'), -- Carlos Ferreira dos Santos
  -- Adc - Ciclofiltro MA/MT
  ('74ef45dc-f69d-4816-adba-57a111b3e6e1', 'db824c21-1563-4a0d-8f5e-27770e702265'), -- Leandro Moacir Rodrigues da Silva
  ('67a5f1ad-b076-4909-8e7a-6b2c8d79c44a', 'db824c21-1563-4a0d-8f5e-27770e702265'), -- Edivaldo Souza de Almeida
  ('d6428a6c-3fe6-41cc-b7c2-493de3bd1315', 'db824c21-1563-4a0d-8f5e-27770e702265'), -- Gilmar Jose Pinto
  -- Adc - Ciclfiltro MT
  ('9e5be384-9a63-441f-9f23-35b22b53039b', '47ba6ab6-862a-4fc0-953a-f67afcdb4216'), -- Silvio Luiz Lauro
  ('1eba4e0b-fa9e-4046-bed4-0de56f58260c', '47ba6ab6-862a-4fc0-953a-f67afcdb4216'), -- Marcelo Irineu da Silva
  ('a6872bf1-f6b0-42dd-89fc-3832881f8e2a', '47ba6ab6-862a-4fc0-953a-f67afcdb4216'), -- Jair Carlos Ferreira
  ('fb9b32e7-f6ef-4e8b-99ce-c2434596673c', '47ba6ab6-862a-4fc0-953a-f67afcdb4216'), -- Guilherme Goncalves da Silva
  ('c6716bf0-de65-467c-8dee-a5c4ef5a9585', '47ba6ab6-862a-4fc0-953a-f67afcdb4216'), -- Sihdnei Junior Andre
  ('0844981c-447f-4388-9f48-a0a8e0b2d16f', '47ba6ab6-862a-4fc0-953a-f67afcdb4216'), -- Cesar Carlos Barbosa
  ('57e550a3-3562-471e-98c8-202ac4990dc5', '47ba6ab6-862a-4fc0-953a-f67afcdb4216'), -- Mauro Antonio da Costa Oliveira
  ('f022c9e0-4699-4d4d-b814-f819bf328143', '47ba6ab6-862a-4fc0-953a-f67afcdb4216'), -- Eder de Freitas da Silva
  ('67b5d086-af47-4180-912a-8780faf943d5', '47ba6ab6-862a-4fc0-953a-f67afcdb4216'), -- Joaquim Pereira Dourado
  -- MDO AJUDANTES DRY - T1
  ('8c83ab88-7ffe-4aaa-8af0-a97d569661a0', '6d81b960-d114-49f1-a465-8c8388b09aaa'), -- Gabriel Henrique Costa
  ('02c23478-6d4a-413c-822e-7442e6fedade', '6d81b960-d114-49f1-a465-8c8388b09aaa'), -- Matheus Valentim Anselmo
  ('02c4daf9-34fb-4058-a630-d334f8c09673', '6d81b960-d114-49f1-a465-8c8388b09aaa'), -- Lucas Roberto Prete
  -- MDO AJUDANTES DRY - T3
  ('05a56ad0-86d1-4976-a1be-e1de6809e5c0', '27be9961-854a-447e-abf2-960eff0522dc'), -- Celio de Paiva Moreira
  ('bf8c074f-4d92-447f-a2f1-efbb8fc43681', '27be9961-854a-447e-abf2-960eff0522dc'), -- Marcelo da Silva Duran
  ('924579d0-b047-427e-828c-d7d17b5b084c', '27be9961-854a-447e-abf2-960eff0522dc'); -- Luis Claudio Silva Pereira

UPDATE public.daily_allocations a
   SET work_id = m.wid, service_assigned = true
  FROM _m18 m, public.daily_schedules s
 WHERE s.id = a.schedule_id AND s.schedule_date = DATE '2026-12-18' AND a.collaborator_id = m.cid
   AND (a.work_id IS DISTINCT FROM m.wid OR NOT a.service_assigned);

INSERT INTO public.daily_allocations (schedule_id, work_id, collaborator_id, position_id, source, confirmation_status, service_assigned)
SELECT public.ensure_schedule(DATE '2026-12-18'), m.wid, m.cid, c.position_id, 'manual', 'pending', true
  FROM _m18 m JOIN public.collaborators c ON c.id = m.cid
 WHERE NOT EXISTS (SELECT 1 FROM public.daily_allocations x JOIN public.daily_schedules s ON s.id = x.schedule_id
                    WHERE s.schedule_date = DATE '2026-12-18' AND x.collaborator_id = m.cid);
