-- SC acima da verba (regra Executivo ou aprovação dupla): o nível Operacional aprova/recusa, item a item, os itens
-- cujo valor escolhido cabe na verba do próprio item. A decisão geral da SC continua com quem decide hoje.

-- Item enviado à aprovação com verba própria e valor escolhido (fa_snapshot) dentro dela.
CREATE OR REPLACE FUNCTION public.purchase_fa_item_in_budget(_r purchase_requests, _item uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(coalesce(_r.fa_snapshot -> 'items', '[]'::jsonb)) x
    JOIN purchase_request_items i ON i.id = (x ->> 'item_id')::uuid AND i.request_id = _r.id
    WHERE i.id = _item AND coalesce(i.budget, 0) > 0 AND round(coalesce((x ->> 'total')::numeric, 0), 2) <= i.budget)
$function$;

-- A pessoa (nível Operacional) pode decidir os itens dentro da verba desta SC.
CREATE OR REPLACE FUNCTION public.purchase_fa_oper_items(_r purchase_requests)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT _r.fa_state = 'em_aprovacao' AND public.purchase_fa_rule(_r) <> 'verba'
    AND public.purchase_alcada_has(auth.uid(), 'operacional')
$function$;

CREATE OR REPLACE FUNCTION public.purchase_fa_item_decide(_item uuid, _status text, _reason text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE it purchase_request_items; r purchase_requests; _full boolean; _who text; _b uuid;
BEGIN
  SELECT * INTO it FROM purchase_request_items WHERE id = _item;
  IF it.id IS NULL THEN RAISE EXCEPTION 'Item não encontrado'; END IF;
  SELECT * INTO r FROM purchase_requests WHERE id = it.request_id FOR UPDATE;
  IF r.fa_state IS DISTINCT FROM 'em_aprovacao' THEN RAISE EXCEPTION 'Esta SC não está em aprovação'; END IF;
  _full := public.purchase_fa_can_decide(r);
  IF NOT _full AND NOT (public.purchase_fa_oper_items(r) AND public.purchase_fa_item_in_budget(r, it.id)) THEN
    RAISE EXCEPTION '%', CASE WHEN public.purchase_fa_oper_items(r)
      THEN 'Este item está acima da própria verba (ou não tem verba): só o nível Executivo aprova'
      ELSE 'Você não é aprovador desta SC' END;
  END IF;
  IF _status NOT IN ('APROVADO', 'RECUSADO', 'APROVAÇÃO PENDENTE') THEN RAISE EXCEPTION 'Status inválido'; END IF;
  IF it.status NOT IN ('APROVAÇÃO PENDENTE', 'APROVADO', 'RECUSADO') THEN RAISE EXCEPTION 'Este item não está em aprovação'; END IF;
  IF _status = 'RECUSADO' AND coalesce(trim(_reason), '') = '' THEN RAISE EXCEPTION 'Escreva o motivo da recusa do item'; END IF;
  PERFORM set_config('purchase.rpc', '1', true);
  UPDATE purchase_request_items SET status = _status, status_at = (now() AT TIME ZONE 'America/Sao_Paulo')::date,
    fa_prev_status = coalesce(fa_prev_status, it.status),
    fa_item_reason = CASE WHEN _status = 'RECUSADO' THEN trim(_reason) END,
    fa_item_by = CASE WHEN _status = 'APROVAÇÃO PENDENTE' THEN NULL ELSE auth.uid() END,
    fa_item_at = CASE WHEN _status = 'APROVAÇÃO PENDENTE' THEN NULL ELSE now() END
    WHERE id = _item;
  -- Aprovado pelo Operacional antes da decisão geral: o comprador já pode comprar este item.
  IF NOT _full AND _status = 'APROVADO' AND it.status <> 'APROVADO' THEN
    _who := (SELECT nullif(trim(full_name), '') FROM users_profiles WHERE id = auth.uid());
    FOR _b IN SELECT DISTINCT x FROM (SELECT public.notif_buyer_ids() x UNION SELECT r.fa_sent_by) s WHERE x IS NOT NULL LOOP
      PERFORM public.notify_user(_b, 'compras', 'sc_aprovada', 'Item aprovado (dentro da verba): pode comprar',
        concat_ws(' · ', 'Item ' || it.item_no || ' aprovado' || coalesce(' por ' || _who, '') || ' (nível Operacional)', public.purchase_notif_desc(r),
          'o restante da SC segue em aprovação'),
        '/compras/solicitacoes/' || r.id, r.number, 'purchase_request', r.id,
        'sc:' || r.id || ':fa_item:' || it.id || ':' || extract(epoch FROM now())::bigint || ':' || _b);
    END LOOP;
  END IF;
END $function$;
GRANT EXECUTE ON FUNCTION public.purchase_fa_item_decide(uuid, text, text) TO authenticated;

-- items = SCs em que a pessoa decide itens dentro da verba; items_pending = as que ainda têm desses itens pendentes.
CREATE OR REPLACE FUNCTION public.purchase_fa_my_perms()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'exec', public.purchase_fa_is_exec(auth.uid()),
    'oper', public.purchase_alcada_has(auth.uid(), 'operacional'),
    'shared', public.purchase_alcada_has(auth.uid(), 'compartilhada'),
    'editor', public.purchase_alcada_editor(),
    'decide', coalesce((SELECT jsonb_agg(r.id) FROM purchase_requests r WHERE r.fa_state = 'em_aprovacao' AND public.purchase_fa_can_decide(r)), '[]'::jsonb),
    'items', coalesce((SELECT jsonb_agg(r.id) FROM purchase_requests r WHERE r.fa_state = 'em_aprovacao'
      AND NOT public.purchase_fa_can_decide(r) AND public.purchase_fa_oper_items(r)
      AND EXISTS (SELECT 1 FROM purchase_request_items i WHERE i.request_id = r.id
        AND i.status IN ('APROVAÇÃO PENDENTE', 'APROVADO', 'RECUSADO') AND public.purchase_fa_item_in_budget(r, i.id))), '[]'::jsonb),
    'items_pending', coalesce((SELECT jsonb_agg(r.id) FROM purchase_requests r WHERE r.fa_state = 'em_aprovacao'
      AND NOT public.purchase_fa_can_decide(r) AND public.purchase_fa_oper_items(r)
      AND EXISTS (SELECT 1 FROM purchase_request_items i WHERE i.request_id = r.id
        AND i.status = 'APROVAÇÃO PENDENTE' AND public.purchase_fa_item_in_budget(r, i.id))), '[]'::jsonb))
$function$;
GRANT EXECUTE ON FUNCTION public.purchase_fa_my_perms() TO authenticated;
