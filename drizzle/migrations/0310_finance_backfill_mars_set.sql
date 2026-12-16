-- MO da MARS MM em set/2026 pelo grupo do WhatsApp (450 dias, mesmas regras do histórico) = R$ 192.284,
-- menos os R$ 18.680,35 que o sistema já calcula pelos RDOs de 30/09. Por quê: os RDOs da MARS MM começaram em 30/09.
DELETE FROM public.finance_backfill WHERE ym = '2026-09' AND client_name = 'MARS MM' AND category = 'mao_obra';
INSERT INTO public.finance_backfill (ym, client_id, client_name, category, amount, source) VALUES ('2026-09', '2bdaa336-23f9-473c-93bb-c3188c134545', 'MARS MM', 'mao_obra', 173604.08, 'Efetivo WhatsApp (set/2026, menos o já calculado pelos RDOs)');
