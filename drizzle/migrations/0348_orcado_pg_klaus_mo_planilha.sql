-- 22/12/2026 (pedido do usuário): MO do orçado do "PG Engenharia Klaus" (SUZANO) pela planilha
-- "Klauss Essem - Parada Suzano 2027 Custos para Lucas.xlsx", aba "Klauss Essem", "Totais estimados" (R$ 1.092.820,06):
--   MDO direta 325.432,60 + Encargos 315.035,71 = 640.468,31, somados à MO do e-mail (prêmios + viagem, 53.200,00).
-- Andaime fica de fora (pedido do usuário): Locação 214.896,81 e Frete 30.857,14 da planilha são preço de venda.
-- Os demais itens (Materiais 286.612,75, Transporte 112.539,00) são os da migração 0347 e batem com a planilha.
UPDATE public.works
   SET budget_items = '{"mo":693668.31,"transporte":112539,"ferramentas":0,"materiais":286612.75,"andaimes":0,"bdi":0}'::jsonb,
       budget_cost = 1092820.06
 WHERE id = '4946fe20-681d-4c09-bd25-bd53a2b292cd';
