ALTER TABLE public.alm_request_items ADD COLUMN IF NOT EXISTS budget numeric(14,2);
ALTER TABLE public.alm_request_items ADD CONSTRAINT alm_request_items_budget_pos CHECK (budget IS NULL OR budget > 0);

CREATE OR REPLACE FUNCTION public.alm_item_insert(_req uuid, _no integer, _i jsonb)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _id uuid; _b numeric := nullif(_i->>'budget','')::numeric;
BEGIN
  IF coalesce(trim(_i->>'description'),'')='' OR coalesce((_i->>'quantity')::numeric,0)<=0 OR coalesce(trim(_i->>'unit'),'')='' THEN RAISE EXCEPTION 'Item % incompleto (quantidade, unidade e descrição)', _no; END IF;
  IF _b IS NOT NULL AND _b <= 0 THEN RAISE EXCEPTION 'Item %: a verba deve ser maior que zero', _no; END IF;
  INSERT INTO alm_request_items(request_id,item_no,quantity,unit,description,notes,work_id,cc_code,photo_path,budget)
  VALUES (_req,_no,(_i->>'quantity')::numeric,trim(_i->>'unit'),trim(_i->>'description'),nullif(trim(_i->>'notes'),''),nullif(_i->>'work_id','')::uuid,nullif(trim(_i->>'cc_code'),''),nullif(_i->>'photo_path',''),round(_b,2))
  RETURNING id INTO _id;
  RETURN _id;
END $function$;

CREATE OR REPLACE FUNCTION public.alm_item_set(_id uuid, _p jsonb)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _it alm_request_items; _r alm_requests; _st text := _p->>'status'; _served numeric; _new uuid; _serve boolean; _b numeric; _rest numeric;
BEGIN
  SELECT * INTO _it FROM alm_request_items WHERE id=_id FOR UPDATE;
  SELECT * INTO _r FROM alm_requests WHERE id=_it.request_id;
  IF _it.id IS NULL OR _r.cancelled THEN RAISE EXCEPTION 'Item indisponível'; END IF;
  _serve := public.alm_can_serve(_r.warehouse_id);
  IF _it.purchase_item_id IS NOT NULL OR _it.status IN ('SC GERADA') THEN RAISE EXCEPTION 'Item já está numa SC'; END IF;
  IF _st IS NULL AND _p ? 'budget' THEN
    IF NOT (_serve OR _r.requester_id=auth.uid()) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
    IF _it.status='CANCELADO' THEN RAISE EXCEPTION 'Item cancelado'; END IF;
    _b := nullif(_p->>'budget','')::numeric;
    IF _b IS NOT NULL AND _b <= 0 THEN RAISE EXCEPTION 'A verba deve ser maior que zero'; END IF;
    UPDATE alm_request_items SET budget=round(_b,2),updated_at=now() WHERE id=_id;
    PERFORM public.alm_log(_r.id,_id,'verba alterada',jsonb_build_object('verba',_it.budget),jsonb_build_object('verba',round(_b,2)));
    RETURN;
  END IF;
  IF _st='CANCELADO' THEN
    IF NOT (_serve OR _r.requester_id=auth.uid()) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
    IF coalesce(trim(_p->>'reason'),'')='' THEN RAISE EXCEPTION 'Informe o motivo do cancelamento'; END IF;
    UPDATE alm_request_items SET status='CANCELADO',cancel_reason=trim(_p->>'reason'),updated_at=now() WHERE id=_id;
  ELSE
    IF NOT _serve THEN RAISE EXCEPTION 'Só o responsável do almoxarifado atende'; END IF;
    IF _st='COMPRAR' THEN
      UPDATE alm_request_items SET status='COMPRAR',served_qty=null,restock=false,updated_at=now() WHERE id=_id;
    ELSIF _st='ALMOXARIFADO' THEN
      _served := coalesce((_p->>'served_qty')::numeric,_it.quantity);
      IF _served<=0 OR _served>_it.quantity THEN RAISE EXCEPTION 'Quantidade atendida inválida'; END IF;
      IF _served<_it.quantity THEN
        _rest := CASE WHEN _it.budget IS NULL THEN NULL ELSE round(_it.budget*(_it.quantity-_served)/_it.quantity,2) END;
        INSERT INTO alm_request_items(request_id,item_no,quantity,unit,description,notes,work_id,cc_code,photo_path,status,split_from,budget)
        VALUES (_it.request_id,(SELECT max(item_no)+1 FROM alm_request_items WHERE request_id=_it.request_id),_it.quantity-_served,_it.unit,_it.description,_it.notes,_it.work_id,_it.cc_code,_it.photo_path,'COMPRAR',_id,nullif(_rest,0)) RETURNING id INTO _new;
        PERFORM public.alm_log(_r.id,_new,'atendimento parcial: saldo a comprar',null,jsonb_build_object('quantidade',_it.quantity-_served,'verba',_rest));
        IF _it.budget IS NOT NULL THEN UPDATE alm_request_items SET budget=nullif(_it.budget-coalesce(_rest,0),0) WHERE id=_id; END IF;
      END IF;
      UPDATE alm_request_items SET status='ALMOXARIFADO',quantity=_served,served_qty=_served,restock=coalesce((_p->>'restock')::boolean,restock),updated_at=now() WHERE id=_id;
    ELSIF _st IS NULL AND _p ? 'restock' THEN
      IF _it.status<>'ALMOXARIFADO' THEN RAISE EXCEPTION 'Repor estoque só para item atendido'; END IF;
      UPDATE alm_request_items SET restock=(_p->>'restock')::boolean,updated_at=now() WHERE id=_id;
    ELSE RAISE EXCEPTION 'Status inválido';
    END IF;
  END IF;
  PERFORM public.alm_log(_r.id,_id,coalesce(_st,'repor estoque'),to_jsonb(_it),to_jsonb((SELECT x FROM alm_request_items x WHERE id=_id)));
  IF _st IN ('ALMOXARIFADO','COMPRAR') THEN
    PERFORM public.notify_user(_r.requester_id,'almoxarifado','alm_atendida',_r.number||': item '||_it.item_no||' '||lower(_st),
      _it.description,'/almoxarifado/requisicoes?req='||_r.id,_r.id::text,'alm_request',_r.id,'alm_at:'||_id||':'||_st||':'||extract(epoch from now())::bigint);
  END IF;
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
    INSERT INTO purchase_request_items(request_id,item_no,quantity,unit,description,notes,work_id,cc_code,photo_path,budget)
    VALUES (_sc,_k,coalesce(CASE WHEN _it.status='ALMOXARIFADO' THEN _it.served_qty END,_it.quantity),_it.unit,_it.description,
      concat_ws(' · ',CASE WHEN _it.status='ALMOXARIFADO' THEN 'Repor estoque' END,_it.notes,_r.number||' item '||_it.item_no),_it.work_id,_it.cc_code,_it.photo_path,_it.budget)
    RETURNING id INTO _pi;
    UPDATE alm_request_items SET purchase_item_id=_pi,status=CASE WHEN status='COMPRAR' THEN 'SC GERADA' ELSE status END,updated_at=now() WHERE id=_it.id;
  END LOOP;
  UPDATE alm_requests SET purchase_request_ids=purchase_request_ids||_sc WHERE id=_req;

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