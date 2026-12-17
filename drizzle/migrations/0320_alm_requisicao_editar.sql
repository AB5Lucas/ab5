-- 17/12/2026: requisição do almoxarifado editável depois de enviada (pedido do usuário; Vitória Brasilino cancelou a
-- REQ-VITORIA BRASILINO-001 achando que assim conseguiria editar).
-- 1) alm_request_update: requisitante ou responsável do almoxarifado edita o cabeçalho (não cancelada).
-- 2) alm_item_edit: requisitante ou responsável edita quantidade, unidade, descrição e observações do item que ainda
--    não foi atendido, cancelado nem foi para uma SC.
-- 3) Dados: REQ-VITORIA BRASILINO-001 reativada, cada item com o status que tinha antes do cancelamento
--    (último status gravado no histórico; sem histórico = REQUISIÇÃO ENVIADA). Itens 26 e 27 seguem cancelados
--    (cancelados antes, um a um, como duplicados).

CREATE OR REPLACE FUNCTION public.alm_request_update(_req uuid, _p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _r alm_requests; _n alm_requests; _before jsonb := '{}'::jsonb; _after jsonb := '{}'::jsonb; _k text;
BEGIN
  SELECT * INTO _r FROM alm_requests WHERE id = _req FOR UPDATE;
  IF _r.id IS NULL THEN RAISE EXCEPTION 'Requisição não encontrada'; END IF;
  IF NOT (_r.requester_id = auth.uid() OR public.alm_can_serve(_r.warehouse_id)) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  IF _r.cancelled THEN RAISE EXCEPTION 'Requisição cancelada'; END IF;
  _n := _r;
  IF _p ? 'category' THEN _n.category := nullif(trim(_p->>'category'), ''); END IF;
  IF _p ? 'nature' THEN _n.nature := nullif(trim(_p->>'nature'), ''); END IF;
  IF _p ? 'priority' THEN _n.priority := nullif(trim(_p->>'priority'), ''); END IF;
  IF _p ? 'client_id' THEN _n.client_id := nullif(_p->>'client_id', '')::uuid; END IF;
  IF _p ? 'delivery_kind' THEN _n.delivery_kind := _p->>'delivery_kind'; END IF;
  IF _p ? 'delivery_place' THEN _n.delivery_place := nullif(trim(_p->>'delivery_place'), ''); END IF;
  IF _p ? 'warehouse_due' THEN _n.warehouse_due := nullif(_p->>'warehouse_due', '')::date; END IF;
  IF _p ? 'items_due' THEN _n.items_due := nullif(_p->>'items_due', '')::date; END IF;
  IF _p ? 'justification' THEN _n.justification := nullif(trim(_p->>'justification'), ''); END IF;
  IF _p ? 'notes' THEN _n.notes := nullif(trim(_p->>'notes'), ''); END IF;
  IF _p ? 'observer_ids' THEN _n.observer_ids := ARRAY(SELECT DISTINCT x::uuid FROM jsonb_array_elements_text(_p->'observer_ids') x); END IF;
  IF _n.category IS NULL OR _n.nature IS NULL OR _n.priority IS NULL OR _n.client_id IS NULL OR _n.justification IS NULL THEN
    RAISE EXCEPTION 'Preencha categoria, natureza, prioridade, cliente e justificativa';
  END IF;
  IF _n.delivery_kind NOT IN ('ab5', 'cliente', 'retirar', 'outro') THEN RAISE EXCEPTION 'Local de entrega inválido'; END IF;
  IF _n.delivery_kind = 'outro' AND _n.delivery_place IS NULL THEN RAISE EXCEPTION 'Informe o endereço / local de entrega'; END IF;
  IF _n.delivery_kind <> 'outro' THEN _n.delivery_place := NULL; END IF;
  IF _n.warehouse_due IS NULL OR _n.items_due IS NULL THEN RAISE EXCEPTION 'Informe os dois prazos'; END IF;
  IF _n.items_due < _n.warehouse_due THEN RAISE EXCEPTION 'O prazo dos itens não pode ser antes do prazo do almoxarifado'; END IF;
  FOREACH _k IN ARRAY ARRAY['category', 'nature', 'priority', 'client_id', 'delivery_kind', 'delivery_place', 'warehouse_due', 'items_due', 'justification', 'notes', 'observer_ids'] LOOP
    IF to_jsonb(_r)->_k IS DISTINCT FROM to_jsonb(_n)->_k THEN
      _before := _before || jsonb_build_object(_k, to_jsonb(_r)->_k);
      _after := _after || jsonb_build_object(_k, to_jsonb(_n)->_k);
    END IF;
  END LOOP;
  IF _after = '{}'::jsonb THEN RETURN; END IF;
  UPDATE alm_requests SET category = _n.category, nature = _n.nature, priority = _n.priority, client_id = _n.client_id,
    delivery_kind = _n.delivery_kind, delivery_place = _n.delivery_place, warehouse_due = _n.warehouse_due, items_due = _n.items_due,
    justification = _n.justification, notes = _n.notes, observer_ids = _n.observer_ids
   WHERE id = _req;
  PERFORM public.alm_log(_req, null, 'cabeçalho editado', _before, _after);
END $function$;

CREATE OR REPLACE FUNCTION public.alm_item_edit(_id uuid, _p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _it alm_request_items; _r alm_requests; _q numeric; _u text; _d text; _no text;
BEGIN
  SELECT * INTO _it FROM alm_request_items WHERE id = _id FOR UPDATE;
  IF _it.id IS NULL THEN RAISE EXCEPTION 'Item não encontrado'; END IF;
  SELECT * INTO _r FROM alm_requests WHERE id = _it.request_id;
  IF NOT (_r.requester_id = auth.uid() OR public.alm_can_serve(_r.warehouse_id)) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  IF _r.cancelled THEN RAISE EXCEPTION 'Requisição cancelada'; END IF;
  IF _it.purchase_item_id IS NOT NULL OR _it.status IN ('SC GERADA', 'CANCELADO', 'ALMOXARIFADO') THEN
    RAISE EXCEPTION 'Item já atendido, cancelado ou numa SC: não pode ser editado';
  END IF;
  _q := CASE WHEN _p ? 'quantity' THEN nullif(_p->>'quantity', '')::numeric ELSE _it.quantity END;
  _u := CASE WHEN _p ? 'unit' THEN nullif(upper(trim(_p->>'unit')), '') ELSE _it.unit END;
  _d := CASE WHEN _p ? 'description' THEN nullif(trim(_p->>'description'), '') ELSE _it.description END;
  _no := CASE WHEN _p ? 'notes' THEN nullif(trim(_p->>'notes'), '') ELSE _it.notes END;
  IF _q IS NULL OR _q <= 0 THEN RAISE EXCEPTION 'A quantidade deve ser maior que zero'; END IF;
  IF _u IS NULL OR _d IS NULL THEN RAISE EXCEPTION 'Informe a unidade e a descrição'; END IF;
  IF _q = _it.quantity AND _u = _it.unit AND _d = _it.description AND _no IS NOT DISTINCT FROM _it.notes THEN RETURN; END IF;
  UPDATE alm_request_items SET quantity = _q, unit = _u, description = _d, notes = _no, updated_at = now() WHERE id = _id;
  PERFORM public.alm_log(_r.id, _id, 'item editado',
    jsonb_build_object('quantidade', _it.quantity, 'unidade', _it.unit, 'descricao', _it.description, 'observacoes', _it.notes),
    jsonb_build_object('quantidade', _q, 'unidade', _u, 'descricao', _d, 'observacoes', _no));
END $function$;

REVOKE ALL ON FUNCTION public.alm_request_update(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.alm_item_edit(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.alm_request_update(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.alm_item_edit(uuid, jsonb) TO authenticated;

-- Reativar a REQ-VITORIA BRASILINO-001.
UPDATE alm_request_items i
   SET status = coalesce((SELECT e.after->>'status' FROM alm_events e
                           WHERE e.item_id = i.id AND e.after ? 'status' AND e.after->>'status' <> 'CANCELADO'
                           ORDER BY e.at DESC LIMIT 1), 'REQUISIÇÃO ENVIADA'),
       cancel_reason = NULL, updated_at = now()
  FROM alm_requests r
 WHERE r.id = i.request_id AND r.number = 'REQ-VITORIA BRASILINO-001' AND r.cancelled
   AND i.status = 'CANCELADO' AND i.cancel_reason = 'Refazer.';
INSERT INTO alm_events (request_id, item_id, action, before, after, actor_id, at)
SELECT r.id, NULL, 'reativada', jsonb_build_object('motivo do cancelamento', r.cancel_reason), jsonb_build_object('motivo', 'cancelada por engano para editar; reativada a pedido'), NULL, now()
  FROM alm_requests r WHERE r.number = 'REQ-VITORIA BRASILINO-001' AND r.cancelled;
UPDATE alm_requests SET cancelled = false, cancel_reason = NULL
 WHERE number = 'REQ-VITORIA BRASILINO-001' AND cancelled;
