-- 22/12/2026 (pedido do usuário): orçado do serviço "PG Engenharia Klaus" (SUZANO) passa a ser o do e-mail
-- "Custos estimados para Parada Klauss" (Marcelo Barrella Martin, 14/12/2026), no lugar do BDI.
-- Antes: budget_items = {"andaimes":74385.59,"bdi":1,"ferramentas":0,"materiais":592660.41,"mo":278383.89,"transporte":405621.3},
--        budget_cost = 1351051.2.
-- E-mail (R$ 452.351,75), dividido pelo item onde o custo real cai no sistema:
--   MO 53.200,00          = Prêmios 42 × 500 (21.000) + Viagem 23 × 1.400 (32.200)
--   Materiais 286.612,75  = Refeições 3.413,25 × 35 (119.463,75) + Uniformes/EPIs 42 × 1.722 (72.324)
--                           + Hotel 1.157 × 65 (75.205) + Lavanderia 1.157 × 10 (11.570) + Exames 23 × 350 (8.050)
--   Transporte 112.539,00 = Transporte (van 35 × 500 + carro 173 × 243 = 59.539) + Empilhadeira/caminhão (53.000)
UPDATE public.works
   SET budget_items = '{"mo":53200,"transporte":112539,"ferramentas":0,"materiais":286612.75,"andaimes":0,"bdi":0}'::jsonb,
       budget_cost = 452351.75
 WHERE id = '4946fe20-681d-4c09-bd25-bd53a2b292cd';
