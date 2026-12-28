-- 28/12/2026 (respostas do usuário): encarregado dos serviços que estavam sem. Calderaria que estava com Carlos Alberto ("Kaká")
-- ou Silvio passa ao Gleydson, que faz o RDO. Gestor do PATIO: André (o aviso segue só com ele escalado no dia).
UPDATE works w SET supervisor_id = p.id
  FROM clients c, collaborators p, (VALUES
    ('MARS MM', 'SUBSTITUIÇÃO DA PORTA DA CÂMARA FRIA - LADO MOEDOR', 'Gleydson Roberto da Silva Duarte'),
    ('MARS MM', 'MONTAGEM NOVOS TRECHOS DE LINHAS DE AGUA PLANTA WET REV1', 'Gleydson Roberto da Silva Duarte'),
    ('MARS MM', 'REPARO DE FRESTAS INTERNAS DOS SILOS MCZ 5 E MCZ 6', 'Gleydson Roberto da Silva Duarte'),
    ('MARS MM', 'MECÂNICOS NDA AZUL', 'Gleydson Roberto da Silva Duarte'),
    ('MARS MM', 'OFICIAIS NDA AZUL', 'Gleydson Roberto da Silva Duarte'),
    ('MARS MM', 'BOSCH/MCZ', 'Gleydson Roberto da Silva Duarte'),
    ('MARS MM', 'TUBULAÇÃO AUTOCLAVE', 'Gleydson Roberto da Silva Duarte'),
    ('MARS MM', 'ISOLAMENTO SALA DE LIQUIDOS', 'Gleydson Roberto da Silva Duarte'),
    ('MARS MM', 'ACESSO LAJE TÉCNICA LAB MICRO / LAB QUIMICO', 'Gleydson Roberto da Silva Duarte'),
    ('MARS MM', 'ALPINISTAS C&T', 'Genivaldo Ribeiro Costa'),
    ('MARS MM', 'ALPINISTAS NDA AZUL', 'Genivaldo Ribeiro Costa'),
    ('MARS MM', 'ALPINISTAS NDA VERMELHO/MT', 'Genivaldo Ribeiro Costa'),
    ('MARS MM', 'CICLOFILTRO TOMBADOR', 'Genivaldo Ribeiro Costa'),
    ('MARS MM', 'SECADOR L4', 'Genivaldo Ribeiro Costa'),
    ('MARS MM', 'Secadores', 'Genivaldo Ribeiro Costa'),
    ('MARS MM', 'LIMPEZA DO CICLONE DE SECADOR L2', 'Genivaldo Ribeiro Costa'),
    ('MARS MM', 'LIMPEZA CÂMARA FRIA - WET', 'Genivaldo Ribeiro Costa'),
    ('MARS MM', 'FORNECIMENTO DE MDO PARA LIMPEZA AÉREA NA SALA DAS PENEIRAS - DRY', 'Genivaldo Ribeiro Costa'),
    ('MARS MM', 'FORNECIMENTO DE MDO PARA LIMPEZA DO PREMIX - C&T', 'Genivaldo Ribeiro Costa'),
    ('MARS MM', 'Ata', 'Genivaldo Ribeiro Costa'),
    ('MARS MM', 'MARS MM - INBOUD', 'Genivaldo Ribeiro Costa'),
    ('UNILEVER', 'Sanitização', 'Alan Denilson Ferreira'),
    ('MOINHO', 'Limpeza de Silos 2026', 'Jaco de Souza Abrantes')
  ) v(client, work, person)
 WHERE c.id = w.client_id AND c.name = v.client AND trim(w.name) = v.work AND p.full_name = v.person AND p.status = 'active' AND w.supervisor_id IS NULL;

-- Na planilha da MARS como "Kaká/Silvio".
UPDATE works w SET supervisor_id = p.id
  FROM clients c, collaborators p
 WHERE c.id = w.client_id AND c.name = 'MARS MM' AND p.full_name = 'Gleydson Roberto da Silva Duarte' AND p.status = 'active' AND w.supervisor_id IS NULL
   AND trim(w.quote_number) IN ('26/479', '26/528', '26/623', '26/634', '26/673', '26/686', '26/720');

-- Serviços ativos com Carlos Alberto ou Silvio como encarregado (MARS Laboratório, MAHLE Tubulação de Exaustão).
UPDATE works w SET supervisor_id = p.id
  FROM collaborators p, collaborators o
 WHERE o.id = w.supervisor_id AND o.full_name IN ('Carlos Alberto Correia Costa', 'Silvio Luiz Lauro') AND w.active
   AND p.full_name = 'Gleydson Roberto da Silva Duarte' AND p.status = 'active';

UPDATE clients SET manager_id = (SELECT id FROM collaborators WHERE full_name = 'André Jesus de Souza' AND status = 'active')
 WHERE name = 'PATIO' AND manager_id IS NULL;
