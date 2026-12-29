-- 29/12/2026 (pedido do usuário): envio único ao Lucas de um exemplo de cada mensagem nova do WhatsApp (RDO pendente, RDO atrasado,
-- relatório semanal e entrega de obra). Só WhatsApp; entra como lida para não ocupar o sino.
WITH u AS (SELECT id FROM public.users_profiles WHERE full_name = 'Lucas Garcia' AND active),
m(kind, title, body, link, k) AS (
  VALUES
    ('rdo_pendente', 'RDO pendente: SUZANO', E'Serviços com equipe escalada e sem RDO:\nEXEMPLO - Montagem de Andaimes para Bandejamento Elétrico (28/12)', '/externo/relatorio-diario', 'pendente'),
    ('rdo_atrasado', 'RDO atrasado: YARA', E'Serviços sem RDO:\nEXEMPLO - Pintura do galpão: 3 dias úteis, desde 22/12 (Nome do responsável)', '/externo/relatorio-diario', 'atrasado'),
    ('relatorio_obra', 'Relatório de Obra: SUZANO', 'Segue o Relatório de Obra da SUZANO referente à semana de 21/12 a 27/12.', '/externo/relatorio-diario?relatorio=a6fefc41-c515-4c0b-b7dc-810fdc0fa915', 'semanal'),
    ('relatorio_obra', 'Relatório de Obra: MAHLE', 'Segue o Relatório de Obra da MAHLE referente à entrega do serviço Inspeção e Manutenção de Linha de Vida.', '/externo/relatorio-diario?relatorio=a5e6dd37-f73c-4782-b0a1-9ca1fbfdacc2', 'entrega')
), n AS (
  INSERT INTO public.notifications (user_id, module, kind, title, body, link, dedupe_key, read_at)
  SELECT u.id, 'rdo', m.kind, m.title, m.body, m.link, 'exemplo_whatsapp:2026-12-29:' || m.k, now() FROM u, m
  ON CONFLICT (dedupe_key) DO NOTHING RETURNING id
)
INSERT INTO public.notification_deliveries (notification_id, channel) SELECT id, 'whatsapp' FROM n ON CONFLICT (notification_id, channel) DO NOTHING;
