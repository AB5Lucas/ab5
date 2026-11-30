
CREATE TABLE public.alm_warehouses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  kind text NOT NULL DEFAULT 'obra' CHECK (kind IN ('central','obra')),
  client_id uuid REFERENCES public.clients(id),
  cc_code text,
  titular_id uuid NOT NULL,
  substitute_id uuid,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.alm_access (
  user_id uuid PRIMARY KEY,
  can_edit boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.alm_req_seq (requester_key text PRIMARY KEY, last_number int NOT NULL DEFAULT 0);
CREATE TABLE public.alm_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number text NOT NULL UNIQUE,
  seq int NOT NULL,
  requester_id uuid NOT NULL,
  requester_name text NOT NULL,
  warehouse_id uuid NOT NULL REFERENCES public.alm_warehouses(id),
  category text NOT NULL, nature text NOT NULL, priority text NOT NULL,
  client_id uuid NOT NULL REFERENCES public.clients(id),
  delivery_kind text NOT NULL DEFAULT 'ab5', delivery_place text,
  warehouse_due date NOT NULL, items_due date NOT NULL,
  justification text NOT NULL, notes text,
  observer_ids uuid[] NOT NULL DEFAULT '{}',
  cancelled boolean NOT NULL DEFAULT false, cancel_reason text,
  purchase_request_ids uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.alm_request_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.alm_requests(id),
  item_no int NOT NULL,
  quantity numeric NOT NULL CHECK (quantity > 0),
  unit text NOT NULL, description text NOT NULL, notes text,
  work_id uuid REFERENCES public.works(id), cc_code text, photo_path text,
  status text NOT NULL DEFAULT 'REQUISIÇÃO ENVIADA' CHECK (status IN ('REQUISIÇÃO ENVIADA','ALMOXARIFADO','COMPRAR','CANCELADO','SC GERADA')),
  served_qty numeric, restock boolean NOT NULL DEFAULT false, cancel_reason text,
  split_from uuid, purchase_item_id uuid REFERENCES public.purchase_request_items(id),
  updated_at timestamptz NOT NULL DEFAULT now(), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.alm_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.alm_requests(id),
  item_id uuid, actor_id uuid, action text NOT NULL,
  before jsonb, after jsonb, at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.alm_request_items(request_id);
CREATE INDEX ON public.alm_events(request_id);

GRANT SELECT ON public.alm_warehouses, public.alm_access, public.alm_requests, public.alm_request_items, public.alm_events TO authenticated;
GRANT ALL ON public.alm_warehouses, public.alm_access, public.alm_requests, public.alm_request_items, public.alm_events, public.alm_req_seq TO service_role;
ALTER TABLE public.alm_warehouses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alm_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alm_req_seq ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alm_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alm_request_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alm_events ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.alm_is_manager() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  select public.is_active_user() and (public.has_role(auth.uid(),'admin')
    or auth.uid() in ('cfd87887-421e-48f6-871c-a229e8634700'::uuid,'01d11e92-6fa0-4a73-acd8-9561d98de54e'::uuid)) $$;
CREATE FUNCTION public.alm_general(_edit boolean) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  select public.alm_is_manager() or (public.is_active_user() and exists(select 1 from alm_access where user_id=auth.uid() and (can_edit or not _edit))) $$;
CREATE FUNCTION public.alm_is_resp(_wh uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  select public.is_active_user() and exists(select 1 from alm_warehouses where id=_wh and auth.uid() in (titular_id, substitute_id)) $$;
CREATE FUNCTION public.alm_can_serve(_wh uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  select public.alm_is_resp(_wh) or public.alm_general(true) $$;
CREATE FUNCTION public.alm_req_visible(_req uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  select public.is_active_user() and exists(select 1 from alm_requests r where r.id=_req and (
    r.requester_id=auth.uid() or auth.uid()=any(r.observer_ids) or public.alm_is_resp(r.warehouse_id) or public.alm_general(false))) $$;
REVOKE EXECUTE ON FUNCTION public.alm_is_manager(), public.alm_general(boolean), public.alm_is_resp(uuid), public.alm_can_serve(uuid), public.alm_req_visible(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.alm_is_manager(), public.alm_general(boolean), public.alm_is_resp(uuid), public.alm_can_serve(uuid), public.alm_req_visible(uuid) TO authenticated;

-- nomes ativos podem ser escolhidos por qualquer usuário ativo (sem estoque nesta fase)
CREATE POLICY alm_wh_read ON public.alm_warehouses FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY alm_access_read ON public.alm_access FOR SELECT TO authenticated USING (user_id=auth.uid() or public.alm_is_manager());
CREATE POLICY alm_req_read ON public.alm_requests FOR SELECT TO authenticated USING (public.alm_req_visible(id));
CREATE POLICY alm_item_read ON public.alm_request_items FOR SELECT TO authenticated USING (public.alm_req_visible(request_id));
CREATE POLICY alm_ev_read ON public.alm_events FOR SELECT TO authenticated USING (public.alm_req_visible(request_id));

CREATE FUNCTION public.alm_log(_req uuid, _item uuid, _action text, _before jsonb, _after jsonb) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
  insert into alm_events(request_id,item_id,actor_id,action,before,after) values (_req,_item,auth.uid(),_action,_before,_after) $$;
REVOKE EXECUTE ON FUNCTION public.alm_log(uuid,uuid,text,jsonb,jsonb) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.alm_warehouse_save(_p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _id uuid := nullif(_p->>'id','')::uuid;
BEGIN
  IF NOT public.alm_is_manager() THEN RAISE EXCEPTION 'Só a gestão do Almoxarifado edita os responsáveis'; END IF;
  IF coalesce(trim(_p->>'name'),'')='' OR nullif(_p->>'titular_id','') IS NULL THEN RAISE EXCEPTION 'Preencha almoxarifado e titular'; END IF;
  IF _p->>'kind'='obra' AND nullif(_p->>'client_id','') IS NULL THEN RAISE EXCEPTION 'Almoxarifado de obra precisa de cliente'; END IF;
  IF _id IS NULL THEN
    INSERT INTO alm_warehouses(name,kind,client_id,cc_code,titular_id,substitute_id,active)
    VALUES (trim(_p->>'name'),_p->>'kind',nullif(_p->>'client_id','')::uuid,nullif(trim(_p->>'cc_code'),''),(_p->>'titular_id')::uuid,nullif(_p->>'substitute_id','')::uuid,coalesce((_p->>'active')::boolean,true)) RETURNING id INTO _id;
  ELSE
    UPDATE alm_warehouses SET name=trim(_p->>'name'),kind=_p->>'kind',client_id=nullif(_p->>'client_id','')::uuid,cc_code=nullif(trim(_p->>'cc_code'),''),
      titular_id=(_p->>'titular_id')::uuid,substitute_id=nullif(_p->>'substitute_id','')::uuid,active=coalesce((_p->>'active')::boolean,true),updated_at=now() WHERE id=_id;
  END IF;
  RETURN _id;
END $$;

CREATE FUNCTION public.alm_access_set(_user uuid, _level text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.alm_is_manager() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  IF _level IS NULL OR _level='' THEN DELETE FROM alm_access WHERE user_id=_user;
  ELSE INSERT INTO alm_access(user_id,can_edit) VALUES (_user,_level='edit') ON CONFLICT (user_id) DO UPDATE SET can_edit=excluded.can_edit, updated_at=now(); END IF;
END $$;

CREATE FUNCTION public.alm_item_insert(_req uuid, _no int, _i jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _id uuid;
BEGIN
  IF coalesce(trim(_i->>'description'),'')='' OR coalesce((_i->>'quantity')::numeric,0)<=0 OR coalesce(trim(_i->>'unit'),'')='' THEN RAISE EXCEPTION 'Item % incompleto (quantidade, unidade e descrição)', _no; END IF;
  INSERT INTO alm_request_items(request_id,item_no,quantity,unit,description,notes,work_id,cc_code,photo_path)
  VALUES (_req,_no,(_i->>'quantity')::numeric,trim(_i->>'unit'),trim(_i->>'description'),nullif(trim(_i->>'notes'),''),nullif(_i->>'work_id','')::uuid,nullif(trim(_i->>'cc_code'),''),nullif(_i->>'photo_path',''))
  RETURNING id INTO _id;
  RETURN _id;
END $$;
REVOKE EXECUTE ON FUNCTION public.alm_item_insert(uuid,int,jsonb) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.alm_request_create(_p jsonb, _items jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _name text; _key text; _n int; _id uuid; _wh alm_warehouses; _i jsonb; _k int := 0;
BEGIN
  IF NOT public.is_active_user() THEN RAISE EXCEPTION 'Usuário sem acesso'; END IF;
  SELECT * INTO _wh FROM alm_warehouses WHERE id=nullif(_p->>'warehouse_id','')::uuid AND active;
  IF _wh.id IS NULL THEN RAISE EXCEPTION 'Escolha um almoxarifado ativo'; END IF;
  IF coalesce(_p->>'category','')='' OR coalesce(_p->>'nature','')='' OR coalesce(_p->>'priority','')='' OR nullif(_p->>'client_id','') IS NULL
     OR coalesce(trim(_p->>'justification'),'')='' OR coalesce(_p->>'delivery_kind','')='' THEN RAISE EXCEPTION 'Preencha os campos obrigatórios'; END IF;
  IF (_p->>'warehouse_due')::date < current_date THEN RAISE EXCEPTION 'O prazo do almoxarifado não pode ser antes de hoje'; END IF;
  IF (_p->>'items_due')::date < (_p->>'warehouse_due')::date THEN RAISE EXCEPTION 'O prazo dos itens não pode ser antes do prazo do almoxarifado'; END IF;
  IF jsonb_array_length(coalesce(_items,'[]'))=0 THEN RAISE EXCEPTION 'Inclua ao menos um item'; END IF;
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
  FOR _i IN SELECT * FROM jsonb_array_elements(_items) LOOP _k:=_k+1; PERFORM public.alm_item_insert(_id,_k,_i); END LOOP;
  PERFORM public.alm_log(_id,null,'criada',null,jsonb_build_object('itens',_k));
  PERFORM public.notify_user(x,'almoxarifado','alm_nova','Nova requisição '||(SELECT number FROM alm_requests WHERE id=_id),
    _key||' · '||_wh.name||' · prazo '||to_char((_p->>'warehouse_due')::date,'DD/MM'),'/almoxarifado/requisicoes?req='||_id,_id::text,'alm_request',_id,'alm_nova:'||_id||':'||x)
    FROM unnest(ARRAY[_wh.titular_id,_wh.substitute_id]) x WHERE x IS NOT NULL;
  RETURN _id;
END $$;

CREATE FUNCTION public.alm_item_add(_req uuid, _i jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _r alm_requests; _id uuid;
BEGIN
  SELECT * INTO _r FROM alm_requests WHERE id=_req FOR UPDATE;
  IF _r.id IS NULL OR _r.cancelled THEN RAISE EXCEPTION 'Requisição indisponível'; END IF;
  IF NOT (_r.requester_id=auth.uid() OR public.alm_can_serve(_r.warehouse_id)) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  _id := public.alm_item_insert(_req,(SELECT coalesce(max(item_no),0)+1 FROM alm_request_items WHERE request_id=_req),_i);
  PERFORM public.alm_log(_req,_id,'item incluído',null,to_jsonb((SELECT x FROM alm_request_items x WHERE id=_id)));
  RETURN _id;
END $$;

-- atendimento: status ALMOXARIFADO (com qtd atendida; parcial divide a linha), COMPRAR, CANCELADO (motivo); repor estoque
CREATE FUNCTION public.alm_item_set(_id uuid, _p jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _it alm_request_items; _r alm_requests; _st text := _p->>'status'; _served numeric; _new uuid; _serve boolean;
BEGIN
  SELECT * INTO _it FROM alm_request_items WHERE id=_id FOR UPDATE;
  SELECT * INTO _r FROM alm_requests WHERE id=_it.request_id;
  IF _it.id IS NULL OR _r.cancelled THEN RAISE EXCEPTION 'Item indisponível'; END IF;
  _serve := public.alm_can_serve(_r.warehouse_id);
  IF _it.purchase_item_id IS NOT NULL OR _it.status IN ('SC GERADA') THEN RAISE EXCEPTION 'Item já está numa SC'; END IF;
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
        INSERT INTO alm_request_items(request_id,item_no,quantity,unit,description,notes,work_id,cc_code,photo_path,status,split_from)
        VALUES (_it.request_id,(SELECT max(item_no)+1 FROM alm_request_items WHERE request_id=_it.request_id),_it.quantity-_served,_it.unit,_it.description,_it.notes,_it.work_id,_it.cc_code,_it.photo_path,'COMPRAR',_id) RETURNING id INTO _new;
        PERFORM public.alm_log(_r.id,_new,'atendimento parcial: saldo a comprar',null,jsonb_build_object('quantidade',_it.quantity-_served));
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
END $$;

CREATE FUNCTION public.alm_request_cancel(_req uuid, _reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _r alm_requests;
BEGIN
  SELECT * INTO _r FROM alm_requests WHERE id=_req FOR UPDATE;
  IF NOT (_r.requester_id=auth.uid() OR public.alm_can_serve(_r.warehouse_id)) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  IF coalesce(trim(_reason),'')='' THEN RAISE EXCEPTION 'Informe o motivo'; END IF;
  IF exists(SELECT 1 FROM alm_request_items WHERE request_id=_req AND purchase_item_id IS NOT NULL) THEN RAISE EXCEPTION 'Requisição já gerou SC; cancele os itens restantes um a um'; END IF;
  UPDATE alm_requests SET cancelled=true,cancel_reason=trim(_reason) WHERE id=_req;
  UPDATE alm_request_items SET status='CANCELADO',cancel_reason=coalesce(cancel_reason,trim(_reason)),updated_at=now() WHERE request_id=_req AND status<>'CANCELADO';
  PERFORM public.alm_log(_req,null,'cancelada',null,jsonb_build_object('motivo',trim(_reason)));
END $$;

-- gera SC (rascunho do requisitante) com itens COMPRAR e reposições ainda sem SC
CREATE FUNCTION public.alm_generate_sc(_req uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _r alm_requests; _wh alm_warehouses; _n int; _sc uuid; _it alm_request_items; _pi uuid; _k int := 0; _num text;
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
  PERFORM public.alm_log(_req,null,'SC gerada',null,jsonb_build_object('sc',_num,'itens',_k));
  PERFORM public.notify_user(_r.requester_id,'almoxarifado','alm_sc',_num||' gerada da '||_r.number,
    'Preencha a verba dos itens e envie para validação','/compras/solicitacoes/'||_sc,_sc::text,'purchase_request',_sc,'alm_sc:'||_sc);
  RETURN _sc;
END $$;

CREATE FUNCTION public.alm_notify_deadlines() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
  select public.notify_user(x,'almoxarifado','alm_d1',r.number||' vence amanhã sem resposta',r.requester_name||' · '||w.name,
    '/almoxarifado/requisicoes?req='||r.id,r.id::text,'alm_request',r.id,'alm_d1:'||r.id||':'||x)
  from alm_requests r join alm_warehouses w on w.id=r.warehouse_id cross join lateral unnest(array[w.titular_id,w.substitute_id]) x
  where x is not null and not r.cancelled and r.warehouse_due<=current_date+1
    and exists(select 1 from alm_request_items i where i.request_id=r.id and i.status='REQUISIÇÃO ENVIADA') $$;
REVOKE EXECUTE ON FUNCTION public.alm_notify_deadlines() FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.alm_warehouse_save(jsonb), public.alm_access_set(uuid,text), public.alm_request_create(jsonb,jsonb), public.alm_item_add(uuid,jsonb),
  public.alm_item_set(uuid,jsonb), public.alm_request_cancel(uuid,text), public.alm_generate_sc(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.alm_warehouse_save(jsonb), public.alm_access_set(uuid,text), public.alm_request_create(jsonb,jsonb), public.alm_item_add(uuid,jsonb),
  public.alm_item_set(uuid,jsonb), public.alm_request_cancel(uuid,text), public.alm_generate_sc(uuid) TO authenticated;

SELECT cron.schedule('alm-d1-notifications','0 11 * * *','select public.alm_notify_deadlines()');

INSERT INTO public.alm_warehouses(name,kind,client_id,cc_code,titular_id) VALUES
  ('CD','central',null,null,'1e516051-19f2-40f0-8ac7-7dd4c90ead4e'),
  ('Indústria','obra','b6516c63-cbf7-4ff3-90c5-8a118e4fac32','1001999','1e516051-19f2-40f0-8ac7-7dd4c90ead4e'),
  ('MARS MM','obra','2bdaa336-23f9-473c-93bb-c3188c134545','2004999','09c31f34-ac4b-4967-8108-f36f66dad2b7'),
  ('Três Corações','obra','bee68a74-72d2-4b35-93ec-91bb695f819e','2117999','64ef9fbc-5110-4306-bf48-19df5aafeaee');
