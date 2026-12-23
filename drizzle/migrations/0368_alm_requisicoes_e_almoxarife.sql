-- Almoxarifado no modelo de Compras (pedido do usuário, 23/12/2026): Requisições (quem pede) e Almoxarife (quem atende).
-- Requisição nasce em rascunho (sent_at nulo, só o requisitante vê e edita) e segue por Enviar ao Almoxarifado.
-- Enviada: campos do requisitante travados para todos; o almoxarife só define status, quantidade atendida, repor estoque e SC.
ALTER TABLE public.alm_requests ADD COLUMN IF NOT EXISTS sent_at timestamptz;
--> statement-breakpoint
UPDATE public.alm_requests SET sent_at = created_at WHERE sent_at IS NULL;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.alm_req_visible(_req uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select public.is_active_user() and exists(select 1 from alm_requests r where r.id=_req and (
    r.requester_id=auth.uid() or (r.sent_at is not null and
      (auth.uid()=any(r.observer_ids) or public.alm_is_resp(r.warehouse_id) or public.alm_general(false))))) $function$;
--> statement-breakpoint
-- Aba Almoxarife: responsáveis (titular ou substituto) de algum almoxarifado e gestão/acesso geral.
CREATE OR REPLACE FUNCTION public.alm_is_server()
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select public.alm_general(false) or (public.is_active_user() and exists(select 1 from alm_warehouses where auth.uid() in (titular_id, substitute_id))) $function$;
--> statement-breakpoint
-- Trava comum: só o requisitante, só em rascunho.
CREATE OR REPLACE FUNCTION public.alm_need_draft(_req uuid)
 RETURNS alm_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _r alm_requests;
BEGIN
  SELECT * INTO _r FROM alm_requests WHERE id=_req FOR UPDATE;
  IF _r.id IS NULL THEN RAISE EXCEPTION 'Requisição não encontrada'; END IF;
  IF _r.requester_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Só o requisitante edita a requisição'; END IF;
  IF _r.cancelled THEN RAISE EXCEPTION 'Requisição cancelada'; END IF;
  IF _r.sent_at IS NOT NULL THEN RAISE EXCEPTION 'Requisição já enviada ao almoxarifado: não pode mais ser editada'; END IF;
  RETURN _r;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.alm_request_send(_req uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _r alm_requests; _wh alm_warehouses; _n int;
BEGIN
  _r := public.alm_need_draft(_req);
  SELECT * INTO _wh FROM alm_warehouses WHERE id=_r.warehouse_id AND active;
  IF _wh.id IS NULL THEN RAISE EXCEPTION 'Escolha um almoxarifado ativo'; END IF;
  SELECT count(*) INTO _n FROM alm_request_items WHERE request_id=_req;
  IF _n=0 THEN RAISE EXCEPTION 'Inclua ao menos um item'; END IF;
  IF _r.warehouse_due < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN RAISE EXCEPTION 'O prazo do almoxarifado já passou: ajuste em Editar cabeçalho'; END IF;
  UPDATE alm_request_items i SET item_no=x.n FROM (SELECT id, row_number() OVER (ORDER BY item_no, created_at) n FROM alm_request_items WHERE request_id=_req) x WHERE x.id=i.id AND i.item_no<>x.n;
  UPDATE alm_requests SET sent_at=now(), observer_ids=ARRAY(SELECT DISTINCT x FROM unnest(ARRAY['cfd87887-421e-48f6-871c-a229e8634700'::uuid,'01d11e92-6fa0-4a73-acd8-9561d98de54e'::uuid,_wh.titular_id] || _r.observer_ids) x
    WHERE x IS NOT NULL AND x<>_r.requester_id) WHERE id=_req;
  PERFORM public.alm_log(_req,null,'enviada ao almoxarifado',null,jsonb_build_object('itens',_n));
  PERFORM public.notify_user(x,'almoxarifado','alm_nova','Nova requisição '||_r.number,
    _r.requester_name||' · '||_wh.name||' · prazo '||to_char(_r.warehouse_due,'DD/MM'),'/almoxarifado/requisicoes?req='||_req,_req::text,'alm_request',_req,'alm_nova:'||_req||':'||x)
    FROM (SELECT DISTINCT unnest(ARRAY[_wh.titular_id,_wh.substitute_id]) x) t WHERE x IS NOT NULL;
END $function$;
--> statement-breakpoint
-- _p.send = false grava o rascunho (pode ficar sem itens); sem a chave, envia direto como antes.
CREATE OR REPLACE FUNCTION public.alm_request_create(_p jsonb, _items jsonb)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _name text; _key text; _n int; _id uuid; _wh alm_warehouses; _i jsonb; _k int := 0; _send boolean := coalesce((_p->>'send')::boolean,true);
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_user() OR public.is_cliente() THEN RAISE EXCEPTION 'Usuário sem acesso'; END IF;
  SELECT * INTO _wh FROM alm_warehouses WHERE id=nullif(_p->>'warehouse_id','')::uuid AND active;
  IF _wh.id IS NULL THEN RAISE EXCEPTION 'Escolha um almoxarifado ativo'; END IF;
  IF coalesce(_p->>'category','')='' OR coalesce(_p->>'nature','')='' OR coalesce(_p->>'priority','')='' OR nullif(_p->>'client_id','') IS NULL
     OR coalesce(trim(_p->>'justification'),'')='' OR coalesce(_p->>'delivery_kind','')='' OR nullif(_p->>'warehouse_due','') IS NULL OR nullif(_p->>'items_due','') IS NULL THEN RAISE EXCEPTION 'Preencha os campos obrigatórios'; END IF;
  IF NOT EXISTS (SELECT 1 FROM clients WHERE id=(_p->>'client_id')::uuid) THEN RAISE EXCEPTION 'Cliente não encontrado'; END IF;
  IF (_p->>'warehouse_due')::date < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN RAISE EXCEPTION 'O prazo do almoxarifado não pode ser antes de hoje'; END IF;
  IF (_p->>'items_due')::date < (_p->>'warehouse_due')::date THEN RAISE EXCEPTION 'O prazo dos itens não pode ser antes do prazo do almoxarifado'; END IF;
  IF _send AND jsonb_array_length(coalesce(_items,'[]'))=0 THEN RAISE EXCEPTION 'Inclua ao menos um item'; END IF;
  SELECT full_name INTO _name FROM users_profiles WHERE id=auth.uid();
  _key := public.purchase_requester_key(_name);
  IF _key='' THEN RAISE EXCEPTION 'Cadastre seu nome no perfil'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('alm_req:'||_key));
  INSERT INTO alm_req_seq VALUES (_key,0) ON CONFLICT DO NOTHING;
  UPDATE alm_req_seq SET last_number=last_number+1 WHERE requester_key=_key RETURNING last_number INTO _n;
  INSERT INTO alm_requests(number,seq,requester_id,requester_name,warehouse_id,category,nature,priority,client_id,delivery_kind,delivery_place,warehouse_due,items_due,justification,notes,observer_ids)
  VALUES ('REQ-'||_key||'-'||lpad(_n::text,3,'0'),_n,auth.uid(),_key,_wh.id,_p->>'category',_p->>'nature',_p->>'priority',(_p->>'client_id')::uuid,
    _p->>'delivery_kind',nullif(trim(_p->>'delivery_place'),''),(_p->>'warehouse_due')::date,(_p->>'items_due')::date,trim(_p->>'justification'),nullif(trim(_p->>'notes'),''),
    ARRAY(SELECT DISTINCT x FROM unnest(ARRAY['cfd87887-421e-48f6-871c-a229e8634700'::uuid,'01d11e92-6fa0-4a73-acd8-9561d98de54e'::uuid,_wh.titular_id]
      || coalesce(ARRAY(SELECT jsonb_array_elements_text(coalesce(_p->'observer_ids','[]'))::uuid),'{}')) x WHERE x IS NOT NULL AND x<>auth.uid()))
  RETURNING id INTO _id;
  FOR _i IN SELECT * FROM jsonb_array_elements(coalesce(_items,'[]')) LOOP _k:=_k+1; PERFORM public.alm_item_insert(_id,_k,_i); END LOOP;
  PERFORM public.alm_log(_id,null,'criada',null,jsonb_build_object('itens',_k));
  IF _send THEN PERFORM public.alm_request_send(_id); END IF;
  RETURN _id;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.alm_request_delete_draft(_req uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM public.alm_need_draft(_req);
  DELETE FROM alm_events WHERE request_id=_req;
  DELETE FROM alm_request_items WHERE request_id=_req;
  DELETE FROM alm_requests WHERE id=_req;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.alm_request_update(_req uuid, _p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _r alm_requests; _n alm_requests; _before jsonb := '{}'::jsonb; _after jsonb := '{}'::jsonb; _k text;
BEGIN
  _r := public.alm_need_draft(_req);
  _n := _r;
  IF _p ? 'warehouse_id' THEN _n.warehouse_id := nullif(_p->>'warehouse_id', '')::uuid; END IF;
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
  IF NOT EXISTS (SELECT 1 FROM alm_warehouses WHERE id = _n.warehouse_id AND active) THEN RAISE EXCEPTION 'Escolha um almoxarifado ativo'; END IF;
  IF _n.delivery_kind NOT IN ('ab5', 'cliente', 'retirar', 'outro') THEN RAISE EXCEPTION 'Local de entrega inválido'; END IF;
  IF _n.delivery_kind = 'outro' AND _n.delivery_place IS NULL THEN RAISE EXCEPTION 'Informe o endereço / local de entrega'; END IF;
  IF _n.delivery_kind <> 'outro' THEN _n.delivery_place := NULL; END IF;
  IF _n.warehouse_due IS NULL OR _n.items_due IS NULL THEN RAISE EXCEPTION 'Informe os dois prazos'; END IF;
  IF _n.items_due < _n.warehouse_due THEN RAISE EXCEPTION 'O prazo dos itens não pode ser antes do prazo do almoxarifado'; END IF;
  FOREACH _k IN ARRAY ARRAY['warehouse_id', 'category', 'nature', 'priority', 'client_id', 'delivery_kind', 'delivery_place', 'warehouse_due', 'items_due', 'justification', 'notes', 'observer_ids'] LOOP
    IF to_jsonb(_r)->_k IS DISTINCT FROM to_jsonb(_n)->_k THEN
      _before := _before || jsonb_build_object(_k, to_jsonb(_r)->_k);
      _after := _after || jsonb_build_object(_k, to_jsonb(_n)->_k);
    END IF;
  END LOOP;
  IF _after = '{}'::jsonb THEN RETURN; END IF;
  UPDATE alm_requests SET warehouse_id = _n.warehouse_id, category = _n.category, nature = _n.nature, priority = _n.priority, client_id = _n.client_id,
    delivery_kind = _n.delivery_kind, delivery_place = _n.delivery_place, warehouse_due = _n.warehouse_due, items_due = _n.items_due,
    justification = _n.justification, notes = _n.notes, observer_ids = _n.observer_ids
   WHERE id = _req;
  -- Cliente trocado: os serviços e CCs dos itens eram do cliente antigo.
  IF _n.client_id <> _r.client_id THEN UPDATE alm_request_items SET work_id = NULL, cc_code = NULL, updated_at = now() WHERE request_id = _req; END IF;
  PERFORM public.alm_log(_req, null, 'cabeçalho editado', _before, _after);
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.alm_item_edit(_id uuid, _p jsonb)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _it alm_request_items; _n alm_request_items; _k text; _before jsonb := '{}'; _after jsonb := '{}';
BEGIN
  SELECT * INTO _it FROM alm_request_items WHERE id=_id FOR UPDATE;
  IF _it.id IS NULL THEN RAISE EXCEPTION 'Item não encontrado'; END IF;
  PERFORM public.alm_need_draft(_it.request_id);
  _n := _it;
  IF _p ? 'quantity' THEN _n.quantity := nullif(_p->>'quantity','')::numeric; END IF;
  IF _p ? 'unit' THEN _n.unit := nullif(upper(trim(_p->>'unit')),''); END IF;
  IF _p ? 'description' THEN _n.description := nullif(trim(_p->>'description'),''); END IF;
  IF _p ? 'notes' THEN _n.notes := nullif(trim(_p->>'notes'),''); END IF;
  IF _p ? 'budget' THEN _n.budget := round(nullif(_p->>'budget','')::numeric,2); END IF;
  IF _p ? 'work_id' THEN _n.work_id := nullif(_p->>'work_id','')::uuid; END IF;
  IF _p ? 'cc_code' THEN _n.cc_code := nullif(trim(_p->>'cc_code'),''); END IF;
  IF _p ? 'photo_path' THEN _n.photo_path := nullif(_p->>'photo_path',''); END IF;
  IF _n.quantity IS NULL OR _n.quantity <= 0 THEN RAISE EXCEPTION 'A quantidade deve ser maior que zero'; END IF;
  IF _n.unit IS NULL OR _n.description IS NULL THEN RAISE EXCEPTION 'Informe a unidade e a descrição'; END IF;
  IF _n.budget <= 0 THEN RAISE EXCEPTION 'A verba deve ser maior que zero'; END IF;
  FOREACH _k IN ARRAY ARRAY['quantity','unit','description','notes','budget','work_id','cc_code','photo_path'] LOOP
    IF to_jsonb(_it)->_k IS DISTINCT FROM to_jsonb(_n)->_k THEN
      _before := _before || jsonb_build_object(_k, to_jsonb(_it)->_k); _after := _after || jsonb_build_object(_k, to_jsonb(_n)->_k);
    END IF;
  END LOOP;
  IF _after = '{}'::jsonb THEN RETURN; END IF;
  UPDATE alm_request_items SET quantity=_n.quantity, unit=_n.unit, description=_n.description, notes=_n.notes, budget=_n.budget,
    work_id=_n.work_id, cc_code=_n.cc_code, photo_path=_n.photo_path, updated_at=now() WHERE id=_id;
  PERFORM public.alm_log(_it.request_id,_id,'item editado',_before,_after);
END $function$;
--> statement-breakpoint
-- _i.item_no (opcional) devolve o item excluído ao lugar dele (Desfazer), se o número estiver livre.
CREATE OR REPLACE FUNCTION public.alm_item_add(_req uuid, _i jsonb)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _id uuid; _no int := nullif(_i->>'item_no','')::int;
BEGIN
  PERFORM public.alm_need_draft(_req);
  IF _no IS NULL OR _no < 1 OR EXISTS (SELECT 1 FROM alm_request_items WHERE request_id=_req AND item_no=_no) THEN
    SELECT coalesce(max(item_no),0)+1 INTO _no FROM alm_request_items WHERE request_id=_req;
  END IF;
  _id := public.alm_item_insert(_req,_no,_i);
  PERFORM public.alm_log(_req,_id,'item incluído',null,to_jsonb((SELECT x FROM alm_request_items x WHERE id=_id)));
  RETURN _id;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.alm_request_item_delete(_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _it alm_request_items;
BEGIN
  SELECT * INTO _it FROM alm_request_items WHERE id=_id FOR UPDATE;
  IF _it.id IS NULL THEN RAISE EXCEPTION 'Item não encontrado'; END IF;
  PERFORM public.alm_need_draft(_it.request_id);
  DELETE FROM alm_request_items WHERE id=_id;
  PERFORM public.alm_log(_it.request_id,_id,'item excluído',to_jsonb(_it),null);
END $function$;
--> statement-breakpoint
-- Saldo das baixas do item que ainda não voltaram ao estoque (0 = nada baixado ou tudo estornado).
CREATE OR REPLACE FUNCTION public.alm_item_net(_id uuid)
 RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$ select coalesce(sum(delta),0) from alm_movements where request_item_id=_id and purchase_item_id is null $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.alm_request_cancel(_req uuid, _reason text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _r alm_requests;
BEGIN
  SELECT * INTO _r FROM alm_requests WHERE id=_req FOR UPDATE;
  IF _r.id IS NULL OR _r.cancelled THEN RAISE EXCEPTION 'Requisição indisponível'; END IF;
  IF _r.sent_at IS NULL THEN RAISE EXCEPTION 'Requisição em rascunho: use Excluir rascunho'; END IF;
  IF NOT public.alm_can_serve(_r.warehouse_id) THEN
    IF _r.requester_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
    IF EXISTS (SELECT 1 FROM alm_request_items WHERE request_id=_req AND status<>'REQUISIÇÃO ENVIADA') THEN
      RAISE EXCEPTION 'O almoxarife já começou a atender: peça a ele o cancelamento'; END IF;
  END IF;
  IF coalesce(trim(_reason),'')='' THEN RAISE EXCEPTION 'Informe o motivo'; END IF;
  IF EXISTS (SELECT 1 FROM alm_request_items WHERE request_id=_req AND purchase_item_id IS NOT NULL) THEN RAISE EXCEPTION 'Requisição já gerou SC; cancele os itens restantes um a um'; END IF;
  IF EXISTS (SELECT 1 FROM alm_request_items i WHERE i.request_id=_req AND public.alm_item_net(i.id)<>0) THEN RAISE EXCEPTION 'Há item baixado do estoque: desfaça o atendimento dele antes de cancelar'; END IF;
  UPDATE alm_requests SET cancelled=true,cancel_reason=trim(_reason) WHERE id=_req;
  UPDATE alm_request_items SET status='CANCELADO',cancel_reason=coalesce(cancel_reason,trim(_reason)),updated_at=now() WHERE request_id=_req AND status<>'CANCELADO';
  PERFORM public.alm_log(_req,null,'cancelada',null,jsonb_build_object('motivo',trim(_reason)));
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.alm_item_set(_id uuid, _p jsonb)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _it alm_request_items; _r alm_requests; _st text := _p->>'status'; _served numeric; _new uuid; _rest numeric;
  _cat uuid := nullif(_p->>'item_id','')::uuid;
BEGIN
  SELECT * INTO _it FROM alm_request_items WHERE id=_id FOR UPDATE;
  SELECT * INTO _r FROM alm_requests WHERE id=_it.request_id;
  IF _it.id IS NULL OR _r.cancelled THEN RAISE EXCEPTION 'Item indisponível'; END IF;
  IF _r.sent_at IS NULL THEN RAISE EXCEPTION 'Requisição ainda não enviada ao almoxarifado'; END IF;
  IF NOT public.alm_can_serve(_r.warehouse_id) THEN RAISE EXCEPTION 'Só o responsável do almoxarifado atende'; END IF;
  IF _it.purchase_item_id IS NOT NULL OR _it.status='SC GERADA' THEN RAISE EXCEPTION 'Item já está numa SC'; END IF;
  IF _st IS NULL AND _p ? 'budget' THEN RAISE EXCEPTION 'A verba é do requisitante e fica travada depois do envio'; END IF;
  IF _st='CANCELADO' THEN
    IF coalesce(trim(_p->>'reason'),'')='' THEN RAISE EXCEPTION 'Informe o motivo do cancelamento'; END IF;
    IF public.alm_item_net(_id)<>0 THEN RAISE EXCEPTION 'Item baixado do estoque: desfaça o atendimento antes de cancelar'; END IF;
    UPDATE alm_request_items SET status='CANCELADO',cancel_reason=trim(_p->>'reason'),updated_at=now() WHERE id=_id;
  ELSIF _st='COMPRAR' THEN
    IF public.alm_item_net(_id)<>0 THEN RAISE EXCEPTION 'Item já baixado do estoque'; END IF;
    UPDATE alm_request_items SET status='COMPRAR',served_qty=null,restock=false,cancel_reason=null,updated_at=now() WHERE id=_id;
  ELSIF _st='ALMOXARIFADO' THEN
    IF _it.status='ALMOXARIFADO' THEN RAISE EXCEPTION 'Item já atendido'; END IF;
    _served := coalesce((_p->>'served_qty')::numeric,_it.quantity);
    IF _served<=0 OR _served>_it.quantity THEN RAISE EXCEPTION 'Quantidade atendida inválida'; END IF;
    IF _served<_it.quantity THEN
      _rest := CASE WHEN _it.budget IS NULL THEN NULL ELSE round(_it.budget*(_it.quantity-_served)/_it.quantity,2) END;
      INSERT INTO alm_request_items(request_id,item_no,quantity,unit,description,notes,work_id,cc_code,photo_path,status,split_from,budget,item_id)
      VALUES (_it.request_id,(SELECT max(item_no)+1 FROM alm_request_items WHERE request_id=_it.request_id),_it.quantity-_served,_it.unit,_it.description,_it.notes,_it.work_id,_it.cc_code,_it.photo_path,'COMPRAR',_id,nullif(_rest,0),coalesce(_cat,_it.item_id)) RETURNING id INTO _new;
      PERFORM public.alm_log(_r.id,_new,'atendimento parcial: saldo a comprar',null,jsonb_build_object('quantidade',_it.quantity-_served,'verba',_rest));
      IF _it.budget IS NOT NULL THEN UPDATE alm_request_items SET budget=nullif(_it.budget-coalesce(_rest,0),0) WHERE id=_id; END IF;
    END IF;
    -- item_id no pedido: vale o que veio (vazio = sem baixa no estoque), para a tela e a baixa dizerem a mesma coisa.
    UPDATE alm_request_items SET status='ALMOXARIFADO',quantity=_served,served_qty=_served,restock=coalesce((_p->>'restock')::boolean,restock),
      item_id=CASE WHEN _p ? 'item_id' THEN _cat ELSE item_id END,cancel_reason=null,updated_at=now() WHERE id=_id RETURNING item_id INTO _cat;
    IF _cat IS NOT NULL THEN
      PERFORM public.alm_stock_apply(_r.warehouse_id,_cat,-_served,null,jsonb_build_object('kind','saida','origin','requisicao',
        'request_item_id',_id,'client_id',_r.client_id,'work_id',_it.work_id,'notes',_r.number));
    END IF;
  ELSIF _st IS NULL AND _p ? 'restock' THEN
    IF _it.status<>'ALMOXARIFADO' THEN RAISE EXCEPTION 'Repor estoque só para item atendido'; END IF;
    UPDATE alm_request_items SET restock=(_p->>'restock')::boolean,updated_at=now() WHERE id=_id;
  ELSE RAISE EXCEPTION 'Status inválido';
  END IF;
  PERFORM public.alm_log(_r.id,_id,coalesce(_st,'repor estoque'),to_jsonb(_it),to_jsonb((SELECT x FROM alm_request_items x WHERE id=_id)));
  IF _st IN ('ALMOXARIFADO','COMPRAR') THEN
    PERFORM public.notify_user(_r.requester_id,'almoxarifado','alm_atendida',_r.number||': item '||_it.item_no||' '||lower(_st),
      _it.description,'/almoxarifado/requisicoes?req='||_r.id,_r.id::text,'alm_request',_r.id,'alm_at:'||_id||':'||_st||':'||extract(epoch from now())::bigint);
  END IF;
END $function$;
--> statement-breakpoint
-- Desfazer o que o almoxarife fez no item: volta a REQUISIÇÃO ENVIADA, estorna a baixa do estoque e junta o saldo do atendimento parcial.
CREATE OR REPLACE FUNCTION public.alm_item_reopen(_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _it alm_request_items; _r alm_requests; _c alm_request_items; _m record; _q numeric; _b numeric;
BEGIN
  SELECT * INTO _it FROM alm_request_items WHERE id=_id FOR UPDATE;
  SELECT * INTO _r FROM alm_requests WHERE id=_it.request_id;
  IF _it.id IS NULL OR _r.cancelled OR _r.sent_at IS NULL THEN RAISE EXCEPTION 'Item indisponível'; END IF;
  IF NOT public.alm_can_serve(_r.warehouse_id) THEN RAISE EXCEPTION 'Só o responsável do almoxarifado desfaz o atendimento'; END IF;
  IF _it.purchase_item_id IS NOT NULL OR _it.status='SC GERADA' THEN RAISE EXCEPTION 'Item já está numa SC: não dá para desfazer'; END IF;
  IF _it.status='REQUISIÇÃO ENVIADA' THEN RETURN; END IF;
  _q := _it.quantity; _b := _it.budget;
  IF _it.status='ALMOXARIFADO' THEN
    FOR _c IN SELECT * FROM alm_request_items WHERE split_from=_id FOR UPDATE LOOP
      IF _c.purchase_item_id IS NOT NULL OR _c.status NOT IN ('COMPRAR','REQUISIÇÃO ENVIADA') OR EXISTS (SELECT 1 FROM alm_request_items WHERE split_from=_c.id) THEN
        RAISE EXCEPTION 'O saldo deste item (item %) já foi tratado: desfaça ele primeiro', _c.item_no; END IF;
      CONTINUE WHEN EXISTS (SELECT 1 FROM alm_movements WHERE request_item_id=_c.id);
      _q := _q + _c.quantity; _b := CASE WHEN _b IS NULL AND _c.budget IS NULL THEN NULL ELSE coalesce(_b,0)+coalesce(_c.budget,0) END;
      DELETE FROM alm_request_items WHERE id=_c.id;
    END LOOP;
    FOR _m IN SELECT warehouse_id, item_id, -sum(delta) AS qty FROM alm_movements WHERE request_item_id=_id AND purchase_item_id IS NULL GROUP BY 1,2 HAVING sum(delta)<0 LOOP
      PERFORM public.alm_stock_apply(_m.warehouse_id,_m.item_id,_m.qty,null,jsonb_build_object('kind','entrada','origin','requisicao',
        'request_item_id',_id,'client_id',_r.client_id,'work_id',_it.work_id,'notes',_r.number||' (atendimento desfeito)'));
    END LOOP;
  END IF;
  UPDATE alm_request_items SET status='REQUISIÇÃO ENVIADA',quantity=_q,budget=_b,served_qty=null,restock=false,cancel_reason=null,updated_at=now() WHERE id=_id;
  PERFORM public.alm_log(_r.id,_id,'desfeito',to_jsonb(_it),to_jsonb((SELECT x FROM alm_request_items x WHERE id=_id)));
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.alm_generate_sc(_req uuid, _note text DEFAULT NULL)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _r alm_requests; _wh alm_warehouses; _n int; _sc uuid; _it alm_request_items; _pi uuid; _k int := 0; _num text;
  _cfg purchase_approvers; _why text; _res text;
BEGIN
  SELECT * INTO _r FROM alm_requests WHERE id=_req FOR UPDATE;
  IF _r.id IS NULL OR _r.cancelled THEN RAISE EXCEPTION 'Requisição indisponível'; END IF;
  SELECT * INTO _wh FROM alm_warehouses WHERE id=_r.warehouse_id;
  IF _r.sent_at IS NULL THEN RAISE EXCEPTION 'Requisição ainda não enviada ao almoxarifado'; END IF;
  IF NOT public.alm_can_serve(_r.warehouse_id) THEN RAISE EXCEPTION 'Só o responsável do almoxarifado envia ao validador'; END IF;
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
    concat_ws(' · ','Gerada da '||_r.number,nullif(trim(_note),''),_r.notes),array_remove(_r.observer_ids,_r.requester_id),_r.justification)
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
    PERFORM public.alm_log(_req,null,'SC gerada e enviada à validação',null,jsonb_build_object('sc',_num,'itens',_k,'caminho','validacao','observacao',nullif(trim(_note),'')));
    PERFORM public.notify_user(_r.requester_id,'almoxarifado','alm_sc',_num||' gerada da '||_r.number||' e enviada à validação',
      'A SC foi enviada automaticamente ao validador; acompanhe em Solicitações','/compras/solicitacoes/'||_sc,_sc::text,'purchase_request',_sc,'alm_sc:'||_sc);
  ELSE
    PERFORM public.alm_log(_req,null,'SC gerada em rascunho',null,jsonb_build_object('sc',_num,'itens',_k,'caminho','rascunho','motivo',_why,'observacao',nullif(trim(_note),'')));
    PERFORM public.notify_user(_r.requester_id,'almoxarifado','alm_sc',_num||' gerada da '||_r.number||' — ficou em rascunho',
      'Falta: '||coalesce(_why,'revisar a SC')||'. Preencha e envie para validação','/compras/solicitacoes/'||_sc,_sc::text,'purchase_request',_sc,'alm_sc:'||_sc);
  END IF;
  RETURN _sc;
END $function$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.alm_notify_deadlines()
 RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select public.notify_user(x,'almoxarifado','alm_d1',r.number||' vence amanhã sem resposta',r.requester_name||' · '||w.name,
    '/almoxarifado/requisicoes?req='||r.id,r.id::text,'alm_request',r.id,'alm_d1:'||r.id||':'||x)
  from alm_requests r join alm_warehouses w on w.id=r.warehouse_id cross join lateral unnest(array[w.titular_id,w.substitute_id]) x
  where x is not null and not r.cancelled and r.sent_at is not null and r.warehouse_due<=current_date+1
    and exists(select 1 from alm_request_items i where i.request_id=r.id and i.status='REQUISIÇÃO ENVIADA') $function$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.alm_need_draft(uuid), public.alm_item_net(uuid) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.alm_is_server(), public.alm_request_send(uuid), public.alm_request_delete_draft(uuid), public.alm_item_reopen(uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.alm_is_server(), public.alm_request_send(uuid), public.alm_request_delete_draft(uuid), public.alm_item_reopen(uuid) TO authenticated, service_role;
--> statement-breakpoint
-- Pedido do usuário: desfazer o atendimento do item 1 da REQ-VITORIA BRASILINO-003 (sem baixa no estoque e sem SC).
WITH b AS (SELECT * FROM public.alm_request_items WHERE id='1ef4280d-2a46-4436-966f-8ba6eab03850' AND status='ALMOXARIFADO' AND purchase_item_id IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.alm_movements WHERE request_item_id='1ef4280d-2a46-4436-966f-8ba6eab03850')),
  u AS (UPDATE public.alm_request_items i SET status='REQUISIÇÃO ENVIADA',served_qty=null,restock=false,updated_at=now() FROM b WHERE i.id=b.id RETURNING i.*)
INSERT INTO public.alm_events(request_id,item_id,actor_id,action,before,after)
SELECT b.request_id,b.id,null,'desfeito',to_jsonb(b),to_jsonb(u) FROM b JOIN u ON u.id=b.id;
