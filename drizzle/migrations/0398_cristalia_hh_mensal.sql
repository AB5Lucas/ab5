-- Cristália Itapira, Mão de Obra HH: continua HH e passa a ser vista como serviço mensal (pedido do usuário).
UPDATE public.works SET monthly_enabled = true
WHERE id = 'a377442a-0f77-4b03-8d26-8a999fdeebdd' AND hh_enabled;
