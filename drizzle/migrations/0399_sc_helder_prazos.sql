-- Prazo de duas SCs do Helder ajustado a pedido da Vitória (28/12/2026): 004 de 03/12 para 04/12; 013 de 21/12 para 23/12.
UPDATE public.purchase_requests SET due_date = '2026-12-04' WHERE id = '4be18f79-0413-4f3c-b23d-e5a5ff7e9e79' AND number = 'SC-HELDER OLIVEIRA-004';
--> statement-breakpoint
UPDATE public.purchase_requests SET due_date = '2026-12-23' WHERE id = 'd5703ee9-e670-4ad4-8ba4-96fe58d7fd44' AND number = 'SC-HELDER OLIVEIRA-013';
