-- Julio Cesar Ribeiro (PJ): data de início do contrato 09/12/2026 como admissão. Pedido do usuário em 16/12/2026.
UPDATE public.collaborators SET hire_date = DATE '2026-12-09'
 WHERE full_name = 'Julio Cesar Ribeiro' AND contract_type = 'pj' AND hire_date IS NULL;
