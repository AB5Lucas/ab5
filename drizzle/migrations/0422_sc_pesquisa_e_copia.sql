-- 30/12: pesquisa de itens nas SCs (Solicitações, Comprador e Aprovador), pedido da Vitória.
-- "Feitas por" e "Todas" mostram SCs que a RLS não deixa o usuário ler; por isso a leitura passa por estas funções,
-- só para ver e copiar (as políticas e as funções que gravam não mudam).

-- Quem pode pesquisar: usuário interno ativo com acesso a uma das telas da pesquisa.
CREATE OR REPLACE FUNCTION public.purchase_sc_search_allowed() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_active_user() AND NOT public.is_cliente()
    AND (public.has_role(auth.uid(), 'admin') OR public.can_access_page('/compras/solicitacoes')
      OR public.can_access_page('/compras/comprador') OR public.can_access_page('/compras/aprovacao-compra'))
$$;

-- SCs do recorte escolhido em Filtrar pesquisa, com os itens (o texto, o CC e o pedido são comparados na tela).
CREATE OR REPLACE FUNCTION public.purchase_sc_search(_mine boolean, _copied boolean, _users uuid[], _all boolean, _clients uuid[], _from date, _to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _by_client boolean := coalesce(cardinality(_clients), 0) > 0;
BEGIN
  IF NOT public.purchase_sc_search_allowed() THEN RAISE EXCEPTION 'Você não tem acesso à pesquisa de SCs'; END IF;
  IF coalesce(_all, false) AND NOT _by_client THEN RAISE EXCEPTION 'Escolha pelo menos um cliente para ver todas as SCs'; END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
        'sc', to_jsonb(r) - 'fa_snapshot',
        'own', r.requester_id = _uid OR _uid = ANY (r.observer_ids),
        'items', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'item_no', i.item_no, 'totvs_item', i.totvs_item, 'description', i.description,
            'work_id', i.work_id, 'cc_code', i.cc_code, 'order_number', i.order_number) ORDER BY i.item_no, i.created_at)
          FROM purchase_request_items i WHERE i.request_id = r.id), '[]'::jsonb)
      ) ORDER BY r.created_at DESC)
      FROM purchase_requests r
     WHERE (coalesce(_all, false)
         OR (coalesce(_mine, false) AND r.requester_id = _uid)
         OR (coalesce(_copied, false) AND r.requester_id <> _uid AND _uid = ANY (r.observer_ids))
         OR r.requester_id = ANY (coalesce(_users, '{}')))
       AND (NOT _by_client OR r.client_id = ANY (_clients))
       AND (_from IS NULL OR r.request_date >= _from)
       AND (_to IS NULL OR r.request_date <= _to)
  ), '[]'::jsonb);
END $$;

-- Uma SC aberta pela pesquisa: own = criou ou é observador; can_see = já abriria pela regra normal.
CREATE OR REPLACE FUNCTION public.purchase_sc_read(_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r purchase_requests;
BEGIN
  IF NOT public.purchase_sc_search_allowed() THEN RAISE EXCEPTION 'Você não tem acesso à pesquisa de SCs'; END IF;
  SELECT * INTO r FROM purchase_requests WHERE id = _id;
  IF r.id IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('sc', to_jsonb(r) - 'fa_snapshot',
    'own', r.requester_id = auth.uid() OR auth.uid() = ANY (r.observer_ids),
    'can_see', public.purchase_can_see(r),
    'items', coalesce((SELECT jsonb_agg(to_jsonb(i) ORDER BY i.item_no, i.created_at) FROM purchase_request_items i WHERE i.request_id = _id), '[]'::jsonb));
END $$;

-- Copiar SC: nova em preparação, em nome de quem copia, com a próxima numeração dele. Ficam de fora datas, status, verba,
-- cotação, link, pedido, histórico e observadores de outra pessoa. SC do TOTVS copiada fica sem o número do TOTVS (é único).
CREATE OR REPLACE FUNCTION public.purchase_request_copy(_id uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r purchase_requests; _new uuid;
BEGIN
  SELECT * INTO r FROM purchase_requests WHERE id = _id;
  IF r.id IS NULL OR NOT (public.purchase_can_see(r) OR public.purchase_sc_search_allowed()) OR NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Solicitação não encontrada';
  END IF;
  _new := public.purchase_request_create(jsonb_build_object(
    'category', r.category, 'nature', r.nature, 'priority', r.priority, 'client_id', r.client_id, 'delivery_kind', r.delivery_kind,
    'delivery_place', r.delivery_place, 'notes', r.notes, 'justification', coalesce(nullif(trim(r.justification), ''), 'Cópia de ' || r.number),
    'observer_ids', CASE WHEN r.requester_id = auth.uid() THEN to_jsonb(r.observer_ids) ELSE '[]'::jsonb END));
  PERFORM set_config('purchase.rpc', '1', true);
  IF r.system = 'TOTVS' THEN UPDATE purchase_requests SET system = 'TOTVS' WHERE id = _new; END IF;
  INSERT INTO purchase_request_items (request_id, item_no, quantity, unit, description, notes, work_id, cc_code, photo_path)
  SELECT _new, row_number() OVER (ORDER BY i.item_no, i.created_at), i.quantity, i.unit, i.description, i.notes,
         coalesce(i.work_id, (SELECT t.work_id FROM public.totvs_cc_info(i.cc_code) t LIMIT 1)), i.cc_code, i.photo_path
    FROM purchase_request_items i WHERE i.request_id = _id AND i.totvs_flag IS DISTINCT FROM 'removido';
  PERFORM set_config('purchase.rpc', '', true);
  RETURN _new;
END $$;

-- Enviar: a cópia nasce sem prazo (e a do TOTVS sem número); só vai com os dois preenchidos.
CREATE OR REPLACE FUNCTION public.purchase_request_send(_id uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r purchase_requests;
BEGIN
  SELECT * INTO r FROM purchase_requests WHERE id = _id;
  IF r.id IS NULL OR NOT (r.requester_id = auth.uid() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Solicitação não encontrada'; END IF;
  IF r.stage = 'rascunho' AND r.due_date IS NULL THEN RAISE EXCEPTION 'Preencha a data prazo dos itens em Editar cabeçalho antes de enviar'; END IF;
  IF r.stage = 'rascunho' AND r.system = 'TOTVS' AND r.totvs_number IS NULL THEN
    RAISE EXCEPTION 'Informe o número da SC do TOTVS em Editar cabeçalho, ou troque para Planilha, antes de enviar';
  END IF;
  RETURN public.purchase_request_send_core(_id);
END $$;

-- Cópia de SC do TOTVS que recebe o número novo: os itens passam a vir do TOTVS, então os copiados saem (senão dobrariam).
CREATE OR REPLACE FUNCTION public.purchase_copy_totvs_number() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM purchase_request_items WHERE request_id = NEW.id AND totvs_item IS NULL;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_purchase_copy_totvs_number ON public.purchase_requests;
CREATE TRIGGER trg_purchase_copy_totvs_number AFTER UPDATE OF totvs_number ON public.purchase_requests FOR EACH ROW
  WHEN (OLD.system = 'TOTVS' AND OLD.totvs_number IS NULL AND NEW.system = 'TOTVS' AND NEW.totvs_number IS NOT NULL AND NEW.stage = 'rascunho')
  EXECUTE FUNCTION public.purchase_copy_totvs_number();

REVOKE ALL ON FUNCTION public.purchase_sc_search_allowed(), public.purchase_sc_search(boolean, boolean, uuid[], boolean, uuid[], date, date),
  public.purchase_sc_read(uuid), public.purchase_request_copy(uuid), public.purchase_copy_totvs_number() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purchase_sc_search_allowed(), public.purchase_sc_search(boolean, boolean, uuid[], boolean, uuid[], date, date),
  public.purchase_sc_read(uuid), public.purchase_request_copy(uuid) TO authenticated;
