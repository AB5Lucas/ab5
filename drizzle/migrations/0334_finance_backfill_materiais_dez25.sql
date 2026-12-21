-- Histórico de 2025: materiais de dez/2025 pelo relatório de compras por centro de custo (01.12.2025-31.12.2025.xls).
-- ADM sem combustível, abastecimento (SP00064), pedágio (VC00214) e compensação (SA00036/SA00028), como em 0307; CRISTÁLIA JAG, TENNECO e HYSTER ficam de fora (o sistema já tem os custos desses em dez/2025).
DELETE FROM public.finance_backfill WHERE ym = '2025-12' AND category = 'materiais';
INSERT INTO public.finance_backfill (ym, client_id, client_name, category, amount, source) VALUES ('2025-12', 'b6516c63-cbf7-4ff3-90c5-8a118e4fac32', 'INDUSTRIA', 'materiais', 399659.65, 'Compras por centro de custo');
INSERT INTO public.finance_backfill (ym, client_id, client_name, category, amount, source) VALUES ('2025-12', 'dcb56bca-61eb-4490-91f3-db59f342e106', 'ADM', 'materiais', 229012.06, 'Compras por centro de custo (ADM, sem veículos, combustível, pedágio e compensações)');
INSERT INTO public.finance_backfill (ym, client_id, client_name, category, amount, source) VALUES ('2025-12', '2bdaa336-23f9-473c-93bb-c3188c134545', 'MARS MM', 'materiais', 187043.91, 'Compras por centro de custo');
INSERT INTO public.finance_backfill (ym, client_id, client_name, category, amount, source) VALUES ('2025-12', 'e3e81ae4-96e1-4808-819f-ea72a1a9a1d2', 'MARS GUA', 'materiais', 72035.25, 'Compras por centro de custo');
INSERT INTO public.finance_backfill (ym, client_id, client_name, category, amount, source) VALUES ('2025-12', '898b5f69-50ac-4d16-87ff-800ec020397d', 'SUZANO', 'materiais', 20658.63, 'Compras por centro de custo');
INSERT INTO public.finance_backfill (ym, client_id, client_name, category, amount, source) VALUES ('2025-12', '0bc45d4d-add5-4e72-a9dd-fb4d819b7798', 'CASTERTECH', 'materiais', 4005.29, 'Compras por centro de custo');
INSERT INTO public.finance_backfill (ym, client_id, client_name, category, amount, source) VALUES ('2025-12', NULL, 'CC 2094', 'materiais', 2853.00, 'Compras por centro de custo');
INSERT INTO public.finance_backfill (ym, client_id, client_name, category, amount, source) VALUES ('2025-12', '0ca2ee6e-2e68-4543-a36e-a1165c30b3bf', 'BOEHRINGER', 'materiais', 2252.10, 'Compras por centro de custo');
INSERT INTO public.finance_backfill (ym, client_id, client_name, category, amount, source) VALUES ('2025-12', 'a9571ac1-2afb-48d7-a215-7e5c612134b0', 'CORTEVA', 'materiais', 1914.72, 'Compras por centro de custo');
INSERT INTO public.finance_backfill (ym, client_id, client_name, category, amount, source) VALUES ('2025-12', '15e9c95d-ecde-43e8-ba51-fb088246b5f6', 'COCA', 'materiais', 1588.80, 'Compras por centro de custo');
INSERT INTO public.finance_backfill (ym, client_id, client_name, category, amount, source) VALUES ('2025-12', '69e403ae-2f11-43e3-a989-8e2c32cce3fd', 'BRK', 'materiais', 1327.10, 'Compras por centro de custo');
INSERT INTO public.finance_backfill (ym, client_id, client_name, category, amount, source) VALUES ('2025-12', NULL, 'CC 2105', 'materiais', 970.00, 'Compras por centro de custo');
INSERT INTO public.finance_backfill (ym, client_id, client_name, category, amount, source) VALUES ('2025-12', NULL, 'CC 2106', 'materiais', 388.00, 'Compras por centro de custo');
INSERT INTO public.finance_backfill (ym, client_id, client_name, category, amount, source) VALUES ('2025-12', NULL, 'CC 2108', 'materiais', 300.00, 'Compras por centro de custo');
