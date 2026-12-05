-- Registro retroativo de ajustes de dados feitos em 04/12/2026 direto no banco, antes do fluxo do CLAUDE.md
-- (que exige migração para toda escrita). Tudo é idempotente: rodar de novo não muda nada.

-- 1) Atestados renomeados no OneDrive (padrão "MATRÍCULA Nome DD.MM"), agora com permissão de escrita.
UPDATE public.medical_leave_sync_files f
   SET name = v.n, suggested_name = v.n, last_error = NULL, updated_at = now()
  FROM (VALUES
    ('01FSZSL2Z6VY6AL7ZHI5BKJ5AQHQQ6LOOB', '1374 Vitoria Brasilino 02.12 (Dec. de horas).jpeg'),
    ('01FSZSL27U5MJGRTWJJVBZR4RXSX64OVPX', '1375 Maicon Gomes 26.11 a 27.11.pdf'),
    ('01FSZSL23LJI32HZVBYZHJQBYBIIEGALNA', '1375 Maicon Gomes 26.11.pdf'),
    ('01FSZSL24LJPUUGMYBLVD37CXQW3I2YM7X', '1640 Marcos Oliveira 11.11.jpeg'),
    ('01FSZSL22P47SZPD2IJZA3OHW6N2BK5OX2', '1842 Reginaldo Escavassani 02.12.jpeg'),
    ('01FSZSL243B3MKJKOYNJA3K5JD22F7SY6R', '1842 Reginaldo Escavassani 30.11.jpeg'),
    ('01FSZSL23KTEARH3CPFBHIEKVSD4Y7RLAL', '193 Valdir Oliveira 12.11.jpeg'),
    ('01FSZSL2ZQAMOHAT66EFEJ54MHYFBIT7CC', '1999 Leonardo Viçoso 30.11.jpeg'),
    ('01FSZSL2YTBTQOS6SL7NCYDMBR3TQVGCTY', '2000 Genivaldo Silva 26.11.jpeg'),
    ('01FSZSL2ZHC6DOSANCUJD34J2ABKLWNHNA', '2053 Abraão Antonio 16.11.jpeg'),
    ('01FSZSL23UVDEI5V7Q2RAJWA7B6LSPZQHD', '2091 Ronald Ramos 23.11.jpeg'),
    ('01FSZSL2Y4ACWI23NHBVEJIYC754WEA5AB', '2115 Henrique Souza 23.11.jpeg'),
    ('01FSZSL25NSBPVRP5L5JB2BRTEHZ6AR7CJ', '2178 João Capato 26.11.jpeg'),
    ('01FSZSL257SWCSHFMQCBH3ONXSPUTMCDL6', '600 Francisco Souza 15.11.jpeg'),
    ('01FSZSL26PXXEF5IL7OJF2QWTMSZ3KG7CS', '600 Francisco Souza 18.11.jpeg')
  ) AS v(item, n)
 WHERE f.drive_item_id = v.item AND f.name IS DISTINCT FROM v.n;

UPDATE public.medical_leaves m
   SET file_path = regexp_replace(m.file_path, '[^/]+$', '') || f.name
  FROM public.medical_leave_sync_files f
 WHERE f.drive_item_id = m.drive_item_id AND m.file_path IS NOT NULL
   AND m.file_path NOT LIKE '%/' || f.name
   AND f.drive_item_id IN ('01FSZSL27U5MJGRTWJJVBZR4RXSX64OVPX','01FSZSL23LJI32HZVBYZHJQBYBIIEGALNA','01FSZSL24LJPUUGMYBLVD37CXQW3I2YM7X',
     '01FSZSL22P47SZPD2IJZA3OHW6N2BK5OX2','01FSZSL243B3MKJKOYNJA3K5JD22F7SY6R','01FSZSL23KTEARH3CPFBHIEKVSD4Y7RLAL','01FSZSL2ZQAMOHAT66EFEJ54MHYFBIT7CC',
     '01FSZSL2YTBTQOS6SL7NCYDMBR3TQVGCTY','01FSZSL2ZHC6DOSANCUJD34J2ABKLWNHNA','01FSZSL23UVDEI5V7Q2RAJWA7B6LSPZQHD','01FSZSL2Y4ACWI23NHBVEJIYC754WEA5AB',
     '01FSZSL25NSBPVRP5L5JB2BRTEHZ6AR7CJ','01FSZSL257SWCSHFMQCBH3ONXSPUTMCDL6','01FSZSL26PXXEF5IL7OJF2QWTMSZ3KG7CS');

-- 2) Segunda 07/12/2026: efetivos sem escalação no quadro personalizado "feriado"
--    (menos Miguel 2183, Jonathan Tellini 2184 e Ivando 2194).
INSERT INTO public.daily_status_entries (schedule_id, collaborator_id, box_key, sort_order)
SELECT s.id, v.cid::uuid, 'personalizada', 2 + v.ord
  FROM public.daily_schedules s
 CROSS JOIN (VALUES
  ('a3779bf4-256b-49fa-9fcc-7178931e5abd',1),('725aea8c-be83-417b-8037-d6d5a252ef02',2),('b6115e93-19a2-4727-8d00-50fe7260fd84',3),
  ('64dc5d26-c344-4e5c-a6ba-766572a7ac54',4),('ba1c46d0-3597-43a2-a212-36671482ec55',5),('1c100b17-de11-4201-9eb4-8cc3e21c9058',6),
  ('8a18d24e-9ddf-4273-bb63-373897da0b1d',7),('8e8a3f19-907e-4f52-ae1b-1cfe3104c05e',8),('6d357212-2641-43e9-93d5-29f9384de346',9),
  ('b0dc22b2-78b1-48f6-8912-c77f792f3f11',10),('9fadd3bc-39d5-4901-bba3-e758d3cdc61a',11),('3b8adcd8-7f46-481d-a220-df8889532de1',12),
  ('79e837aa-bd28-43ab-a8fb-0ba37c86dbb6',13),('33678091-79ff-4634-b627-bc8d6c0dfb9b',14),('d044970b-4af2-4cde-a1d3-6f643ad9e3b0',15),
  ('283e27c4-7df9-407c-b35b-161d9662069c',16),('99bd5744-fb0c-47f8-8398-a02059a20da9',17),('00ad902e-c73b-4096-86c5-53ddc5282b5c',18),
  ('c9468ff3-988a-4535-bc88-0d3405b6d4a0',19),('8fd2f32a-b3d4-47b5-b97d-a344dbf2418a',20),('0db9064c-fda6-4861-8ec3-c3ac1439cce5',21),
  ('9d6138b5-19d8-4b8c-b1a6-0f0db0c49c4b',22),('a66cfd2f-d7e6-414e-8e04-60ff648ded47',23),('3d988b31-f961-4dfe-a185-4f4594c43b7f',24),
  ('3994a985-e776-4157-a7e7-3c9a1b5e62a2',25),('f3ac49f0-b94c-41aa-b85a-747593c119bd',26),('9525c50a-7a92-4142-b458-82d88759393b',27),
  ('214f9d27-3296-4e0e-839a-5eeaffcfd202',28),('64c88eb5-30f5-40d8-9324-2c83df515755',29),('2a619dbe-80c6-478f-9f5e-de325353c5c2',30),
  ('68abdb22-cf88-4517-b827-c3e58a261815',31),('836ca1a6-93b5-4732-9939-b0a7fa1397b4',32),('222e284c-acb3-4755-9e46-fffa6e391ccf',33),
  ('0b8d7851-8c85-403c-afee-5e225f69c46e',34),('e2fa5aba-ac9c-483b-a239-a66d3144d295',35),('a3cbe245-c404-4c52-989b-852ee385ac93',36),
  ('e8a32293-4b78-4588-940b-f1c63f345348',37),('399fee2f-062c-4bdc-9922-d6955f9789f5',38),('d7f7c4f0-202f-4e25-a79e-da5991e581fc',39),
  ('bcf94206-c568-487f-99a8-ab49b37977d7',40),('c974f2b5-59b8-418b-9e14-3290564b8d25',41),('f772aedb-02e0-46d1-bcf5-6022ba7f5505',42),
  ('070640f1-f459-4566-a8e3-038fb78218f8',43),('2a3f54ee-8c6c-470e-ae40-21c8412e49b0',44),('b989a46f-fd39-44dc-9cf1-eaff1823493f',45),
  ('d3823d22-4860-4049-b804-687efd33b862',46),('9a0a8a14-cd17-47f2-b285-0df7607b2f82',47),('321dae4d-e07e-463c-92b1-eaed1da7a475',48),
  ('e6bc9485-9243-4dbd-9bbf-0dedba957cfa',49),('254e53e6-e0e5-4612-bf97-c07d23c247af',50),('c16c02b3-4475-4414-b37b-8f6eff541dac',51),
  ('1354a3a9-b728-4e4d-9036-8f52ccef8ee5',52),('1f3fea1d-5123-401d-a8c8-f13f8f6ba9ce',53),('ebc4744f-90a6-4085-9364-b933890697f1',54),
  ('cb816c9e-ea46-477a-a660-597657b54b61',55)
 ) AS v(cid, ord)
 WHERE s.schedule_date = DATE '2026-12-07'
   AND NOT EXISTS (SELECT 1 FROM public.daily_status_entries e WHERE e.schedule_id = s.id AND e.collaborator_id = v.cid::uuid)
   AND NOT EXISTS (SELECT 1 FROM public.daily_allocations a WHERE a.schedule_id = s.id AND a.collaborator_id = v.cid::uuid);

-- 3) ASOs dos ativos sem ASO cadastrado, data tirada do nome do arquivo na pasta do RH
--    (sem data no nome: data lida no documento). expires_at é calculado pelo banco.
INSERT INTO public.asos (collaborator_id, exam_date, notes)
SELECT c.id, v.d::date, 'Lançado da pasta do RH: ' || v.f
  FROM (VALUES
    ('1936','2024-12-16','ASO 16.12.24 - ADRIANO DINIZ.pdf'),
    ('2148','2026-08-13','ASO - ANDREWS DA CONCEIÇÃO SANTANA SANTOS.pdf (data lida no documento)'),
    ('1927','2024-12-06','ASO 06.12.24 - ANGELO GABRIEL ARNALDO DA SILVA.pdf'),
    ('002','2026-11-25','AB5 - ANTONIO CARLOS.pdf (data lida no documento)'),
    ('2167','2026-08-12','ASO 12.08.2026 - ANTONIO JOSE SILVA DE OLIVEIRA FILHO.pdf'),
    ('2149','2026-07-29','ASO 29.07.2026 - DALCIO SANTOS E SILVA.pdf'),
    ('1488','2023-11-25','ASO 25.11.2023 - DIEGO DINIZ.pdf'),
    ('1561','2024-12-06','ASO 06.12.24 - FELIPE RODRIGUES DE LIMA.pdf'),
    ('1933','2024-12-04','04.12.24 - GABRIEL RODRIGUES DE LIMA - ASO.pdf'),
    ('1512','2024-12-05','ASO 05.12.24 - GUSTAVO LOPES.pdf'),
    ('001','2026-11-19','ASO - JOAO VITOR.pdf (data lida no documento)'),
    ('2147','2026-08-13','ASO - JONATAN WILIAN DOS SANTOS MIRANDA.pdf (data lida no documento)'),
    ('1472','2024-03-14','ASO 14.03.2024 - JOSE HENRIQUE DA SILVA .pdf'),
    ('1932','2024-12-06','ASO 06.12.24 - JULYANO AUGUSTO AMORELI HONORIO FIGUEIREDO PEREIRA.pdf'),
    ('2048','2025-12-11','ASO 11.12.2025 - LEONILSON DE ABREU.pdf'),
    ('1937','2025-12-12','ASO 12.12.2025 - LUCIANO BATISTA NOVAES JUNIOR.pdf'),
    ('003','2026-11-23','ASO - LUIS CARLOS.pdf (data lida no documento)'),
    ('2146','2026-07-29','ASO 29.07.2026 - LUIZ FERNANDO ARAUJO FONTENELLE.pdf'),
    ('1331','2024-12-04','ASO - 04.12.24 - MARCELO RODRIGUES DE LIMA - ASO.pdf'),
    ('1928','2024-12-06','ASO 06.12.24 - RAFAEL DOMICIANO MISTURA.pdf'),
    ('1935','2024-12-17','ASO 17.12.2024- RENATO VITAL MOREIRA.pdf'),
    ('10000006','2024-02-01','ASO 01.02.2024 - EDENILSON ZULIANI.pdf'),
    ('2202','2026-11-23','ASO 23.11.2026 - RODRIGO PEREIRA.pdf')
  ) AS v(reg, d, f)
  JOIN public.collaborators c ON c.registration_number = v.reg
 WHERE NOT EXISTS (SELECT 1 FROM public.asos a WHERE a.collaborator_id = c.id);

-- 4) Inativados por ASO vencido (menos André 2010), demissão em 04/12/2026.
--    trg_collaborators_termination tira a pessoa das escalações a partir dessa data.
UPDATE public.collaborators
   SET status = 'inactive', termination_date = DATE '2026-12-04', updated_at = now()
 WHERE registration_number IN ('10000006','1936','1927','1488','1561','1933','1512','1472','1932','1331','1928','1935')
   AND (status <> 'inactive' OR termination_date IS DISTINCT FROM DATE '2026-12-04');
