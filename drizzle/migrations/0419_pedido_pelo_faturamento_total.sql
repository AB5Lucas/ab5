-- Pedido pelo faturamento (0418): ao mexer na lista de pedidos, o total (order_value) e os números (order_number) do
-- serviço acompanham, como a tela faz ao salvar. Acerta a Amcor, que ficou com o total antigo depois da 0418.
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
      -- Total e números do pedido acompanham a lista (a tela faz o mesmo ao salvar os pedidos).
      UPDATE works SET orders = nxt,
        order_value = (SELECT coalesce(sum((o->>'value')::numeric), 0) FROM jsonb_array_elements(nxt) o),
        order_number = (SELECT nullif(string_agg(num, ' / ' ORDER BY ord), '') FROM (
          SELECT btrim(o->>'number') AS num, min(ord) AS ord FROM jsonb_array_elements(nxt) WITH ORDINALITY AS t(o, ord)
          WHERE btrim(coalesce(o->>'number', '')) <> '' GROUP BY 1) q)
      WHERE id = w.id;
      changed := changed + 1;
    END IF;
  END LOOP;
  RETURN changed;
END $function$;
--> statement-breakpoint
UPDATE works w SET
  order_value = (SELECT coalesce(sum((o->>'value')::numeric), 0) FROM jsonb_array_elements(w.orders) o),
  order_number = (SELECT nullif(string_agg(num, ' / ' ORDER BY ord), '') FROM (
    SELECT btrim(o->>'number') AS num, min(ord) AS ord FROM jsonb_array_elements(w.orders) WITH ORDINALITY AS t(o, ord)
    WHERE btrim(coalesce(o->>'number', '')) <> '' GROUP BY 1) q)
WHERE w.order_from_billing AND jsonb_typeof(w.orders) = 'array';
