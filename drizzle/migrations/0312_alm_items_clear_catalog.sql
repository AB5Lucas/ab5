-- Limpa o catálogo do almoxarifado para a importação de uma planilha nova (16/12/2026, pedido do usuário).
-- Restavam 5 itens (AS20352, AS20407, AS20534, AS20550, AS20580) com 1 entrada manual cada em 11/12 no almoxarifado INDÚSTRIA
-- (sem cliente/serviço). Cópias em backup_alm_*_20261216b; apaga movimentações (guarda desligada só aqui), saldos e itens.
CREATE TABLE IF NOT EXISTS public.backup_alm_items_20261216b AS SELECT * FROM public.alm_items
  WHERE id IN ('6d64c391-f75c-46d9-b4fa-de882187f7f8','056acd3d-1e4f-4562-b599-61abb6535212','7ffbf60d-bd33-461a-a12a-c6b77979bd32','c5fae040-94c2-4db2-845c-95af17010d02','586d1f37-5018-4477-8286-25377a92565d');
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS public.backup_alm_movements_20261216b AS SELECT * FROM public.alm_movements WHERE item_id IN (SELECT id FROM public.backup_alm_items_20261216b);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS public.backup_alm_stock_20261216b AS SELECT * FROM public.alm_stock WHERE item_id IN (SELECT id FROM public.backup_alm_items_20261216b);
--> statement-breakpoint
ALTER TABLE public.backup_alm_items_20261216b ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.backup_alm_movements_20261216b ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.backup_alm_stock_20261216b ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.alm_movements DISABLE TRIGGER alm_movements_guard;
--> statement-breakpoint
DELETE FROM public.alm_movements WHERE item_id IN (SELECT id FROM public.backup_alm_items_20261216b);
--> statement-breakpoint
ALTER TABLE public.alm_movements ENABLE TRIGGER alm_movements_guard;
--> statement-breakpoint
DELETE FROM public.alm_stock WHERE item_id IN (SELECT id FROM public.backup_alm_items_20261216b);
--> statement-breakpoint
DELETE FROM public.alm_items WHERE id IN (SELECT id FROM public.backup_alm_items_20261216b);
