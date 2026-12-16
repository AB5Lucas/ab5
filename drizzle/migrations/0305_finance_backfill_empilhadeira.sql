-- Histórico 2025: a empilhadeira TCM FG25T3 (R$ 45.000, CC 1001999, nov/2025) volta a contar como gasto de materiais da indústria,
-- a pedido do usuário. O Honda City (CC 2000, fev/2025) continua fora. Materiais da indústria em nov/2025 = total do relatório de Compras.
UPDATE public.finance_backfill SET amount = 594104.38
WHERE ym = '2025-11' AND client_name = 'INDUSTRIA' AND category = 'materiais';
