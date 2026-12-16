-- MO da Indústria em set/2026 pelo grupo do WhatsApp (1.180 dias × valor hora × encargos, as mesmas regras do histórico),
-- menos os R$ 5.410 que o sistema já calcula pelos RDOs de 28–30/09. Por quê: os RDOs da Indústria começaram em 28/09.
DELETE FROM public.finance_backfill WHERE ym = '2026-09' AND client_name = 'INDUSTRIA' AND category = 'mao_obra';
INSERT INTO public.finance_backfill (ym, client_id, client_name, category, amount, source) VALUES ('2026-09', 'b6516c63-cbf7-4ff3-90c5-8a118e4fac32', 'INDUSTRIA', 'mao_obra', 393196.39, 'Efetivo WhatsApp (set/2026, menos o já calculado pelos RDOs)');
