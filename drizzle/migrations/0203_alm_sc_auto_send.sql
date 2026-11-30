
CREATE OR REPLACE FUNCTION public.purchase_request_send_core(_id uuid)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r purchase_requests; cfg purchase_approvers; _items int; _missing int; _collab uuid; _appr uuid; _sub uuid; _today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  SELECT * INTO r FROM purchase_requests WHERE id = _id FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Solicitação não encontrada'; END IF;
  IF r.stage <> 'rascunho' THEN RAISE EXCEPTION 'Esta solicitação já foi enviada'; END IF;
  IF r.system = 'TOTVS' AND coalesce(trim(r.photo_path), '') = '' THEN RAISE EXCEPTION 'O print da solicitação é obrigatório.'; END IF;
  SELECT count(*), count(*) FILTER (WHERE coalesce(budget, 0) <= 0) INTO _items, _missing FROM purchase_request_items WHERE request_id = _id;
  IF _items = 0 AND r.system <> 'TOTVS' THEN RAISE EXCEPTION 'Inclua ao menos um item'; END IF;
  IF r.system <> 'TOTVS' AND upper(coalesce(r.nature, '')) <> 'PROGRAMADA' AND coalesce(r.total_budget, 0) <= 0 AND _missing > 0 THEN
    RAISE EXCEPTION 'Informe a verba de cada item ou a verba total';
  END IF;
  SELECT * INTO cfg FROM purchase_approvers WHERE requester_id = r.requester_id;
  PERFORM set_config('purchase.rpc', '1', true);
  IF cfg.requester_id IS NOT NULL AND NOT cfg.needs_approval THEN
    UPDATE purchase_requests SET stage = 'compras', sent_at = now(), approved_at = now(), approver_id = NULL, approver_collab_id = NULL,
      substitute_id = NULL, decided_by = NULL, return_notes = NULL, returned_by = NULL,
      approver_notes = 'Sem validação (solicitante liberado)', status = 'SOLICITAÇÃO ENVIADA', status_at = _today WHERE id = _id;
    RETURN 'compras';
  END IF;
  _collab := public.purchase_client_manager(r.client_id);
  IF _collab IS NULL THEN RAISE EXCEPTION 'O cliente desta SC não tem gestor cadastrado nos serviços (Clientes › Serviços)'; END IF;
  _sub := public.purchase_user_of_collaborator(public.purchase_client_substitute(r.client_id, _collab));
  _appr := public.purchase_user_of_collaborator(_collab);
  IF _appr IS NULL THEN _appr := _sub; END IF;
  IF _appr IS NULL THEN
    RAISE EXCEPTION 'O gestor % não tem usuário no sistema; cadastre um substituto do gestor no serviço (Clientes › Serviços)',
      (SELECT full_name FROM collaborators WHERE id = _collab);
  END IF;
  INSERT INTO user_page_access (user_id, path, allowed, updated_at)
  SELECT DISTINCT u, '/compras/aprovacao', true, now() FROM unnest(ARRAY[_appr, _sub]) u WHERE u IS NOT NULL
  ON CONFLICT (user_id, path) DO UPDATE SET allowed = true, updated_at = now();
  UPDATE purchase_requests SET stage = 'aprovacao', sent_at = now(), approver_id = _appr, approver_collab_id = _collab,
    substitute_id = CASE WHEN _sub = _appr THEN NULL ELSE _sub END, decided_by = NULL, approver_notes = NULL,
    return_notes = NULL, returned_by = NULL, status = 'SOLICITAÇÃO ENVIADA', status_at = _today WHERE id = _id;
  RETURN 'aprovacao';
END $function$;
REVOKE ALL ON FUNCTION public.purchase_request_send_core(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.purchase_request_send(_id uuid)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _owner uuid;
BEGIN
  SELECT requester_id INTO _owner FROM purchase_requests WHERE id = _id;
  IF _owner IS NULL OR NOT (_owner = auth.uid() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Solicitação não encontrada'; END IF;
  RETURN public.purchase_request_send_core(_id);
END $function$;

CREATE OR REPLACE FUNCTION public.alm_generate_sc(_req uuid)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _r alm_requests; _wh alm_warehouses; _n int; _sc uuid; _it alm_request_items; _pi uuid; _k int := 0; _num text;
  _cfg purchase_approvers; _why text; _res text;
BEGIN
  SELECT * INTO _r FROM alm_requests WHERE id=_req FOR UPDATE;
  IF _r.id IS NULL OR _r.cancelled THEN RAISE EXCEPTION 'Requisição indisponível'; END IF;
  SELECT * INTO _wh FROM alm_warehouses WHERE id=_r.warehouse_id;
  IF NOT (public.alm_can_serve(_r.warehouse_id) OR _r.requester_id=auth.uid()) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  IF NOT exists(SELECT 1 FROM alm_request_items WHERE request_id=_req AND purchase_item_id IS NULL AND (status='COMPRAR' OR (status='ALMOXARIFADO' AND restock))) THEN
    RAISE EXCEPTION 'Nenhum item novo para comprar ou repor'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('purchase_sc:'||_r.requester_name));
  INSERT INTO purchase_sc_seq(requester_key,last_number) VALUES (_r.requester_name,0) ON CONFLICT (requester_key) DO NOTHING;
  UPDATE purchase_sc_seq SET last_number=greatest(last_number,coalesce((SELECT max(seq) FROM purchase_requests WHERE number LIKE 'SC-'||_r.requester_name||'-%'),0))+1
    WHERE requester_key=_r.requester_name RETURNING last_number INTO _n;
  _num := 'SC-'||_r.requester_name||'-'||lpad(_n::text,3,'0');
  PERFORM set_config('purchase.rpc','1',true);
  INSERT INTO purchase_requests(number,seq,requester_id,requester_name,system,category,nature,priority,client_id,due_date,delivery_kind,delivery_place,notes,observer_ids,justification)
  VALUES (_num,_n,_r.requester_id,_r.requester_name,'PLANILHA',_r.category,_r.nature,_r.priority,_r.client_id,_r.items_due,_r.delivery_kind,_r.delivery_place,
    concat_ws(' · ','Gerada da '||_r.number,_r.notes),array_remove(_r.observer_ids,_r.requester_id),_r.justification)
  RETURNING id INTO _sc;
  FOR _it IN SELECT * FROM alm_request_items WHERE request_id=_req AND purchase_item_id IS NULL AND (status='COMPRAR' OR (status='ALMOXARIFADO' AND restock)) ORDER BY item_no LOOP
    _k:=_k+1;
    INSERT INTO purchase_request_items(request_id,item_no,quantity,unit,description,notes,work_id,cc_code,photo_path)
    VALUES (_sc,_k,coalesce(CASE WHEN _it.status='ALMOXARIFADO' THEN _it.served_qty END,_it.quantity),_it.unit,_it.description,
      concat_ws(' · ',CASE WHEN _it.status='ALMOXARIFADO' THEN 'Repor estoque' END,_it.notes,_r.number||' item '||_it.item_no),_it.work_id,_it.cc_code,_it.photo_path)
    RETURNING id INTO _pi;
    UPDATE alm_request_items SET purchase_item_id=_pi,status=CASE WHEN status='COMPRAR' THEN 'SC GERADA' ELSE status END,updated_at=now() WHERE id=_it.id;
  END LOOP;
  UPDATE alm_requests SET purchase_request_ids=purchase_request_ids||_sc WHERE id=_req;

  -- Caminho automático: com validador, envia pelo mesmo fluxo do envio normal; senão fica em rascunho.
  SELECT * INTO _cfg FROM purchase_approvers WHERE requester_id=_r.requester_id;
  IF _cfg.requester_id IS NOT NULL AND NOT _cfg.needs_approval THEN
    _why := 'o solicitante não tem validador (envio direto ao Comprador é feito por ele)';
  ELSE
    BEGIN
      _res := public.purchase_request_send_core(_sc);
    EXCEPTION WHEN others THEN _why := SQLERRM; _res := NULL;
    END;
  END IF;

  IF _res = 'aprovacao' THEN
    PERFORM public.alm_log(_req,null,'SC gerada e enviada à validação',null,jsonb_build_object('sc',_num,'itens',_k,'caminho','validacao'));
    PERFORM public.notify_user(_r.requester_id,'almoxarifado','alm_sc',_num||' gerada da '||_r.number||' e enviada à validação',
      'A SC foi enviada automaticamente ao validador; acompanhe em Solicitações','/compras/solicitacoes/'||_sc,_sc::text,'purchase_request',_sc,'alm_sc:'||_sc);
  ELSE
    PERFORM public.alm_log(_req,null,'SC gerada em rascunho',null,jsonb_build_object('sc',_num,'itens',_k,'caminho','rascunho','motivo',_why));
    PERFORM public.notify_user(_r.requester_id,'almoxarifado','alm_sc',_num||' gerada da '||_r.number||' — ficou em rascunho',
      'Falta: '||coalesce(_why,'revisar a SC')||'. Preencha e envie para validação','/compras/solicitacoes/'||_sc,_sc::text,'purchase_request',_sc,'alm_sc:'||_sc);
  END IF;
  RETURN _sc;
END $function$;
