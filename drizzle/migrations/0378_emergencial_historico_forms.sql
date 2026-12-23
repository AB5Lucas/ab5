-- Compras › Emergencial (pedido do usuário, 23/12/2026): histórico do Microsoft Forms "Registro de Compra Emergencial" (74 respostas, 05/06 a 11/12/2026).
-- forms_id = Id da resposta (não repete a importação). Quem não tem usuário no HUB (Abraão e Marcos André) entra só pelo nome (person_name).
-- MARS do Forms = MARS MM; destino fora do cadastro de clientes fica só com o texto.
ALTER TABLE public.emergency_purchases ALTER COLUMN user_id DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE public.emergency_purchases ADD COLUMN IF NOT EXISTS person_name text;
--> statement-breakpoint
ALTER TABLE public.emergency_purchases ADD COLUMN IF NOT EXISTS forms_id integer UNIQUE;
--> statement-breakpoint
ALTER TABLE public.emergency_purchases ADD CONSTRAINT emergency_purchases_person CHECK (user_id IS NOT NULL OR btrim(coalesce(person_name, '')) <> '');
--> statement-breakpoint
ALTER POLICY emergency_purchases_insert ON public.emergency_purchases
  WITH CHECK (public.is_active_user() AND public.can_access_page('/compras/emergencial') AND user_id = auth.uid() AND person_name IS NULL AND forms_id IS NULL
    AND counts AND counts_by IS NULL AND counts_at IS NULL AND po_number IS NULL AND po_by IS NULL AND po_at IS NULL AND po_file_path IS NULL
    AND purchase_date <= (now() AT TIME ZONE 'America/Sao_Paulo')::date
    AND (nf_path IS NULL OR nf_path LIKE auth.uid()::text || '/%')
    AND NOT EXISTS (SELECT 1 FROM unnest(nf_paths) p WHERE p IS NULL OR p NOT LIKE auth.uid()::text || '/%'));
--> statement-breakpoint
INSERT INTO public.emergency_purchases (forms_id, user_id, person_name, authorized_by, authorized_how, category, destination, department, execution, client_id, work_id, cc_code,
  purchase_date, supplier, reason, amount, payment, refund, nf_missing_reason, created_at)
SELECT v.id, p.uid::uuid, p.nome, v.aut, v.como, CASE v.cat WHEN 'O' THEN 'OBRA EXTERNA/CLIENTE' WHEN 'M' THEN 'MANUTENÇÃO DE EQUIPAMENTOS/FERRAMENTAS' ELSE v.cat END, v.dest, v.dep, v.exec,
  (SELECT c.id FROM public.clients c WHERE c.name = v.dest), CASE WHEN v.dest = 'YARA' THEN (SELECT w.id FROM public.works w WHERE w.id = '086256d2-46fa-4f3a-83ef-3fcfb3c49c98') END, v.cc,
  v.dia::date, v.forn, coalesce(v.motivo, 'Não informado no Forms'), v.valor, CASE v.pag WHEN 'B' THEN 'BOLETO/PIX' WHEN 'C' THEN 'CARTÃO DE CRÉDITO' ELSE 'DINHEIRO' END, v.reemb,
  coalesce(v.nf, 'Enviada pelo Forms'), v.fim::timestamp AT TIME ZONE 'America/Sao_Paulo'
FROM (VALUES
(2,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Caldeiraria',NULL,NULL,'2026-06-05','Guaçu Parafusos',NULL,24.90,'B',false,NULL,'2026-06-05 15:19:29'),
(3,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Caldeiraria',NULL,NULL,'2026-06-10','DE PIERI (MATERIAIS PARA CONSTRUÇÃO CIVIL)',NULL,37.96,'B',false,NULL,'2026-06-10 16:09:07'),
(4,'RI','FELIPE HIDEKI OKI','WhatsApp','O','MARS MM','Caldeiraria',NULL,NULL,'2026-06-15','GUAÇU PARAFUSOS',NULL,42.51,'B',false,NULL,'2026-06-15 14:52:02'),
(5,'AB','SUZIELMO DE SOUZA SANTOS','Verbal','MANUTENÇÃO DA LINHA DE PRODUÇÃO','INDUSTRIA','Remoção/Banhos',NULL,NULL,'2026-06-25','TDK',NULL,86.00,'B',false,NULL,'2026-06-25 10:39:17'),
(6,'MA','MARCELO HENRIQUE NERY DE CARVALHO','Verbal','O','GENERAL MILLS','Material usado nas lavadoras de alta pressão',NULL,NULL,'2026-06-26','HIDRALMARCHI',NULL,291.60,'C',true,'O arquivo ou foto não está no meu celular;','2026-06-30 07:28:10'),
(7,'AB','SUZIELMO DE SOUZA SANTOS','Verbal','M','TODAS AS OBRAS','General mills',NULL,NULL,'2026-06-29','VRMIL',NULL,30.00,'B',false,NULL,'2026-06-30 15:19:07'),
(8,'MA','SUZIELMO DE SOUZA SANTOS','Verbal','M','INDUSTRIA','Remoção/Banhos',NULL,NULL,'2026-06-22','JHM MANUTENÇÃO INDUSTRIAL LTDA',NULL,29.80,'B',false,NULL,'2026-06-30 16:40:05'),
(9,'AB','SUZIELMO DE SOUZA SANTOS','Verbal','M','INDUSTRIA','Geral',NULL,NULL,'2026-07-01','VRMIL',NULL,30.00,'B',false,NULL,'2026-07-02 09:10:39'),
(10,'MA','CAROLINA RONDINI PEREIRA','WhatsApp','M','INDUSTRIA','Remoção/Banhos',NULL,NULL,'2026-07-10','MULTFER',NULL,135.00,'B',false,NULL,'2026-07-12 21:18:56'),
(11,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Caldeiraria',NULL,NULL,'2026-07-08','De Pieri',NULL,37.27,'B',false,NULL,'2026-07-14 09:28:36'),
(12,'MC','MARCELO BARRELLA MARTIN','Verbal','O','GENERAL MILLS','200848562',NULL,NULL,'2026-07-10','MORELLI MANGUEIRAS','Reposição de emergência, mangueira danificada.',582.48,'C',true,NULL,'2026-07-14 14:26:50'),
(13,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Caldeiraria',NULL,NULL,'2026-07-08','MIRIMTEC',NULL,60.00,'B',false,NULL,'2026-07-15 10:11:46'),
(14,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Operações',NULL,NULL,'2026-07-14','ÁGUIA PARAFUSOS',NULL,32.00,'B',false,NULL,'2026-07-15 10:15:22'),
(15,'MA','CAROLINA RONDINI PEREIRA','WhatsApp','Veneno para matar formiga','INDUSTRIA','Pátio',NULL,NULL,'2026-07-16','Casa Lopes',NULL,66.00,'B',false,NULL,'2026-07-16 13:07:40'),
(16,'VI','VITÓRIA DE MELO BRASILINO','Verbal','MANUTENÇÃO PREDIAL','INDUSTRIA','Escritório',NULL,NULL,'2026-07-17','TERRA',NULL,75.00,'B',false,NULL,'2026-07-17 07:45:09'),
(17,'MC','MARCELO HENRIQUE NERY DE CARVALHO','Avaliação','O','GENERAL MILLS','General Mills',NULL,NULL,'2026-07-23','MORMAT',NULL,36.26,'B',false,NULL,'2026-07-23 15:20:43'),
(18,'MA','FÁBIO TEIXEIRA','Verbal','O','Instalação do carregador BYB','Casa do Fabio Teixeira',NULL,NULL,'2026-07-30','Multfer',NULL,57.98,'B',true,NULL,'2026-07-30 14:11:24'),
(19,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Caldeiraria',NULL,NULL,'2026-07-24','MORMAT','Foi necessário a compra de conexões hidráulicas para o trabalho do projeto SLIM.',325.32,'B',false,NULL,'2026-08-05 08:20:22'),
(20,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Caldeiraria',NULL,NULL,'2026-07-27','MORMAT',NULL,178.35,'B',false,NULL,'2026-08-05 08:23:54'),
(21,'RI','FELIPE HIDEKI OKI','Verbal','REPOSIÇÃO DE ITEM EM FALTA','MARS MM','Caldeiraria',NULL,NULL,'2026-07-31','MIRIM TEC',NULL,147.60,'B',false,NULL,'2026-08-05 09:07:10'),
(22,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Operações',NULL,NULL,'2026-07-24','COFAC',NULL,280.00,'B',false,NULL,'2026-08-05 09:52:43'),
(23,'RI','FELIPE HIDEKI OKI','Verbal','M','MARS MM','Operações',NULL,NULL,'2026-07-17','TEM TUDO',NULL,198.43,'B',false,NULL,'2026-08-05 09:54:39'),
(24,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Operações',NULL,NULL,'2026-07-24','TEM TUDO','MATERIAIS HIRÁULICOS QUE FORAM FORNECIDOS PARA A MARS - REPAROS EM AUDITORIA',375.00,'B',false,NULL,'2026-08-05 09:56:25'),
(25,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Operações',NULL,NULL,'2026-07-23','OXIGÊNIO MOGI','COMPRA DE MATERIAIS PARA VEDAÇÃO DOS SERVIÇOS DO ARMAZÉM',356.00,'B',false,NULL,'2026-08-05 09:59:44'),
(26,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Caldeiraria',NULL,NULL,'2026-08-03','PRADO AÇOS','COMPRA DE MATERIAIS EM AÇO CARBONO PARA O GUARDA-CORPO DO LAB.',2304.96,'B',false,NULL,'2026-08-05 10:02:21'),
(27,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Caldeiraria',NULL,NULL,'2026-08-07','PRADO AÇOS','Materiais emergenciais para montagem do Guarda-Corpo do Lab. - Mars',1030.60,'B',false,NULL,'2026-08-11 09:56:08'),
(28,'RI','FELIPE HIDEKI OKI','Ligação','O','MARS MM','Caldeiraria',NULL,NULL,'2026-08-10','DE PIERI',NULL,19.86,'B',false,NULL,'2026-08-11 10:12:26'),
(29,'TH','VITÓRIA DE MELO BRASILINO','WhatsApp','O','YARA','4501373156 - Reforma de Vestiário',NULL,'2113001','2026-08-14','Basic Center',NULL,137.00,'B',false,'Orçamento;','2026-08-14 08:02:18'),
(30,'MC','FÁBIO TEIXEIRA','Ligação','O','GENERAL MILLS','2111003',NULL,'2111003','2026-08-14','ÁREA',NULL,100.74,'B',false,NULL,'2026-08-17 11:26:59'),
(31,'AB','SUZIELMO DE SOUZA SANTOS','Verbal','M','INDUSTRIA','Geral',NULL,NULL,'2026-08-17','VRMIL',NULL,81.00,'B',false,NULL,'2026-08-17 14:25:12'),
(32,'MC','MARCELO HENRIQUE NERY DE CARVALHO','Ligação','O','GENERAL MILLS','2111003',NULL,'2111003','2026-08-14','ÁREA',NULL,151.11,'B',false,NULL,'2026-08-17 15:44:06'),
(33,'MC','FÁBIO TEIXEIRA','Ligação','EPI especifico.','GENERAL MILLS','2111003',NULL,'2111003','2026-08-14','ROMAX','Material comprado para o trabalho não chegou a tempo. Para não perder o atendimento, foi preciso buscar em outro fornecedor que tinha a pronta entrega.',450.00,'B',false,NULL,'2026-08-17 15:57:25'),
(34,'MC','FÁBIO TEIXEIRA','Ligação','EPI específico','GENERAL MILLS','2111003',NULL,'2111003','2026-08-14','DINMAP','Itens comprados para o trabalho não chegou a tempo, para não perder o atendimento, foi necessário comprar em outro fornecedor que tinha a pronta entrega.',375.00,'B',false,NULL,'2026-08-17 16:04:07'),
(35,'MC','FÁBIO TEIXEIRA','Ligação','EPI específico','GENERAL MILLS','2111003',NULL,'2111003','2026-08-14','DINMAP',NULL,150.00,'B',false,NULL,'2026-08-17 16:05:50'),
(36,'RI','FELIPE HIDEKI OKI','WhatsApp','O','MARS MM','Operações',NULL,NULL,'2026-08-17','SEGURANÇA TOTAL',NULL,250.00,'B',false,NULL,'2026-08-20 15:41:31'),
(37,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Operações',NULL,NULL,'2026-08-14','GUAÇU PARAFUSOS',NULL,254.71,'B',false,NULL,'2026-08-20 15:43:22'),
(38,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Operações',NULL,NULL,'2026-08-17','ÁGUIA PARAFUSOS','MATERIAIS PARA FIXAÇÃO DA LINHA DE VIDA - PROJ. LAB MARS',620.00,'B',false,NULL,'2026-08-20 15:45:11'),
(39,'RI','FELIPE HIDEKI OKI','Verbal','FERRAMENTA EM FALTA PARA REALIZAÇÃO DO SERVIÇO','MARS MM','Operações',NULL,NULL,'2026-08-17','OXIGÊNIO MOGI',NULL,40.00,'B',false,NULL,'2026-08-20 15:48:21'),
(40,'AB','THIAGO BRUNO QUARESMA','Verbal','M','INDUSTRIA','Remoção/Banhos',NULL,NULL,'2026-08-26','VRMIL',NULL,27.00,'B',false,NULL,'2026-08-26 16:04:39'),
(41,'EM','FELIPE HIDEKI OKI','Verbal','M','MARS MM','Operações',NULL,NULL,'2026-08-26','Autocar',NULL,6000.00,'B',false,NULL,'2026-08-27 10:58:45'),
(42,'RI','FELIPE HIDEKI OKI','Ligação','O','MARS MM','Operações',NULL,NULL,'2026-08-28','TEM TUDO ELÉTRICA','SOLICITAÇÃO EMERGENCIAL DO CLIENTE',457.68,'B',false,NULL,'2026-08-31 09:32:32'),
(43,'RI','FELIPE HIDEKI OKI','Ligação','O','MARS MM','Operações',NULL,NULL,'2026-08-28','UP ELÉTRICA','SOLICITAÇÃO EMERGENCIAL - DO CLIENTE',308.30,'B',false,NULL,'2026-08-31 09:34:41'),
(44,'AB','SUZIELMO DE SOUZA SANTOS','Verbal','M','INDUSTRIA','Geral',NULL,NULL,'2026-08-31','TDK',NULL,76.50,'B',false,NULL,'2026-09-02 07:39:22'),
(45,'MC','MARCELO BARRELLA MARTIN','Ligação','O','GENERAL MILLS','2111004',NULL,'2111004','2026-08-28','VR.MIL MANGUEIRAS',NULL,274.00,'B',false,NULL,'2026-09-02 15:43:24'),
(46,'AB','SUZIELMO DE SOUZA SANTOS','Verbal','M','INDUSTRIA','Geral',NULL,NULL,'2026-09-03','Fechadura e Cia',NULL,82.96,'B',false,NULL,'2026-09-03 16:30:10'),
(47,'AB','RICARDO CENEDESI','Verbal','M','INDUSTRIA','Geral',NULL,NULL,'2026-09-03','VRMIL',NULL,35.00,'B',false,NULL,'2026-09-03 16:42:36'),
(48,'MA','CAROLINA RONDINI PEREIRA','Verbal','M','INDUSTRIA','Portaria',NULL,NULL,'2026-07-31','União ferramenta',NULL,70.00,'D',true,NULL,'2026-09-07 08:23:42'),
(49,'AB','SUZIELMO DE SOUZA SANTOS','Verbal','M','INDUSTRIA','Geral',NULL,NULL,'2026-09-08','Vrmil',NULL,78.00,'B',false,NULL,'2026-09-08 10:42:55'),
(50,'AB','RICARDO CENEDESI','Verbal','MANUTENÇÃO PREDIAL','Alojamento americana','Alojamento americana',NULL,NULL,'2026-09-08','Hidralmarchi','Itens que faltavam para o alojamento',408.85,'B',false,NULL,'2026-09-08 16:11:29'),
(51,'RI','FELIPE HIDEKI OKI','Verbal','M','MARS MM','Caldeiraria',NULL,NULL,'2026-08-17','TEM TUDO ELÉTRICA',NULL,32.88,'B',false,NULL,'2026-09-09 08:25:46'),
(52,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Caldeiraria',NULL,NULL,'2026-08-12','PRADO AÇOS',NULL,52.40,'B',false,NULL,'2026-09-09 08:27:45'),
(53,'MA','CAROLINA RONDINI PEREIRA','WhatsApp','M','INDUSTRIA','Pintura Líquida',NULL,NULL,'2026-09-03','TDK',NULL,73.60,'B',false,NULL,'2026-09-09 15:26:54'),
(54,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Operações',NULL,NULL,'2026-09-11','OXIGÊNIO MOGI',NULL,124.00,'B',false,'Fui tentar acessar, informou que meu e-mail não está autorizado.','2026-09-14 08:46:32'),
(55,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Operações',NULL,NULL,'2026-09-15','DEMARCHI - MOGI',NULL,277.97,'B',false,NULL,'2026-09-16 12:47:12'),
(56,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Operações',NULL,NULL,'2026-09-22','ÁGUIA PARAFUSOS','COMPRA PARA CONTINUIDADE NA LINHA DE VIDA - LAB MARS',427.30,'B',false,'Está dizendo que o usuário não está autorizado.','2026-09-23 14:58:37'),
(57,'MC','MARCELO HENRIQUE NERY DE CARVALHO','Avaliação da necessidade','O','GENERAL MILLS','2111003',NULL,'2111003','2026-09-25','Dinmap',NULL,150.00,'B',false,NULL,'2026-10-01 14:14:51'),
(58,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Caldeiraria',NULL,NULL,'2026-09-25','ÁGUIA PARAFUSOS',NULL,57.00,'B',false,NULL,'2026-10-01 15:54:37'),
(59,'MC','MARCELO HENRIQUE NERY DE CARVALHO','Avaliação conforme a necessidade. foi necessária a compra para otimizar extensões e utilizar tomadas disponíveis mais próximas a operação.','O','GENERAL MILLS','2111007',NULL,'2111007','2026-10-02','ÁREA','Foi necessária devido a adaptação necessária para utilizar tomadas mais próximas a operação, com intuito de reduzir tempo na execução de limpeza e praticidade para instalação e remoção das máquinas.',409.05,'B',false,NULL,'2026-10-05 14:58:25'),
(60,'MC','MARCELO BARRELLA MARTIN','Ligação','O','TRÊS CORAÇÕES','Geral','Week 2',NULL,'2026-10-09','Águia Parafusos',NULL,24.00,'B',false,NULL,'2026-10-09 16:04:12'),
(61,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Caldeiraria',NULL,NULL,'2026-10-14','ÁGUIA PARAFUSOS',NULL,22.00,'B',false,NULL,'2026-10-16 14:00:37'),
(62,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Caldeiraria',NULL,NULL,'2026-10-19','Aguia Parafusos',NULL,4.40,'B',false,'Está dando erro no acesso','2026-10-20 14:03:05'),
(63,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Operações',NULL,NULL,'2026-10-23','AGUIA PARAFUSOS',NULL,47.60,'B',false,'Fui tentar acessar e deu erro novamente','2026-10-30 14:29:56'),
(64,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Caldeiraria',NULL,NULL,'2026-10-27','AGUIA',NULL,160.00,'B',false,'deu erro ao acessar','2026-10-30 14:31:10'),
(65,'RI','FELIPE HIDEKI OKI','Verbal','M','MARS MM','Caldeiraria',NULL,NULL,'2026-09-14','MIRIMTEC',NULL,35.00,'B',false,'Está dando erro','2026-10-30 15:03:23'),
(66,'RI','FELIPE HIDEKI OKI','Verbal','O','SUZANO','Foi utilizado para reparo em extensões para os trabalhos de Caldeiraria na Suzano.',NULL,NULL,'2026-11-05','TEM TUDO',NULL,63.97,'B',false,'Apresentou erro novamente :(','2026-11-07 09:17:09'),
(67,'RI','FELIPE HIDEKI OKI','Verbal','O','SUZANO','Para reparo em extensões, para a atividade Caldeiraria no site da Suzano.',NULL,NULL,'2026-11-05','TEM TUDO',NULL,86.07,'B',false,'Deu erro na hora de subir o arquivo.','2026-11-07 09:23:21'),
(68,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Operações',NULL,NULL,'2026-11-07','AZEVEDO TINTAS - MOGI MIRIM','Foi necessário para pintura na área da Masseira e Laminação.',368.90,'B',false,'Irei enviar após o término do formulário','2026-11-09 07:50:27'),
(69,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Caldeiraria',NULL,NULL,'2026-11-10','AGUIA PARAFUSOS',NULL,2100.00,'B',false,'NÃO ESTÁ PERMITINDO ANEXAR','2026-12-10 23:08:21'),
(70,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Caldeiraria',NULL,NULL,'2026-11-18','AGUIA PARAFUSOS',NULL,79.00,'B',false,'NÃO PERMITE ANEXAR','2026-12-10 23:10:51'),
(71,'RI','FELIPE HIDEKI OKI','Verbal','O','MARS MM','Caldeiraria',NULL,NULL,'2026-12-04','AGUIA PARAFUSOS',NULL,24.20,'B',false,'NÃO PERMITIU ANEXAR','2026-12-10 23:12:34'),
(72,'RI','FELIPE HIDEKI OKI','Verbal','REPOSIÇÃO DE ITEM EM FALTA','MARS MM','Geral',NULL,NULL,'2026-12-03','COFAC',NULL,160.00,'B',false,'NÃO PERMITE ANEXAR','2026-12-10 23:44:03'),
(73,'FE','FELIPE HIDEKI OKI','Ligação','REPOSIÇÃO DE ITEM EM FALTA','MARS MM','Caldeiraria',NULL,NULL,'2026-11-09','OXIGÊNIO MOGI',NULL,180.00,'B',false,'NÃO FOI POSSÍVEL ANEXAR','2026-12-10 23:47:41'),
(74,'RI','FELIPE HIDEKI OKI','Ligação','REPOSIÇÃO DE ITEM EM FALTA','MARS MM','Caldeiraria',NULL,NULL,'2026-11-09','Oxigênio Mogi',NULL,180.00,'B',false,'Ele não permite anexar','2026-12-11 09:15:43'),
(75,'RI','FELIPE HIDEKI OKI','Ligação','O','MARS MM','Caldeiraria',NULL,NULL,'2026-12-10','MORMAT',NULL,78.50,'B',false,'Ele não permitiu anexar','2026-12-11 09:22:31')
) v(id, quem, aut, como, cat, dest, dep, exec, cc, dia, forn, motivo, valor, pag, reemb, nf, fim)
JOIN (VALUES ('RI','b44ced6c-ba3a-4d25-804a-cdf2b0b91bf0',NULL),('MC','64ef9fbc-5110-4306-bf48-19df5aafeaee',NULL),('VI','01d11e92-6fa0-4a73-acd8-9561d98de54e',NULL),
  ('TH','7ad517a5-5734-4f3f-939f-0dda7a79ed03',NULL),('EM','2bf93445-0b1e-4120-8e1a-ec49d67e9cc3',NULL),('FE','6ad20e14-ead3-4184-9f05-54de44946882',NULL),
  ('AB',NULL,'Abraão Franco da Rocha'),('MA',NULL,'Marcos André Coimbra Costa')) p(quem, uid, nome) ON p.quem = v.quem
ON CONFLICT (forms_id) DO NOTHING;
