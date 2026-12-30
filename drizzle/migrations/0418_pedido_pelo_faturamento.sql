-- Pedido lançado sozinho a partir da nota (pedido do usuário, 30/12/2026; caso: Amcor, Locação de Andaimes).
-- Serviço com works.order_from_billing: cada nota lançada pela planilha de faturamento vira um pedido do mês, com o
-- número de pedido da planilha, o valor da nota e a data de emissão, para o realizado do mês existir sem digitação.
-- Não cria se o mês já tem pedido digitado; pedido criado aqui leva "nf" e sai se a nota deixar de estar lançada.
ALTER TABLE works ADD COLUMN IF NOT EXISTS order_from_billing boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.works_orders_from_billing() RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE w record; n record; cur jsonb; nxt jsonb; changed integer := 0;
BEGIN
  FOR w IN SELECT id, coalesce(orders, '[]'::jsonb) AS orders FROM works WHERE order_from_billing LOOP
    cur := w.orders;
    -- Pedido automático cuja nota não está mais lançada (cancelada ou retirada) sai.
    SELECT coalesce(jsonb_agg(o ORDER BY ord), '[]'::jsonb) INTO nxt
    FROM jsonb_array_elements(cur) WITH ORDINALITY AS t(o, ord)
    WHERE o->>'nf' IS NULL OR EXISTS (
      SELECT 1 FROM billing_sync_notes b WHERE b.work_id = w.id AND b.invoice_number = o->>'nf' AND b.status = 'posted' AND NOT coalesce(b.cancelled, false));
    FOR n IN SELECT b.invoice_number, b.order_number, b.amount, b.issued_at::date AS d
             FROM billing_sync_notes b
             WHERE b.work_id = w.id AND b.status = 'posted' AND NOT coalesce(b.cancelled, false) AND b.entry_id IS NOT NULL AND b.issued_at IS NOT NULL
             ORDER BY b.issued_at, b.invoice_number LOOP
      CONTINUE WHEN EXISTS (
        SELECT 1 FROM jsonb_array_elements(nxt) o
        WHERE o->>'nf' = n.invoice_number OR (o->>'nf' IS NULL AND left(o->>'date', 7) = to_char(n.d, 'YYYY-MM')));
      nxt := nxt || jsonb_build_array(jsonb_build_object('number', coalesce(nullif(btrim(n.order_number), ''), ''), 'value', n.amount, 'date', to_char(n.d, 'YYYY-MM-DD'), 'nf', n.invoice_number));
    END LOOP;
    IF nxt IS DISTINCT FROM cur THEN
      UPDATE works SET orders = nxt WHERE id = w.id;
      changed := changed + 1;
    END IF;
  END LOOP;
  RETURN changed;
END $function$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.works_orders_from_billing() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.trg_works_orders_from_billing() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM works_orders_from_billing();
  RETURN NULL;
END $function$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_billing_runs_orders_from_billing ON billing_sync_runs;
--> statement-breakpoint
CREATE TRIGGER trg_billing_runs_orders_from_billing AFTER UPDATE ON billing_sync_runs FOR EACH STATEMENT EXECUTE FUNCTION trg_works_orders_from_billing();
--> statement-breakpoint
UPDATE works SET order_from_billing = true WHERE id = '4ab9b2e2-d667-47ba-8fa1-d3cb3afd17a0';
--> statement-breakpoint
SELECT works_orders_from_billing();
