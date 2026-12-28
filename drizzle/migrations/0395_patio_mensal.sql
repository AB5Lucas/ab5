-- Pátio (Manutenção dos Andaimes): serviço mensal, com andamento sempre em 100%.
UPDATE public.works SET monthly_enabled = true
WHERE id = '343a71fa-9aeb-438a-87e3-caf24150bc7f' AND NOT coalesce(monthly_enabled, false);
