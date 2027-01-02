-- 02/01/2027: Miguel Valdecir Carmona Ortiz mora em Itapira e a Cristália ITA (Mão de Obra HH) é em Itapira;
-- ele vai com transporte próprio, então recebe VT em todos os dias escalado nesse serviço (marcação da pessoa no dia).
-- O Celino, escalado junto, continua sem VT (regra do serviço). Pedido do usuário.
UPDATE public.daily_allocations
SET vt_override = true, updated_at = now()
WHERE work_id = 'a377442a-0f77-4b03-8d26-8a999fdeebdd'
  AND collaborator_id = '13d86883-a771-482c-951b-1306a68ae977'
  AND vt_override IS DISTINCT FROM true;
