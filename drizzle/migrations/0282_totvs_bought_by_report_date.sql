-- SC TOTVS: a planilha (relatório do TOTVS) não traz a data da compra. Pedido do usuário (11/12/2026): como ela é
-- atualizada todo dia, o item do TOTVS vira COMPRADO na data em que o pedido aparece no relatório (antes: data do PDF
-- do pedido, que agora só é anexado ao item). Essa data vai para status_at do item, e daí para a data da SC (lista
-- de compras) e para os dashboards.

-- Dia em que cada pedido (nº da SC + item + pedido) apareceu pela primeira vez na planilha.
CREATE TABLE IF NOT EXISTS public.totvs_order_seen (
  numero text NOT NULL,
  item text NOT NULL,
  order_number text NOT NULL,
  seen_on date NOT NULL,
  PRIMARY KEY (numero, item, order_number)
);
ALTER TABLE public.totvs_order_seen ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS totvs_order_seen_select ON public.totvs_order_seen;
CREATE POLICY totvs_order_seen_select ON public.totvs_order_seen FOR SELECT TO authenticated USING (public.is_active_user());

-- Pedidos que o Hub já viu chegar pela planilha (histórico "Pedido X preenchido/trocado pela planilha"): data real.
INSERT INTO public.totvs_order_seen (numero, item, order_number, seen_on)
SELECT r.totvs_number, i.totvs_item, trim(i.order_number), min(e.edited_at AT TIME ZONE 'America/Sao_Paulo')::date
  FROM public.purchase_request_edits e
  JOIN public.purchase_requests r ON r.id = e.request_id
  JOIN public.purchase_request_items i ON i.request_id = r.id AND i.totvs_item IS NOT NULL
   AND e.field = 'Planilha TOTVS · Item ' || ltrim(i.totvs_item, '0') || ' · Pedido'
 WHERE r.totvs_number IS NOT NULL AND nullif(trim(coalesce(i.order_number, '')), '') IS NOT NULL
   AND e.new_value LIKE '%' || trim(i.order_number) || '%pela planilha em%'
 GROUP BY r.totvs_number, i.totvs_item, trim(i.order_number)
ON CONFLICT DO NOTHING;
-- Pedidos dos itens já COMPRADOS no Hub: a data da compra registrada.
INSERT INTO public.totvs_order_seen (numero, item, order_number, seen_on)
SELECT r.totvs_number, i.totvs_item, trim(i.order_number), i.status_at
  FROM public.purchase_request_items i JOIN public.purchase_requests r ON r.id = i.request_id
 WHERE r.totvs_number IS NOT NULL AND i.totvs_item IS NOT NULL AND i.status_at IS NOT NULL
   AND i.status IN ('COMPRADO', 'ALMOXARIFADO') AND nullif(trim(coalesce(i.order_number, '')), '') IS NOT NULL
ON CONFLICT DO NOTHING;
-- Os demais pedidos que já estão na planilha: a partir de hoje (a próxima leitura registra os que faltarem).
INSERT INTO public.totvs_order_seen (numero, item, order_number, seen_on)
SELECT numero, item, trim(order_number), (now() AT TIME ZONE 'America/Sao_Paulo')::date FROM public.totvs_sc_rows
 WHERE nullif(trim(coalesce(order_number, '')), '') IS NOT NULL
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.totvs_apply_sync()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r purchase_requests; t totvs_sc_rows; i purchase_request_items;
  _at text := to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'DD/MM, HH24:MI');
  _src text; _n int; _imported int := 0; _new int := 0; _changed int := 0; _orders int := 0; _removed int := 0;
  _old text; _newv text; _label text; _u uuid; _diff text[]; _bought int := 0; _today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  b record;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('totvs_apply_sync'));
  PERFORM set_config('purchase.rpc', '1', true);
  -- Dia em que cada pedido apareceu no relatório (a planilha não traz a data da compra; ela é atualizada todo dia).
  INSERT INTO totvs_order_seen (numero, item, order_number, seen_on)
  SELECT numero, item, trim(order_number), _today FROM totvs_sc_rows WHERE nullif(trim(coalesce(order_number, '')), '') IS NOT NULL
  ON CONFLICT DO NOTHING;
  FOR r IN SELECT * FROM purchase_requests WHERE totvs_number IS NOT NULL AND stage <> 'cancelada'
             AND status NOT IN ('CANCELADA', 'RECUSADA') ORDER BY created_at LOOP
    _src := 'Planilha TOTVS';
    -- Primeira leitura com a SC no Hub (criada antes de o número aparecer, ou SC antiga): importa sem marcar "novo".
    IF r.totvs_imported_at IS NULL THEN
      IF NOT EXISTS (SELECT 1 FROM totvs_sc_rows WHERE numero = r.totvs_number) THEN CONTINUE; END IF;
      -- SC antiga já encerrada: os itens entram com a situação e a data da SC (COMPRADO / ALMOXARIFADO), sem avisos.
      _n := public.totvs_import_items(r.id, NULL, NULL,
        CASE r.status WHEN 'COMPRA EFETIVADA' THEN 'COMPRADO' WHEN 'ALMOXARIFADO' THEN 'ALMOXARIFADO' END, r.status_at);
      UPDATE purchase_requests SET totvs_imported_at = now(), totvs_waiting = false WHERE id = r.id;
      INSERT INTO purchase_request_edits (request_id, field, old_value, new_value, edited_by)
      VALUES (r.id, _src || ' · itens', NULL, _n || ' item(ns) importado(s) da planilha em ' || _at, NULL);
      IF r.totvs_waiting THEN
        PERFORM public.notify_user(r.requester_id, 'compras', 'sc_totvs', 'Itens da SC do TOTVS importados',
          'SC ' || r.totvs_number || ': ' || _n || ' item(ns) vieram da planilha do TOTVS', '/compras/solicitacoes/' || r.id, r.number,
          'purchase_request', r.id, 'totvs:imp:' || r.id);
      END IF;
      _imported := _imported + 1;
      CONTINUE;
    END IF;
    FOR t IN SELECT * FROM totvs_sc_rows WHERE numero = r.totvs_number ORDER BY item LOOP
      SELECT * INTO i FROM purchase_request_items WHERE request_id = r.id AND totvs_item = t.item;
      _label := _src || ' · Item ' || ltrim(t.item, '0');
      IF i.id IS NULL THEN
        IF t.quantity <= 0 THEN CONTINUE; END IF;
        PERFORM public.totvs_import_items(r.id, 'novo', t.item);
        INSERT INTO purchase_request_edits (request_id, field, old_value, new_value, edited_by)
        VALUES (r.id, _label, NULL, 'Item novo no TOTVS: ' || t.quantity || ' ' || coalesce(t.unit, '') || ' ' || t.description, NULL);
        FOR _u IN SELECT DISTINCT x FROM unnest(ARRAY[r.requester_id]
              || CASE WHEN r.stage = 'compras' THEN ARRAY(SELECT public.notif_buyer_ids()) ELSE '{}'::uuid[] END
              || CASE WHEN r.stage = 'compras' AND r.approver_id IS NOT NULL THEN ARRAY[r.approver_id] ELSE '{}'::uuid[] END) x LOOP
          PERFORM public.notify_user(_u, 'compras', 'sc_totvs', 'Item novo na SC do TOTVS',
            'SC ' || r.totvs_number || ' · item ' || ltrim(t.item, '0') || ': ' || left(t.description, 60),
            '/compras/solicitacoes/' || r.id, r.number, 'purchase_request', r.id, 'totvs:new:' || r.id || ':' || t.item || ':' || _u);
        END LOOP;
        _new := _new + 1;
        CONTINUE;
      END IF;
      -- Campos do TOTVS que mudaram.
      _diff := '{}';
      IF i.quantity IS DISTINCT FROM t.quantity AND t.quantity > 0 THEN _diff := _diff || ('Qtd: ' || i.quantity || ' → ' || t.quantity); END IF;
      IF coalesce(i.unit, '') IS DISTINCT FROM coalesce(nullif(t.unit, ''), 'UN') THEN _diff := _diff || ('Un.: ' || coalesce(i.unit, '—') || ' → ' || coalesce(nullif(t.unit, ''), 'UN')); END IF;
      IF i.description IS DISTINCT FROM t.description THEN _diff := _diff || ('Descrição: ' || i.description || ' → ' || t.description); END IF;
      IF coalesce(i.notes, '') IS DISTINCT FROM coalesce(t.notes, '') THEN _diff := _diff || ('Observações: ' || coalesce(i.notes, '—') || ' → ' || coalesce(nullif(t.notes, ''), '—')); END IF;
      IF coalesce(i.cc_code, '') IS DISTINCT FROM coalesce(t.cc_code, '') THEN _diff := _diff || ('CC: ' || coalesce(i.cc_code, '—') || ' → ' || coalesce(nullif(t.cc_code, ''), '—')); END IF;
      IF i.totvs_flag = 'removido' THEN _diff := _diff || 'voltou para a planilha'::text; END IF;
      IF cardinality(_diff) > 0 THEN
        UPDATE purchase_request_items SET quantity = CASE WHEN t.quantity > 0 THEN t.quantity ELSE quantity END,
          unit = coalesce(nullif(t.unit, ''), 'UN'), description = t.description, notes = nullif(t.notes, ''), cc_code = nullif(t.cc_code, ''),
          work_id = (SELECT x.work_id FROM public.totvs_cc_info(t.cc_code) x JOIN works w ON w.id = x.work_id WHERE w.client_id = r.client_id),
          totvs_product = t.product, totvs_issued_on = t.issued_on, totvs_requester = t.requester_login,
          totvs_flag = CASE WHEN i.totvs_flag = 'novo' THEN 'novo' ELSE 'alterado' END, totvs_flag_at = now()
         WHERE id = i.id;
        INSERT INTO purchase_request_edits (request_id, field, old_value, new_value, edited_by)
        VALUES (r.id, _label, NULL, 'Alterado no TOTVS: ' || array_to_string(_diff, '; '), NULL);
        _changed := _changed + 1;
      END IF;
      -- Pedido de compras (e item do pedido).
      _old := nullif(trim(coalesce(i.order_number, '')), ''); _newv := nullif(trim(coalesce(t.order_number, '')), '');
      IF _old IS DISTINCT FROM _newv THEN
        UPDATE purchase_request_items SET order_number = _newv, totvs_order_item = nullif(t.order_item, ''),
          order_file_path = NULL WHERE id = i.id;
        INSERT INTO purchase_request_edits (request_id, field, old_value, new_value, edited_by)
        VALUES (r.id, _label || ' · Pedido', _old,
          CASE WHEN _newv IS NULL THEN 'Pedido retirado no TOTVS em ' || _at
               WHEN _old IS NULL THEN 'Pedido ' || _newv || ' preenchido pela planilha em ' || _at
               ELSE 'Pedido trocado para ' || _newv || ' pela planilha em ' || _at END, NULL);
        IF _old IS NOT NULL THEN
          FOR _u IN SELECT public.notif_buyer_ids() LOOP
            PERFORM public.notify_user(_u, 'compras', 'sc_totvs', 'Pedido trocado na SC do TOTVS',
              'SC ' || r.totvs_number || ' · item ' || ltrim(t.item, '0') || ': ' || _old || ' → ' || coalesce(_newv, 'sem pedido'),
              '/compras/solicitacoes/' || r.id, r.number, 'purchase_request', r.id,
              'totvs:pc:' || i.id || ':' || md5(coalesce(_newv, '-')) || ':' || _u);
          END LOOP;
        END IF;
        _orders := _orders + 1;
      ELSIF coalesce(i.totvs_order_item, '') IS DISTINCT FROM coalesce(nullif(t.order_item, ''), '') THEN
        UPDATE purchase_request_items SET totvs_order_item = nullif(t.order_item, '') WHERE id = i.id;
      END IF;
    END LOOP;
    -- Itens que sumiram da planilha: não apaga, marca "removido no TOTVS".
    FOR i IN SELECT * FROM purchase_request_items x WHERE x.request_id = r.id AND x.totvs_item IS NOT NULL
               AND coalesce(x.totvs_flag, '') <> 'removido'
               AND NOT EXISTS (SELECT 1 FROM totvs_sc_rows t2 WHERE t2.numero = r.totvs_number AND t2.item = x.totvs_item) LOOP
      UPDATE purchase_request_items SET totvs_flag = 'removido', totvs_flag_at = now() WHERE id = i.id;
      INSERT INTO purchase_request_edits (request_id, field, old_value, new_value, edited_by)
      VALUES (r.id, _src || ' · Item ' || ltrim(i.totvs_item, '0'), NULL, 'Removido no TOTVS (o Comprador decide se cancela)', NULL);
      _removed := _removed + 1;
    END LOOP;
  END LOOP;
  -- Item do TOTVS com pedido vira COMPRADO na data em que o pedido apareceu no relatório (SC em Compras; se a SC
  -- chegou a Compras depois, vale a data do pedido, não a do envio).
  FOR b IN SELECT it.id, it.totvs_item, it.order_number, it.status, r2.id AS req, r2.totvs_number,
                  coalesce((SELECT s.seen_on FROM totvs_order_seen s WHERE s.numero = r2.totvs_number AND s.item = it.totvs_item
                             AND s.order_number = trim(it.order_number)), _today) AS seen
             FROM purchase_request_items it JOIN purchase_requests r2 ON r2.id = it.request_id
            WHERE r2.totvs_number IS NOT NULL AND r2.stage = 'compras' AND r2.status NOT IN ('CANCELADA', 'RECUSADA')
              AND it.totvs_item IS NOT NULL AND nullif(trim(coalesce(it.order_number, '')), '') IS NOT NULL
              AND it.status NOT IN ('COMPRADO', 'ALMOXARIFADO', 'CANCELADO', 'RECUSADO') AND coalesce(it.totvs_flag, '') <> 'removido'
            ORDER BY r2.created_at, it.totvs_item LOOP
    UPDATE purchase_request_items SET status = 'COMPRADO', status_at = b.seen WHERE id = b.id;
    INSERT INTO purchase_request_edits (request_id, field, old_value, new_value, edited_by)
    VALUES (b.req, 'Planilha TOTVS · Item ' || ltrim(b.totvs_item, '0') || ' · Status', b.status,
      'COMPRADO em ' || to_char(b.seen, 'DD/MM/YYYY') || ' (dia em que o pedido ' || b.order_number || ' apareceu no relatório do TOTVS)', NULL);
    _bought := _bought + 1;
  END LOOP;
  RETURN jsonb_build_object('imported', _imported, 'new', _new, 'changed', _changed, 'orders', _orders, 'removed', _removed, 'bought', _bought);
END $function$;
REVOKE ALL ON FUNCTION public.totvs_apply_sync() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.totvs_apply_sync() TO service_role;

-- PDF do pedido: só anexa ao item (a data da compra é a do relatório).
CREATE OR REPLACE FUNCTION public.totvs_item_bought(_item uuid, _date date, _path text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE i purchase_request_items;
BEGIN
  SELECT * INTO i FROM purchase_request_items WHERE id = _item;
  IF i.id IS NULL OR i.totvs_item IS NULL OR _path IS NULL OR i.order_file_path IS NOT NULL THEN RETURN false; END IF;
  PERFORM set_config('purchase.rpc', '1', true);
  UPDATE purchase_request_items SET order_file_path = _path WHERE id = _item;
  RETURN true;
END $function$;
REVOKE ALL ON FUNCTION public.totvs_item_bought(uuid, date, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.totvs_item_bought(uuid, date, text) TO service_role;
