-- 1) Ajustes de premiações: gravação só para quem acessa /fechamento
DROP POLICY IF EXISTS ca_insert ON public.closing_adjustments;
DROP POLICY IF EXISTS ca_update ON public.closing_adjustments;
DROP POLICY IF EXISTS ca_delete ON public.closing_adjustments;
CREATE POLICY ca_insert ON public.closing_adjustments FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.can_write()) AND (SELECT public.can_access_page_strict('/fechamento')));
CREATE POLICY ca_update ON public.closing_adjustments FOR UPDATE TO authenticated
  USING ((SELECT public.can_write()) AND (SELECT public.can_access_page_strict('/fechamento')))
  WITH CHECK ((SELECT public.can_write()) AND (SELECT public.can_access_page_strict('/fechamento')));
CREATE POLICY ca_delete ON public.closing_adjustments FOR DELETE TO authenticated
  USING ((SELECT public.can_write()) AND (SELECT public.can_access_page_strict('/fechamento')));

-- 2) Demissão: só o gatilho (SECURITY DEFINER) chama
REVOKE ALL ON FUNCTION public.collaborator_apply_termination(uuid, date) FROM PUBLIC, anon, authenticated;

-- 3) Gerar SC: sem acesso anônimo
REVOKE ALL ON FUNCTION public.alm_generate_sc(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.alm_generate_sc(uuid, text) TO authenticated, service_role;

-- 4) Nova requisição: cliente externo não cria; cliente precisa existir
CREATE OR REPLACE FUNCTION public.alm_request_create(_p jsonb, _items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _name text; _key text; _n int; _id uuid; _wh alm_warehouses; _i jsonb; _k int := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_user() OR public.is_cliente() THEN RAISE EXCEPTION 'Usuário sem acesso'; END IF;
  SELECT * INTO _wh FROM alm_warehouses WHERE id=nullif(_p->>'warehouse_id','')::uuid AND active;
  IF _wh.id IS NULL THEN RAISE EXCEPTION 'Escolha um almoxarifado ativo'; END IF;
  IF coalesce(_p->>'category','')='' OR coalesce(_p->>'nature','')='' OR coalesce(_p->>'priority','')='' OR nullif(_p->>'client_id','') IS NULL
     OR coalesce(trim(_p->>'justification'),'')='' OR coalesce(_p->>'delivery_kind','')='' THEN RAISE EXCEPTION 'Preencha os campos obrigatórios'; END IF;
  IF NOT EXISTS (SELECT 1 FROM clients WHERE id=(_p->>'client_id')::uuid) THEN RAISE EXCEPTION 'Cliente não encontrado'; END IF;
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
END $function$;
REVOKE ALL ON FUNCTION public.alm_request_create(jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.alm_request_create(jsonb, jsonb) TO authenticated, service_role;

-- 5) Caixa de ferramentas: permissão pelo almoxarifado onde a caixa está
CREATE OR REPLACE FUNCTION public.alm_toolbox_save(_p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _id uuid := nullif(_p->>'id','')::uuid; _wh uuid := nullif(_p->>'warehouse_id','')::uuid; _cur uuid;
BEGIN
  IF coalesce(trim(_p->>'name'),'') = '' OR nullif(_p->>'collaborator_id','') IS NULL OR _wh IS NULL THEN RAISE EXCEPTION 'Informe nome, funcionário e almoxarifado'; END IF;
  PERFORM public.alm_need_serve(_wh);
  PERFORM public.alm_check_work(nullif(_p->>'client_id','')::uuid, nullif(_p->>'work_id','')::uuid);
  IF _id IS NULL THEN
    INSERT INTO alm_toolboxes(name, collaborator_id, warehouse_id, client_id, work_id, notes, created_by)
    VALUES (trim(_p->>'name'), (_p->>'collaborator_id')::uuid, _wh, nullif(_p->>'client_id','')::uuid, nullif(_p->>'work_id','')::uuid, nullif(trim(_p->>'notes'),''), auth.uid()) RETURNING id INTO _id;
  ELSE
    SELECT warehouse_id INTO _cur FROM alm_toolboxes WHERE id = _id AND active FOR UPDATE;
    IF _cur IS NULL THEN RAISE EXCEPTION 'Caixa de ferramentas indisponível'; END IF;
    PERFORM public.alm_need_serve(_cur);
    UPDATE alm_toolboxes SET name = trim(_p->>'name'), collaborator_id = (_p->>'collaborator_id')::uuid, client_id = nullif(_p->>'client_id','')::uuid,
      work_id = nullif(_p->>'work_id','')::uuid, notes = nullif(trim(_p->>'notes'),'') WHERE id = _id AND active AND warehouse_id = _cur;
  END IF;
  RETURN _id;
END $function$;