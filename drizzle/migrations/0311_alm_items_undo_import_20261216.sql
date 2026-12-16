-- Desfaz a importação em massa do catálogo do almoxarifado de 16/12/2026 16:15 (491 itens, todos com o mesmo created_at).
-- Pedido do usuário. Cópia antes de apagar em backup_alm_items_20261216. Só apaga item sem saldo e sem movimentação;
-- qualquer outra ligação (entrega de EPI, requisição, caixa, manutenção, perda) barra pela chave estrangeira.
CREATE TABLE IF NOT EXISTS public.backup_alm_items_20261216 AS
  SELECT * FROM public.alm_items WHERE created_at = '2026-12-16 16:15:11.324663+00';
--> statement-breakpoint
ALTER TABLE public.backup_alm_items_20261216 ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DELETE FROM public.alm_items i
WHERE i.created_at = '2026-12-16 16:15:11.324663+00'
  AND NOT EXISTS (SELECT 1 FROM public.alm_movements m WHERE m.item_id = i.id)
  AND NOT EXISTS (SELECT 1 FROM public.alm_stock s WHERE s.item_id = i.id);
