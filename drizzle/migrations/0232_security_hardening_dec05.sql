ALTER TABLE public.backup_sp00066_20261204_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_sp00066_20261204_lines ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.backup_sp00066_20261204_entries FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.backup_sp00066_20261204_lines FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles r JOIN public.users_profiles p ON p.id = r.user_id
                 WHERE r.user_id = _user_id AND r.role = _role AND p.active)
$$;

CREATE OR REPLACE FUNCTION public.can_access_page_strict(_path text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH r AS (
    SELECT CASE
      WHEN public.has_role(auth.uid(),'admin') THEN 'admin'
      WHEN public.has_role(auth.uid(),'programmer') THEN 'programmer'
      WHEN public.has_role(auth.uid(),'coordenador') THEN 'coordenador'
      WHEN public.has_role(auth.uid(),'encarregado') THEN 'encarregado'
      ELSE 'viewer' END::app_role AS role
  )
  SELECT public.is_active_user() AND COALESCE(
    (SELECT u.allowed FROM public.user_page_access u WHERE u.user_id = auth.uid() AND u.path = _path),
    (SELECT a.allowed FROM public.role_page_access a, r WHERE a.role = r.role AND a.path = _path),
    (SELECT r.role IN ('admin','programmer') FROM r)
  )
$$;
REVOKE EXECUTE ON FUNCTION public.can_access_page_strict(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_page_strict(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.andam_can(_page text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_active_user() AND (public.is_admin() OR public.can_access_page_strict(_page))
$$;

CREATE OR REPLACE FUNCTION public.andam_adjust(_item uuid, _location text, _client uuid, _work uuid, _delta numeric, _note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cur numeric;
BEGIN
  IF NOT public.andam_can('/andaimes/estoque') THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  IF _client IS NOT NULL AND NOT public.andam_client_ok(_client) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  IF _work IS NOT NULL AND NOT public.can_access_work(_work) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('andam:' || _item));
  SELECT quantity INTO cur FROM andam_stock WHERE item_id = _item AND location = _location
    AND client_id IS NOT DISTINCT FROM _client AND work_id IS NOT DISTINCT FROM _work;
  IF coalesce(cur,0) + _delta < 0 THEN RAISE EXCEPTION 'Estoque insuficiente'; END IF;
  INSERT INTO andam_stock(item_id, location, client_id, work_id, quantity) VALUES (_item, _location, _client, _work, _delta)
  ON CONFLICT (item_id, location, client_id, work_id) DO UPDATE SET quantity = andam_stock.quantity + _delta, updated_at = now();
  INSERT INTO andam_movements(item_id, kind, to_location, to_client_id, to_work_id, quantity, notes)
  VALUES (_item, 'ajuste', _location, _client, _work, _delta, _note);
END $$;

CREATE OR REPLACE FUNCTION public.andam_finalize_inventory(_inv uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inv record; r record; diff numeric;
BEGIN
  IF NOT public.andam_can('/andaimes/inventario') THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  SELECT * INTO inv FROM andam_inventory WHERE id = _inv FOR UPDATE;
  IF inv.id IS NULL THEN RAISE EXCEPTION 'Inventário não encontrado'; END IF;
  IF inv.status <> 'em_andamento' THEN RAISE EXCEPTION 'Inventário não está em andamento'; END IF;
  IF inv.client_id IS NOT NULL AND NOT public.andam_client_ok(inv.client_id) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  IF inv.work_id IS NOT NULL AND NOT public.can_access_work(inv.work_id) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  FOR r IN SELECT * FROM andam_inventory_items WHERE inventory_id = _inv AND counted_qty IS NOT NULL LOOP
    IF r.counted_qty < 0 THEN RAISE EXCEPTION 'Quantidade contada negativa'; END IF;
    PERFORM pg_advisory_xact_lock(hashtext('andam:' || r.item_id));
    SELECT coalesce(sum(quantity),0) INTO diff FROM andam_stock WHERE item_id = r.item_id AND location = inv.location
      AND client_id IS NOT DISTINCT FROM inv.client_id AND work_id IS NOT DISTINCT FROM inv.work_id;
    UPDATE andam_inventory_items SET system_qty = diff WHERE id = r.id;
    diff := r.counted_qty - diff;
    INSERT INTO andam_stock(item_id, location, client_id, work_id, quantity) VALUES (r.item_id, inv.location, inv.client_id, inv.work_id, r.counted_qty)
    ON CONFLICT (item_id, location, client_id, work_id) DO UPDATE SET quantity = r.counted_qty, updated_at = now();
    IF diff <> 0 THEN
      INSERT INTO andam_movements(item_id, kind, to_location, to_client_id, to_work_id, quantity, inventory_id, user_id, notes)
      VALUES (r.item_id, 'ajuste_inventario', inv.location, inv.client_id, inv.work_id, diff, _inv, auth.uid(), 'Inventário nº ' || inv.number);
    END IF;
  END LOOP;
  UPDATE andam_inventory SET status = 'finalizado', finalized_at = now(), finalized_by = auth.uid(), updated_at = now() WHERE id = _inv;
END $$;

CREATE OR REPLACE FUNCTION public.relocate_allocation_client(_alloc_id uuid, _client_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c uuid; d date; col uuid; wid uuid; n int;
BEGIN
  SELECT w.client_id, s.schedule_date, a.collaborator_id INTO c, d, col FROM daily_allocations a
    JOIN works w ON w.id=a.work_id JOIN daily_schedules s ON s.id=a.schedule_id WHERE a.id=_alloc_id;
  IF c IS NULL OR NOT public.can_access_client(c) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  IF _client_id IS NULL OR NOT public.can_access_client(_client_id) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  IF c = _client_id THEN RAISE EXCEPTION 'Colaborador já está neste cliente'; END IF;
  SELECT count(*) INTO n FROM works WHERE client_id=_client_id AND active;
  SELECT id INTO wid FROM works WHERE client_id=_client_id AND active ORDER BY name LIMIT 1;
  IF wid IS NULL THEN RAISE EXCEPTION 'Cliente sem serviço ativo'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('alloc:' || col::text || ':' || d::text));
  DELETE FROM transport_passengers WHERE schedule_date=d AND client_id=c AND collaborator_id=col;
  UPDATE daily_allocations SET work_id=wid, service_assigned=(n=1), source='manual' WHERE id=_alloc_id;
  UPDATE schedule_client_visibility SET visible=true, updated_at=now() WHERE schedule_date=d AND client_id=_client_id;
END $$;

REVOKE EXECUTE ON FUNCTION public.access_group_by_cargo(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.access_group_by_cargo(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.andam_requests_guard_stage()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user IN ('authenticated','anon')
     AND (NEW.flow_stage IS DISTINCT FROM OLD.flow_stage OR NEW.status IS DISTINCT FROM OLD.status) THEN
    RAISE EXCEPTION 'A etapa da solicitação só muda pelo fluxo';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_andam_requests_guard_stage ON public.andam_requests;
CREATE TRIGGER trg_andam_requests_guard_stage BEFORE UPDATE ON public.andam_requests
  FOR EACH ROW EXECUTE FUNCTION public.andam_requests_guard_stage();

DROP POLICY IF EXISTS fleet_settings_all ON public.fleet_settings;
CREATE POLICY fleet_settings_read ON public.fleet_settings FOR SELECT TO authenticated
  USING ((SELECT public.can_access_page('/frota/notas')));
CREATE POLICY fleet_settings_admin_write ON public.fleet_settings FOR ALL TO authenticated
  USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

DO $$
DECLARE def text;
BEGIN
  SELECT pg_get_functiondef('public.holidays_sync_year(integer)'::regprocedure) INTO def;
  IF position('holidays_sync_year: sem permissão' in def) = 0 THEN
    def := regexp_replace(def, '\mBEGIN\M', E'BEGIN\n  IF auth.uid() IS NOT NULL AND NOT public.can_write() THEN RAISE EXCEPTION ''holidays_sync_year: sem permissão''; END IF;', '');
    EXECUTE def;
  END IF;
END $$;