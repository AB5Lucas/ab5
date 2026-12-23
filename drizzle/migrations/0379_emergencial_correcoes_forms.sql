-- Emergencial, correções do histórico do Forms confirmadas pela Compras (23/12/2026): valores digitados sem a vírgula e uma compra repetida.
UPDATE public.emergency_purchases SET amount = 60.00 WHERE forms_id = 41 AND amount = 6000.00;
--> statement-breakpoint
UPDATE public.emergency_purchases SET amount = 21.00 WHERE forms_id = 69 AND amount = 2100.00;
--> statement-breakpoint
-- Oxigênio Mogi, 09/11, R$ 180,00: respondida duas vezes; sai a do Felipe (73) e fica a do Rikelme (74).
DELETE FROM public.emergency_purchases a WHERE a.forms_id = 73 AND a.amount = 180.00 AND a.purchase_date = '2026-11-09' AND a.nf_path IS NULL AND a.po_number IS NULL
  AND EXISTS (SELECT 1 FROM public.emergency_purchases b WHERE b.forms_id = 74 AND b.amount = a.amount AND b.purchase_date = a.purchase_date);
