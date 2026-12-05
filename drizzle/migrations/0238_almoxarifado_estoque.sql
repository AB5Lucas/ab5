-- Almoxarifado fase 2: estoque por almoxarifado (central e de obra) com custo médio ponderado por item, localização
-- (rua/estante/nível, base do modelo 3D), movimentações com cliente/serviço (custo por cliente), recebimento das
-- compras geradas pelas requisições, baixa no atendimento da requisição e na entrega de EPI, manutenção,
-- perdas atreladas ao funcionário e caixas de ferramentas. Saldo só muda pelas funções (nunca negativo).

ALTER TABLE public.alm_items
  ADD COLUMN kind text NOT NULL DEFAULT 'consumo' CHECK (kind IN ('consumo','ferramenta','equipamento','epi')),
  ADD COLUMN avg_cost numeric NOT NULL DEFAULT 0,
  ADD COLUMN last_cost numeric,
  ADD COLUMN min_qty numeric;
UPDATE public.alm_items SET kind = 'epi' WHERE is_epi;
ALTER TABLE public.alm_request_items ADD COLUMN item_id uuid REFERENCES public.alm_items(id);

CREATE TABLE public.alm_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id uuid NOT NULL REFERENCES public.alm_warehouses(id),
  aisle text NOT NULL,
  bay int NOT NULL CHECK (bay > 0),
  level int NOT NULL CHECK (level > 0),
  code text GENERATED ALWAYS AS (aisle || '-' || lpad(bay::text, 2, '0') || '-' || level::text) STORED,
  UNIQUE (warehouse_id, aisle, bay, level)
);

CREATE TABLE public.alm_stock (
  warehouse_id uuid NOT NULL REFERENCES public.alm_warehouses(id),
  item_id uuid NOT NULL REFERENCES public.alm_items(id),
  qty numeric NOT NULL DEFAULT 0 CHECK (qty >= 0),
  min_qty numeric,
  location_id uuid REFERENCES public.alm_locations(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (warehouse_id, item_id)
);

CREATE TABLE public.alm_toolboxes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  collaborator_id uuid NOT NULL REFERENCES public.collaborators(id),
  warehouse_id uuid NOT NULL REFERENCES public.alm_warehouses(id),
  client_id uuid REFERENCES public.clients(id),
  work_id uuid REFERENCES public.works(id),
  notes text,
  active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);
CREATE TABLE public.alm_toolbox_items (
  toolbox_id uuid NOT NULL REFERENCES public.alm_toolboxes(id),
  item_id uuid NOT NULL REFERENCES public.alm_items(id),
  qty numeric NOT NULL DEFAULT 0 CHECK (qty >= 0),
  PRIMARY KEY (toolbox_id, item_id)
);

CREATE TABLE public.alm_maintenance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id uuid NOT NULL REFERENCES public.alm_warehouses(id),
  item_id uuid NOT NULL REFERENCES public.alm_items(id),
  qty numeric NOT NULL CHECK (qty > 0),
  reason text NOT NULL,
  supplier text,
  expected_at date,
  collaborator_id uuid REFERENCES public.collaborators(id),
  status text NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','retornada')),
  returned_qty numeric,
  scrapped_qty numeric,
  repair_cost numeric,
  returned_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.alm_losses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL REFERENCES public.alm_items(id),
  qty numeric NOT NULL CHECK (qty > 0),
  kind text NOT NULL CHECK (kind IN ('perda','quebra','furto','descarte')),
  collaborator_id uuid REFERENCES public.collaborators(id),
  warehouse_id uuid REFERENCES public.alm_warehouses(id),
  toolbox_id uuid REFERENCES public.alm_toolboxes(id),
  maintenance_id uuid REFERENCES public.alm_maintenance(id),
  client_id uuid REFERENCES public.clients(id),
  work_id uuid REFERENCES public.works(id),
  unit_cost numeric NOT NULL,
  total numeric NOT NULL,
  occurred_on date NOT NULL DEFAULT current_date,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.alm_losses(collaborator_id);

CREATE TABLE public.alm_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  at timestamptz NOT NULL DEFAULT now(),
  warehouse_id uuid NOT NULL REFERENCES public.alm_warehouses(id),
  item_id uuid NOT NULL REFERENCES public.alm_items(id),
  kind text NOT NULL,
  origin text NOT NULL,
  delta numeric NOT NULL,
  unit_cost numeric NOT NULL,
  total numeric NOT NULL,
  balance_after numeric NOT NULL,
  client_id uuid REFERENCES public.clients(id),
  work_id uuid REFERENCES public.works(id),
  collaborator_id uuid REFERENCES public.collaborators(id),
  request_item_id uuid REFERENCES public.alm_request_items(id),
  purchase_item_id uuid REFERENCES public.purchase_request_items(id),
  epi_delivery_id uuid REFERENCES public.epi_deliveries(id),
  toolbox_id uuid REFERENCES public.alm_toolboxes(id),
  maintenance_id uuid REFERENCES public.alm_maintenance(id),
  loss_id uuid REFERENCES public.alm_losses(id),
  transfer_id uuid,
  doc text,
  notes text,
  actor_id uuid
);
CREATE INDEX ON public.alm_movements(item_id);
CREATE INDEX ON public.alm_movements(warehouse_id, at);
CREATE INDEX ON public.alm_movements(purchase_item_id);

-- Leitura: quem opera o almoxarifado (gestão, acesso geral, responsáveis, liberados em Acessos).
CREATE FUNCTION public.alm_stock_reader() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  select public.alm_general(false) or public.epi_can_operate() $$;
REVOKE EXECUTE ON FUNCTION public.alm_stock_reader() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.alm_stock_reader() TO authenticated;

ALTER TABLE public.alm_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alm_stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alm_toolboxes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alm_toolbox_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alm_maintenance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alm_losses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alm_movements ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.alm_locations, public.alm_stock, public.alm_toolboxes, public.alm_toolbox_items, public.alm_maintenance, public.alm_losses, public.alm_movements TO authenticated;
GRANT ALL ON public.alm_locations, public.alm_stock, public.alm_toolboxes, public.alm_toolbox_items, public.alm_maintenance, public.alm_losses, public.alm_movements TO service_role;
CREATE POLICY alm_locations_read ON public.alm_locations FOR SELECT TO authenticated USING (public.alm_stock_reader());
CREATE POLICY alm_stock_read ON public.alm_stock FOR SELECT TO authenticated USING (public.alm_stock_reader());
CREATE POLICY alm_toolboxes_read ON public.alm_toolboxes FOR SELECT TO authenticated USING (public.alm_stock_reader());
CREATE POLICY alm_toolbox_items_read ON public.alm_toolbox_items FOR SELECT TO authenticated USING (public.alm_stock_reader());
CREATE POLICY alm_maintenance_read ON public.alm_maintenance FOR SELECT TO authenticated USING (public.alm_stock_reader());
CREATE POLICY alm_losses_read ON public.alm_losses FOR SELECT TO authenticated USING (public.alm_stock_reader());
CREATE POLICY alm_movements_read ON public.alm_movements FOR SELECT TO authenticated USING (public.alm_stock_reader());

CREATE FUNCTION public.alm_movements_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Movimentações de estoque não podem ser alteradas nem apagadas'; END $$;
CREATE TRIGGER alm_movements_guard BEFORE UPDATE OR DELETE ON public.alm_movements FOR EACH ROW EXECUTE FUNCTION public.alm_movements_guard();
CREATE TRIGGER alm_losses_guard BEFORE UPDATE OR DELETE ON public.alm_losses FOR EACH ROW EXECUTE FUNCTION public.alm_movements_guard();

-- Núcleo: aplica a variação no saldo, recalcula o custo médio nas entradas com custo e registra a movimentação.
CREATE FUNCTION public.alm_stock_apply(_wh uuid, _item uuid, _delta numeric, _unit_cost numeric, _m jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _it alm_items; _s alm_stock; _tot numeric; _cost numeric; _id uuid; _whn text;
BEGIN
  IF coalesce(_delta,0) = 0 THEN RAISE EXCEPTION 'Quantidade deve ser diferente de zero'; END IF;
  IF _unit_cost IS NOT NULL AND _unit_cost < 0 THEN RAISE EXCEPTION 'Custo não pode ser negativo'; END IF;
  SELECT * INTO _it FROM alm_items WHERE id = _item FOR UPDATE;
  IF _it.id IS NULL THEN RAISE EXCEPTION 'Item não encontrado'; END IF;
  INSERT INTO alm_stock(warehouse_id, item_id) VALUES (_wh, _item) ON CONFLICT DO NOTHING;
  SELECT * INTO _s FROM alm_stock WHERE warehouse_id = _wh AND item_id = _item FOR UPDATE;
  IF _s.qty + _delta < 0 THEN
    SELECT name INTO _whn FROM alm_warehouses WHERE id = _wh;
    RAISE EXCEPTION 'Saldo insuficiente de % no almoxarifado %: há %', _it.name, _whn, trim(to_char(_s.qty, 'FM999G999G990D###'));
  END IF;
  _cost := coalesce(_unit_cost, _it.avg_cost);
  IF _delta > 0 AND _unit_cost IS NOT NULL THEN
    SELECT coalesce(sum(qty), 0) INTO _tot FROM alm_stock WHERE item_id = _item;
    UPDATE alm_items SET avg_cost = CASE WHEN _tot + _delta > 0 THEN round((_tot * avg_cost + _delta * _unit_cost) / (_tot + _delta), 4) ELSE _unit_cost END,
      last_cost = _unit_cost, updated_at = now() WHERE id = _item;
  END IF;
  UPDATE alm_stock SET qty = qty + _delta, updated_at = now() WHERE warehouse_id = _wh AND item_id = _item;
  INSERT INTO alm_movements(warehouse_id, item_id, kind, origin, delta, unit_cost, total, balance_after, client_id, work_id, collaborator_id,
    request_item_id, purchase_item_id, epi_delivery_id, toolbox_id, maintenance_id, loss_id, transfer_id, doc, notes, actor_id)
  VALUES (_wh, _item, coalesce(_m->>'kind', CASE WHEN _delta > 0 THEN 'entrada' ELSE 'saida' END), coalesce(_m->>'origin', 'manual'),
    _delta, round(_cost, 4), round(abs(_delta) * _cost, 2), _s.qty + _delta,
    nullif(_m->>'client_id','')::uuid, nullif(_m->>'work_id','')::uuid, nullif(_m->>'collaborator_id','')::uuid,
    nullif(_m->>'request_item_id','')::uuid, nullif(_m->>'purchase_item_id','')::uuid, nullif(_m->>'epi_delivery_id','')::uuid,
    nullif(_m->>'toolbox_id','')::uuid, nullif(_m->>'maintenance_id','')::uuid, nullif(_m->>'loss_id','')::uuid, nullif(_m->>'transfer_id','')::uuid,
    nullif(trim(_m->>'doc'),''), nullif(trim(_m->>'notes'),''), auth.uid())
  RETURNING id INTO _id;
  RETURN _id;
END $$;
REVOKE EXECUTE ON FUNCTION public.alm_stock_apply(uuid, uuid, numeric, numeric, jsonb) FROM PUBLIC, anon, authenticated;

/** Serviço precisa ser do cliente informado. */
CREATE FUNCTION public.alm_check_work(_client uuid, _work uuid) RETURNS void LANGUAGE plpgsql STABLE SET search_path=public AS $$
BEGIN
  IF _work IS NOT NULL AND _client IS NOT NULL AND EXISTS (SELECT 1 FROM works WHERE id = _work AND client_id IS NOT NULL AND client_id <> _client) THEN
    RAISE EXCEPTION 'O serviço escolhido não é deste cliente';
  END IF;
END $$;

CREATE FUNCTION public.alm_need_serve(_wh uuid) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.alm_can_serve(_wh) THEN
    RAISE EXCEPTION 'Só o responsável deste almoxarifado ou a gestão movimenta o estoque';
  END IF;
END $$;

-- Entrada avulsa (nota fiscal, doação, saldo inicial): custo unitário obrigatório.
CREATE FUNCTION public.alm_stock_in(_wh uuid, _item uuid, _qty numeric, _unit_cost numeric, _p jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  PERFORM public.alm_need_serve(_wh);
  IF coalesce(_qty,0) <= 0 THEN RAISE EXCEPTION 'Informe a quantidade'; END IF;
  IF _unit_cost IS NULL THEN RAISE EXCEPTION 'Informe o custo unitário'; END IF;
  RETURN public.alm_stock_apply(_wh, _item, _qty, _unit_cost, coalesce(_p,'{}') || jsonb_build_object('kind','entrada','origin',coalesce(nullif(_p->>'origin',''),'manual')));
END $$;

-- Saída avulsa (consumo): cliente/serviço para o custo.
CREATE FUNCTION public.alm_stock_out(_wh uuid, _item uuid, _qty numeric, _p jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  PERFORM public.alm_need_serve(_wh);
  IF coalesce(_qty,0) <= 0 THEN RAISE EXCEPTION 'Informe a quantidade'; END IF;
  IF nullif(_p->>'client_id','') IS NULL THEN RAISE EXCEPTION 'Informe o cliente (custo)'; END IF;
  PERFORM public.alm_check_work(nullif(_p->>'client_id','')::uuid, nullif(_p->>'work_id','')::uuid);
  RETURN public.alm_stock_apply(_wh, _item, -_qty, null, coalesce(_p,'{}') || jsonb_build_object('kind','saida','origin','manual'));
END $$;

CREATE FUNCTION public.alm_stock_transfer(_from uuid, _to uuid, _item uuid, _qty numeric, _p jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _t uuid := gen_random_uuid(); _m jsonb;
BEGIN
  PERFORM public.alm_need_serve(_from);
  IF _from = _to THEN RAISE EXCEPTION 'Escolha outro almoxarifado de destino'; END IF;
  IF NOT EXISTS (SELECT 1 FROM alm_warehouses WHERE id = _to AND active) THEN RAISE EXCEPTION 'Destino inativo'; END IF;
  IF coalesce(_qty,0) <= 0 THEN RAISE EXCEPTION 'Informe a quantidade'; END IF;
  _m := coalesce(_p,'{}') || jsonb_build_object('origin','transferencia','transfer_id',_t);
  PERFORM public.alm_stock_apply(_from, _item, -_qty, null, _m || jsonb_build_object('kind','transf_saida'));
  PERFORM public.alm_stock_apply(_to, _item, _qty, null, _m || jsonb_build_object('kind','transf_entrada'));
  RETURN _t;
END $$;

-- Inventário: informa a contagem; a diferença vira ajuste ao custo médio.
CREATE FUNCTION public.alm_stock_count(_wh uuid, _item uuid, _counted numeric, _p jsonb) RETURNS numeric
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _cur numeric; _d numeric;
BEGIN
  PERFORM public.alm_need_serve(_wh);
  IF _counted IS NULL OR _counted < 0 THEN RAISE EXCEPTION 'Contagem inválida'; END IF;
  SELECT coalesce((SELECT qty FROM alm_stock WHERE warehouse_id = _wh AND item_id = _item), 0) INTO _cur;
  _d := _counted - _cur;
  IF _d <> 0 THEN PERFORM public.alm_stock_apply(_wh, _item, _d, null, coalesce(_p,'{}') || jsonb_build_object('kind','ajuste','origin','inventario')); END IF;
  RETURN _d;
END $$;

CREATE FUNCTION public.alm_stock_config(_wh uuid, _item uuid, _p jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _loc uuid := nullif(_p->>'location_id','')::uuid;
BEGIN
  PERFORM public.alm_need_serve(_wh);
  IF _loc IS NOT NULL AND NOT EXISTS (SELECT 1 FROM alm_locations WHERE id = _loc AND warehouse_id = _wh) THEN RAISE EXCEPTION 'Localização de outro almoxarifado'; END IF;
  INSERT INTO alm_stock(warehouse_id, item_id, min_qty, location_id) VALUES (_wh, _item, nullif(_p->>'min_qty','')::numeric, _loc)
  ON CONFLICT (warehouse_id, item_id) DO UPDATE SET min_qty = excluded.min_qty, location_id = excluded.location_id, updated_at = now();
END $$;

-- Estrutura física (ruas A.., estantes 1.., níveis 1..) para localização e modelo 3D.
CREATE FUNCTION public.alm_locations_generate(_wh uuid, _aisles int, _bays int, _levels int) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _n int;
BEGIN
  PERFORM public.alm_need_serve(_wh);
  IF _aisles NOT BETWEEN 1 AND 26 OR _bays NOT BETWEEN 1 AND 60 OR _levels NOT BETWEEN 1 AND 10 THEN RAISE EXCEPTION 'Use 1–26 ruas, 1–60 estantes e 1–10 níveis'; END IF;
  INSERT INTO alm_locations(warehouse_id, aisle, bay, level)
  SELECT _wh, chr(64 + a), b, l FROM generate_series(1,_aisles) a, generate_series(1,_bays) b, generate_series(1,_levels) l
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END $$;

-- Saldo inicial por planilha: item (código ou nome), quantidade, custo, mínimo e localização (A-01-2).
CREATE FUNCTION public.alm_stock_import(_wh uuid, _rows jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _r jsonb; _item uuid; _loc uuid; _ok int := 0; _missing text[] := '{}'; _q numeric;
BEGIN
  PERFORM public.alm_need_serve(_wh);
  FOR _r IN SELECT * FROM jsonb_array_elements(coalesce(_rows,'[]')) LOOP
    _item := NULL; _loc := NULL;
    IF coalesce(trim(_r->>'code'),'') <> '' THEN SELECT id INTO _item FROM alm_items WHERE code = trim(_r->>'code'); END IF;
    IF _item IS NULL AND coalesce(trim(_r->>'name'),'') <> '' THEN SELECT id INTO _item FROM alm_items WHERE lower(name) = lower(trim(_r->>'name')) ORDER BY active DESC LIMIT 1; END IF;
    IF _item IS NULL THEN _missing := _missing || coalesce(nullif(trim(_r->>'code'),''), trim(_r->>'name')); CONTINUE; END IF;
    IF coalesce(trim(_r->>'location'),'') <> '' THEN SELECT id INTO _loc FROM alm_locations WHERE warehouse_id = _wh AND code = upper(trim(_r->>'location')); END IF;
    IF _loc IS NOT NULL OR nullif(_r->>'min_qty','') IS NOT NULL THEN
      INSERT INTO alm_stock(warehouse_id, item_id, min_qty, location_id) VALUES (_wh, _item, nullif(_r->>'min_qty','')::numeric, _loc)
      ON CONFLICT (warehouse_id, item_id) DO UPDATE SET min_qty = coalesce(excluded.min_qty, alm_stock.min_qty), location_id = coalesce(excluded.location_id, alm_stock.location_id);
    END IF;
    _q := coalesce(nullif(_r->>'qty','')::numeric, 0);
    IF _q > 0 THEN PERFORM public.alm_stock_apply(_wh, _item, _q, coalesce(nullif(_r->>'unit_cost','')::numeric, 0), jsonb_build_object('kind','entrada','origin','importacao','notes','Saldo inicial (planilha)')); END IF;
    _ok := _ok + 1;
  END LOOP;
  RETURN jsonb_build_object('ok', _ok, 'missing', to_jsonb(_missing));
END $$;

-- Compras geradas pelas requisições aguardando recebimento (o que já entrou = soma das entradas daquele item da SC).
CREATE FUNCTION public.alm_receipts_pending() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  select coalesce(jsonb_agg(x order by x->>'request_number'), '[]') from (
    select jsonb_build_object('purchase_item_id', pi.id, 'sc_number', pr.number, 'sc_status', pi.status, 'description', pi.description, 'unit', pi.unit,
      'quantity', pi.quantity, 'received', coalesce((select sum(m.delta) from alm_movements m where m.purchase_item_id = pi.id and m.delta > 0), 0),
      'request_item_id', ri.id, 'request_status', ri.status, 'restock', ri.restock, 'item_id', ri.item_id,
      'request_id', r.id, 'request_number', r.number, 'warehouse_id', r.warehouse_id, 'client_id', r.client_id, 'work_id', ri.work_id,
      'quote_price', (select qi.unit_price from purchase_quote_items qi where qi.id = pi.rec_quote_item_id)) x
    from alm_request_items ri
    join alm_requests r on r.id = ri.request_id
    join purchase_request_items pi on pi.id = ri.purchase_item_id
    join purchase_requests pr on pr.id = pi.request_id
    where pi.status not in ('CANCELADO','RECUSADO') and (public.alm_can_serve(r.warehouse_id))
      and coalesce((select sum(m.delta) from alm_movements m where m.purchase_item_id = pi.id and m.delta > 0), 0) < pi.quantity
  ) t $$;
REVOKE EXECUTE ON FUNCTION public.alm_receipts_pending() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.alm_receipts_pending() TO authenticated;

-- Recebe a compra no almoxarifado da requisição; se era para atender a requisição (não reposição), já dá a saída ao cliente/serviço.
CREATE FUNCTION public.alm_receive(_purchase_item uuid, _item uuid, _qty numeric, _unit_cost numeric, _p jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _ri alm_request_items; _r alm_requests; _pi purchase_request_items; _got numeric;
BEGIN
  SELECT * INTO _ri FROM alm_request_items WHERE purchase_item_id = _purchase_item ORDER BY created_at LIMIT 1;
  IF _ri.id IS NULL THEN RAISE EXCEPTION 'Item de compra sem requisição do almoxarifado'; END IF;
  SELECT * INTO _r FROM alm_requests WHERE id = _ri.request_id;
  PERFORM public.alm_need_serve(_r.warehouse_id);
  SELECT * INTO _pi FROM purchase_request_items WHERE id = _purchase_item FOR UPDATE;
  IF _pi.status IN ('CANCELADO','RECUSADO') THEN RAISE EXCEPTION 'Compra cancelada ou recusada'; END IF;
  IF coalesce(_qty,0) <= 0 OR _unit_cost IS NULL OR _unit_cost < 0 THEN RAISE EXCEPTION 'Informe quantidade e custo unitário'; END IF;
  SELECT coalesce(sum(delta),0) INTO _got FROM alm_movements WHERE purchase_item_id = _purchase_item AND delta > 0;
  IF _got + _qty > _pi.quantity THEN RAISE EXCEPTION 'Quantidade maior que a comprada (faltam %)', _pi.quantity - _got; END IF;
  UPDATE alm_request_items SET item_id = _item, updated_at = now() WHERE id = _ri.id;
  PERFORM public.alm_stock_apply(_r.warehouse_id, _item, _qty, _unit_cost, jsonb_build_object('kind','entrada','origin','compra','purchase_item_id',_purchase_item,
    'request_item_id',_ri.id,'doc',_p->>'doc','notes',_r.number));
  IF NOT _ri.restock AND _ri.status <> 'ALMOXARIFADO' THEN
    PERFORM public.alm_stock_apply(_r.warehouse_id, _item, -_qty, null, jsonb_build_object('kind','saida','origin','requisicao','purchase_item_id',_purchase_item,
      'request_item_id',_ri.id,'client_id',_r.client_id,'work_id',_ri.work_id,'notes',_r.number || ' (entregue ao requisitante)'));
  END IF;
  PERFORM public.alm_log(_r.id, _ri.id, 'compra recebida', null, jsonb_build_object('quantidade',_qty,'custo_unitario',_unit_cost,'nf',_p->>'doc'));
END $$;

-- Baixa dos EPIs entregues (chamada pelo servidor depois da assinatura).
CREATE FUNCTION public.epi_stock_out(_delivery uuid) RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _d epi_deliveries; _i record; _n int := 0;
BEGIN
  SELECT * INTO _d FROM epi_deliveries WHERE id = _delivery;
  IF _d.id IS NULL OR _d.status <> 'assinada' OR _d.kind <> 'entrega' OR _d.warehouse_id IS NULL THEN RETURN 0; END IF;
  IF EXISTS (SELECT 1 FROM alm_movements WHERE epi_delivery_id = _delivery) THEN RETURN 0; END IF;
  FOR _i IN SELECT item_id, sum(quantity) q FROM epi_delivery_items WHERE delivery_id = _delivery AND item_id IS NOT NULL GROUP BY item_id LOOP
    PERFORM public.alm_stock_apply(_d.warehouse_id, _i.item_id, -_i.q, null, jsonb_build_object('kind','saida','origin','epi','epi_delivery_id',_delivery,
      'client_id',_d.client_id,'work_id',_d.work_id,'collaborator_id',_d.collaborator_id,'notes',_d.number));
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END $$;
REVOKE EXECUTE ON FUNCTION public.epi_stock_out(uuid) FROM PUBLIC, anon, authenticated;

-- Manutenção: sai do saldo disponível; no retorno volta o que foi consertado e o resto vira descarte.
CREATE FUNCTION public.alm_maintenance_send(_wh uuid, _item uuid, _qty numeric, _p jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _id uuid;
BEGIN
  PERFORM public.alm_need_serve(_wh);
  IF coalesce(_qty,0) <= 0 OR coalesce(trim(_p->>'reason'),'') = '' THEN RAISE EXCEPTION 'Informe quantidade e defeito/motivo'; END IF;
  INSERT INTO alm_maintenance(warehouse_id, item_id, qty, reason, supplier, expected_at, collaborator_id, created_by)
  VALUES (_wh, _item, _qty, trim(_p->>'reason'), nullif(trim(_p->>'supplier'),''), nullif(_p->>'expected_at','')::date, nullif(_p->>'collaborator_id','')::uuid, auth.uid())
  RETURNING id INTO _id;
  PERFORM public.alm_stock_apply(_wh, _item, -_qty, null, jsonb_build_object('kind','manut_saida','origin','manutencao','maintenance_id',_id,'notes',trim(_p->>'reason')));
  RETURN _id;
END $$;

CREATE FUNCTION public.alm_maintenance_return(_id uuid, _ok numeric, _scrap numeric, _p jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _m alm_maintenance; _it alm_items; _loss uuid; _cost numeric := nullif(_p->>'repair_cost','')::numeric;
BEGIN
  SELECT * INTO _m FROM alm_maintenance WHERE id = _id FOR UPDATE;
  IF _m.id IS NULL OR _m.status <> 'aberta' THEN RAISE EXCEPTION 'Manutenção não está aberta'; END IF;
  PERFORM public.alm_need_serve(_m.warehouse_id);
  _ok := coalesce(_ok,0); _scrap := coalesce(_scrap,0);
  IF _ok < 0 OR _scrap < 0 OR _ok + _scrap <> _m.qty THEN RAISE EXCEPTION 'Retornadas + descartadas deve ser %', _m.qty; END IF;
  SELECT * INTO _it FROM alm_items WHERE id = _m.item_id;
  UPDATE alm_maintenance SET status='retornada', returned_qty=_ok, scrapped_qty=_scrap, repair_cost=_cost, returned_at=now() WHERE id = _id;
  IF _ok > 0 THEN PERFORM public.alm_stock_apply(_m.warehouse_id, _m.item_id, _ok, null, jsonb_build_object('kind','manut_retorno','origin','manutencao','maintenance_id',_id,'notes',
    CASE WHEN _cost IS NOT NULL THEN 'Conserto R$ ' || _cost ELSE null END)); END IF;
  IF _scrap > 0 THEN
    INSERT INTO alm_losses(item_id, qty, kind, collaborator_id, warehouse_id, maintenance_id, unit_cost, total, notes, created_by)
    VALUES (_m.item_id, _scrap, 'descarte', _m.collaborator_id, _m.warehouse_id, _id, _it.avg_cost, round(_scrap * _it.avg_cost, 2), 'Sem conserto: ' || _m.reason, auth.uid());
  END IF;
END $$;

-- Perda/quebra/furto atrelada ao funcionário: sai do almoxarifado ou da caixa de ferramentas dele.
CREATE FUNCTION public.alm_loss_register(_item uuid, _qty numeric, _p jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _id uuid; _it alm_items; _box alm_toolboxes; _wh uuid := nullif(_p->>'warehouse_id','')::uuid; _col uuid := nullif(_p->>'collaborator_id','')::uuid;
  _cl uuid := nullif(_p->>'client_id','')::uuid; _wk uuid := nullif(_p->>'work_id','')::uuid;
BEGIN
  IF coalesce(_qty,0) <= 0 THEN RAISE EXCEPTION 'Informe a quantidade'; END IF;
  IF coalesce(_p->>'kind','') NOT IN ('perda','quebra','furto') THEN RAISE EXCEPTION 'Tipo deve ser perda, quebra ou furto'; END IF;
  IF _col IS NULL THEN RAISE EXCEPTION 'Informe o funcionário responsável'; END IF;
  SELECT * INTO _it FROM alm_items WHERE id = _item;
  IF nullif(_p->>'toolbox_id','') IS NOT NULL THEN
    SELECT * INTO _box FROM alm_toolboxes WHERE id = (_p->>'toolbox_id')::uuid FOR UPDATE;
    PERFORM public.alm_need_serve(_box.warehouse_id);
    UPDATE alm_toolbox_items SET qty = qty - _qty WHERE toolbox_id = _box.id AND item_id = _item AND qty >= _qty;
    IF NOT FOUND THEN RAISE EXCEPTION 'A caixa não tem essa quantidade do item'; END IF;
    _wh := _box.warehouse_id; _cl := coalesce(_cl, _box.client_id); _wk := coalesce(_wk, _box.work_id);
  ELSE
    IF _wh IS NULL THEN RAISE EXCEPTION 'Informe o almoxarifado ou a caixa'; END IF;
    PERFORM public.alm_need_serve(_wh);
  END IF;
  PERFORM public.alm_check_work(_cl, _wk);
  INSERT INTO alm_losses(item_id, qty, kind, collaborator_id, warehouse_id, toolbox_id, client_id, work_id, unit_cost, total, occurred_on, notes, created_by)
  VALUES (_item, _qty, _p->>'kind', _col, _wh, _box.id, _cl, _wk, _it.avg_cost, round(_qty * _it.avg_cost, 2), coalesce(nullif(_p->>'occurred_on','')::date, current_date), nullif(trim(_p->>'notes'),''), auth.uid())
  RETURNING id INTO _id;
  IF _box.id IS NULL THEN
    PERFORM public.alm_stock_apply(_wh, _item, -_qty, null, jsonb_build_object('kind','perda','origin','perda','loss_id',_id,'collaborator_id',_col,'client_id',_cl,'work_id',_wk,'notes',_p->>'kind'));
  END IF;
  RETURN _id;
END $$;

-- Caixas de ferramentas: montar (sai do almoxarifado para a posse do funcionário), devolver e encerrar.
CREATE FUNCTION public.alm_toolbox_save(_p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _id uuid := nullif(_p->>'id','')::uuid; _wh uuid := nullif(_p->>'warehouse_id','')::uuid;
BEGIN
  IF coalesce(trim(_p->>'name'),'') = '' OR nullif(_p->>'collaborator_id','') IS NULL OR _wh IS NULL THEN RAISE EXCEPTION 'Informe nome, funcionário e almoxarifado'; END IF;
  PERFORM public.alm_need_serve(_wh);
  PERFORM public.alm_check_work(nullif(_p->>'client_id','')::uuid, nullif(_p->>'work_id','')::uuid);
  IF _id IS NULL THEN
    INSERT INTO alm_toolboxes(name, collaborator_id, warehouse_id, client_id, work_id, notes, created_by)
    VALUES (trim(_p->>'name'), (_p->>'collaborator_id')::uuid, _wh, nullif(_p->>'client_id','')::uuid, nullif(_p->>'work_id','')::uuid, nullif(trim(_p->>'notes'),''), auth.uid()) RETURNING id INTO _id;
  ELSE
    UPDATE alm_toolboxes SET name = trim(_p->>'name'), collaborator_id = (_p->>'collaborator_id')::uuid, client_id = nullif(_p->>'client_id','')::uuid,
      work_id = nullif(_p->>'work_id','')::uuid, notes = nullif(trim(_p->>'notes'),'') WHERE id = _id AND active;
  END IF;
  RETURN _id;
END $$;

CREATE FUNCTION public.alm_toolbox_move(_box uuid, _item uuid, _qty numeric) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _b alm_toolboxes;
BEGIN
  SELECT * INTO _b FROM alm_toolboxes WHERE id = _box FOR UPDATE;
  IF _b.id IS NULL OR NOT _b.active THEN RAISE EXCEPTION 'Caixa encerrada'; END IF;
  PERFORM public.alm_need_serve(_b.warehouse_id);
  IF coalesce(_qty,0) = 0 THEN RAISE EXCEPTION 'Informe a quantidade'; END IF;
  IF _qty > 0 THEN
    PERFORM public.alm_stock_apply(_b.warehouse_id, _item, -_qty, null, jsonb_build_object('kind','caixa_saida','origin','caixa','toolbox_id',_box,'collaborator_id',_b.collaborator_id,'client_id',_b.client_id,'work_id',_b.work_id,'notes',_b.name));
    INSERT INTO alm_toolbox_items(toolbox_id, item_id, qty) VALUES (_box, _item, _qty) ON CONFLICT (toolbox_id, item_id) DO UPDATE SET qty = alm_toolbox_items.qty + excluded.qty;
  ELSE
    UPDATE alm_toolbox_items SET qty = qty + _qty WHERE toolbox_id = _box AND item_id = _item AND qty >= -_qty;
    IF NOT FOUND THEN RAISE EXCEPTION 'A caixa não tem essa quantidade do item'; END IF;
    PERFORM public.alm_stock_apply(_b.warehouse_id, _item, -_qty, null, jsonb_build_object('kind','caixa_retorno','origin','caixa','toolbox_id',_box,'collaborator_id',_b.collaborator_id,'notes',_b.name));
  END IF;
END $$;

CREATE FUNCTION public.alm_toolbox_close(_box uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _b alm_toolboxes;
BEGIN
  SELECT * INTO _b FROM alm_toolboxes WHERE id = _box FOR UPDATE;
  PERFORM public.alm_need_serve(_b.warehouse_id);
  IF EXISTS (SELECT 1 FROM alm_toolbox_items WHERE toolbox_id = _box AND qty > 0) THEN RAISE EXCEPTION 'Devolva ou registre a perda das ferramentas antes de encerrar'; END IF;
  UPDATE alm_toolboxes SET active = false, closed_at = now() WHERE id = _box;
END $$;

-- Requisição: atender pelo almoxarifado com item do catálogo dá baixa no saldo (cliente da requisição, serviço do item).
CREATE OR REPLACE FUNCTION public.alm_item_set(_id uuid, _p jsonb)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _it alm_request_items; _r alm_requests; _st text := _p->>'status'; _served numeric; _new uuid; _serve boolean; _b numeric; _rest numeric;
  _cat uuid := nullif(_p->>'item_id','')::uuid;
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
      IF _it.status='ALMOXARIFADO' AND EXISTS (SELECT 1 FROM alm_movements WHERE request_item_id=_id) THEN RAISE EXCEPTION 'Item já baixado do estoque'; END IF;
      UPDATE alm_request_items SET status='COMPRAR',served_qty=null,restock=false,updated_at=now() WHERE id=_id;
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
      UPDATE alm_request_items SET status='ALMOXARIFADO',quantity=_served,served_qty=_served,restock=coalesce((_p->>'restock')::boolean,restock),
        item_id=coalesce(_cat,item_id),updated_at=now() WHERE id=_id;
      IF coalesce(_cat,_it.item_id) IS NOT NULL THEN
        PERFORM public.alm_stock_apply(_r.warehouse_id, coalesce(_cat,_it.item_id), -_served, null, jsonb_build_object('kind','saida','origin','requisicao',
          'request_item_id',_id,'client_id',_r.client_id,'work_id',_it.work_id,'notes',_r.number));
      END IF;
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

-- Catálogo com tipo e estoque mínimo padrão.
CREATE OR REPLACE FUNCTION public.alm_item_save(_p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _id uuid := nullif(_p->>'id','')::uuid; _kind text := coalesce(nullif(_p->>'kind',''), CASE WHEN coalesce((_p->>'is_epi')::boolean,false) THEN 'epi' ELSE 'consumo' END);
BEGIN
  IF NOT (public.epi_can_operate() OR public.alm_general(true)) THEN RAISE EXCEPTION 'Sem permissão para editar o catálogo'; END IF;
  IF coalesce(trim(_p->>'name'),'') = '' THEN RAISE EXCEPTION 'Informe o nome do item'; END IF;
  IF _kind NOT IN ('consumo','ferramenta','equipamento','epi') THEN RAISE EXCEPTION 'Tipo inválido'; END IF;
  IF _kind = 'epi' AND coalesce(trim(_p->>'ca_number'),'') = '' THEN RAISE EXCEPTION 'EPI precisa do número do CA'; END IF;
  IF _id IS NULL THEN
    INSERT INTO alm_items(code,name,unit,category,kind,is_epi,ca_number,ca_valid_until,replace_days,min_qty,active,created_by)
    VALUES (nullif(trim(_p->>'code'),''),trim(_p->>'name'),coalesce(nullif(upper(trim(_p->>'unit')),''),'UN'),nullif(trim(_p->>'category'),''),_kind,_kind='epi',
      nullif(trim(_p->>'ca_number'),''),nullif(_p->>'ca_valid_until','')::date,nullif(_p->>'replace_days','')::int,nullif(_p->>'min_qty','')::numeric,
      coalesce((_p->>'active')::boolean,true),auth.uid()) RETURNING id INTO _id;
  ELSE
    UPDATE alm_items SET code=nullif(trim(_p->>'code'),''),name=trim(_p->>'name'),unit=coalesce(nullif(upper(trim(_p->>'unit')),''),'UN'),category=nullif(trim(_p->>'category'),''),
      kind=_kind,is_epi=_kind='epi',ca_number=nullif(trim(_p->>'ca_number'),''),ca_valid_until=nullif(_p->>'ca_valid_until','')::date,
      replace_days=nullif(_p->>'replace_days','')::int,min_qty=nullif(_p->>'min_qty','')::numeric,active=coalesce((_p->>'active')::boolean,true),updated_at=now() WHERE id=_id;
  END IF;
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.alm_items_import(_rows jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _r jsonb; _id uuid; _ins int := 0; _upd int := 0;
BEGIN
  IF NOT (public.epi_can_operate() OR public.alm_general(true)) THEN RAISE EXCEPTION 'Sem permissão para importar o catálogo'; END IF;
  FOR _r IN SELECT * FROM jsonb_array_elements(coalesce(_rows,'[]')) LOOP
    IF coalesce(trim(_r->>'name'),'') = '' THEN CONTINUE; END IF;
    _id := NULL;
    IF coalesce(trim(_r->>'code'),'') <> '' THEN SELECT id INTO _id FROM alm_items WHERE code = trim(_r->>'code');
    ELSE SELECT id INTO _id FROM alm_items WHERE code IS NULL AND lower(name) = lower(trim(_r->>'name')) AND unit = coalesce(nullif(upper(trim(_r->>'unit')),''),'UN') LIMIT 1; END IF;
    IF _id IS NULL THEN _ins := _ins + 1; ELSE _upd := _upd + 1; END IF;
    PERFORM public.alm_item_save(_r || jsonb_build_object('id', coalesce(_id::text,'')));
    -- custo da planilha: só ajusta o custo médio de item ainda sem saldo
    IF nullif(_r->>'unit_cost','') IS NOT NULL THEN
      UPDATE alm_items SET avg_cost = (_r->>'unit_cost')::numeric, last_cost = (_r->>'unit_cost')::numeric
      WHERE id = coalesce(_id, (SELECT id FROM alm_items WHERE (code = nullif(trim(_r->>'code'),'')) OR (code IS NULL AND lower(name) = lower(trim(_r->>'name'))) ORDER BY created_at DESC LIMIT 1))
        AND NOT EXISTS (SELECT 1 FROM alm_stock s WHERE s.item_id = alm_items.id AND s.qty > 0);
    END IF;
  END LOOP;
  RETURN jsonb_build_object('inserted', _ins, 'updated', _upd);
END $$;

REVOKE EXECUTE ON FUNCTION public.alm_check_work(uuid,uuid), public.alm_need_serve(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.alm_stock_in(uuid,uuid,numeric,numeric,jsonb), public.alm_stock_out(uuid,uuid,numeric,jsonb), public.alm_stock_transfer(uuid,uuid,uuid,numeric,jsonb),
  public.alm_stock_count(uuid,uuid,numeric,jsonb), public.alm_stock_config(uuid,uuid,jsonb), public.alm_locations_generate(uuid,int,int,int), public.alm_stock_import(uuid,jsonb),
  public.alm_receive(uuid,uuid,numeric,numeric,jsonb), public.alm_maintenance_send(uuid,uuid,numeric,jsonb), public.alm_maintenance_return(uuid,numeric,numeric,jsonb),
  public.alm_loss_register(uuid,numeric,jsonb), public.alm_toolbox_save(jsonb), public.alm_toolbox_move(uuid,uuid,numeric), public.alm_toolbox_close(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.alm_stock_in(uuid,uuid,numeric,numeric,jsonb), public.alm_stock_out(uuid,uuid,numeric,jsonb), public.alm_stock_transfer(uuid,uuid,uuid,numeric,jsonb),
  public.alm_stock_count(uuid,uuid,numeric,jsonb), public.alm_stock_config(uuid,uuid,jsonb), public.alm_locations_generate(uuid,int,int,int), public.alm_stock_import(uuid,jsonb),
  public.alm_receive(uuid,uuid,numeric,numeric,jsonb), public.alm_maintenance_send(uuid,uuid,numeric,jsonb), public.alm_maintenance_return(uuid,numeric,numeric,jsonb),
  public.alm_loss_register(uuid,numeric,jsonb), public.alm_toolbox_save(jsonb), public.alm_toolbox_move(uuid,uuid,numeric), public.alm_toolbox_close(uuid) TO authenticated;

-- Acesso às novas páginas e à Entrega de EPI (pedido de 05/12): Alex, Helder, Vitória Brasilino, Marcelo Barrella e Lucas.
INSERT INTO public.user_page_access(user_id, path, allowed)
SELECT u, p, true FROM unnest(array['09c31f34-ac4b-4967-8108-f36f66dad2b7','1e516051-19f2-40f0-8ac7-7dd4c90ead4e','01d11e92-6fa0-4a73-acd8-9561d98de54e',
  'cfd87887-421e-48f6-871c-a229e8634700','f3c94145-62f8-452f-a665-eb5e56cffd6a']::uuid[]) u,
  unnest(array['/almoxarifado/entrega-epi','/almoxarifado/estoque','/almoxarifado/itens','/almoxarifado/ferramentas']) p
ON CONFLICT (user_id, path) DO UPDATE SET allowed = true, updated_at = now();
