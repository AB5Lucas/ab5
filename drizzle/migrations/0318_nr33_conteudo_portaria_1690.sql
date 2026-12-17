-- NR-33 (Autorizados/Vigia): novo conteúdo programático e base legal (Portaria MTP n.º 1.690, de 15/06/2022),
-- no cadastro do treinamento e no certificado já emitido do Abraão Franco (14/12/2026), que a Yara não aceitou.
-- Pedido do usuário em 17/12/2026.
UPDATE public.training_cert_data
   SET legal_basis = 'a NR-33, aprovada pela Portaria MTP n.º 1.690, de 15 de junho de 2022',
       program = E'1.1 Definições;\n1.2 Identificação dos espaços confinados;\n1.3 Programa de proteção respiratória;\n1.4 Reconhecimento, avaliação e controle de riscos;\n1.5 Funcionamento dos equipamentos utilizados;\n1.6 Áreas classificadas;\n1.7 Critérios de identificação e uso de equipamentos para controle de riscos;\n1.8 Procedimentos e utilização da Permissão de Entrada e Trabalho (PET);\n1.9 Conhecimento sobre práticas seguras em espaço confinado;\n1.10 Operação de salvamento;\n1.11 Noções de resgate e primeiros socorros;\n1.12 Sistemas de bloqueio (LOTO);\n1.13 O presente treinamento é composto em sua totalidade por 50% teórico e 50% prático.',
       updated_at = now()
 WHERE training_id = '0e7e3f3b-dfbc-49c1-839b-23605a1834a6';

UPDATE public.training_certificates c
   SET snapshot = c.snapshot
         || jsonb_build_object('legalBasis', d.legal_basis, 'program', d.program)
  FROM public.training_cert_data d
 WHERE d.training_id = c.training_id
   AND c.id IN ('7fcf6aed-4e10-4df0-b9a1-b4ee887af4b9', '3842afcc-48fe-4782-a842-4b26fece39fc');
