CREATE OR REPLACE FUNCTION public.andam_any_page() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.is_active_user() AND (public.is_admin()
    OR public.can_access_page_strict('/andaimes/estoque') OR public.can_access_page_strict('/andaimes/inventario')
    OR public.can_access_page_strict('/andaimes/solicitacoes') OR public.can_access_page_strict('/andaimes/acompanhamento')
    OR public.can_access_page_strict('/andaimes/patrimonio'))
$$;
CREATE OR REPLACE FUNCTION public.docs_editor() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.can_write() AND (public.is_admin() OR public.can_access_page_strict('/agendamentos') OR public.can_access_page_strict('/conferencia'))
$$;
CREATE OR REPLACE FUNCTION public.conference_editor() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.can_write() AND (public.is_admin() OR public.can_access_page_strict('/conferencia'))
$$;
CREATE OR REPLACE FUNCTION public.holiday_editor() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.can_write() AND (public.is_admin() OR public.can_access_page_strict('/admin/configuracoes'))
$$;
REVOKE ALL ON FUNCTION public.andam_any_page(), public.docs_editor(), public.conference_editor(), public.holiday_editor() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.andam_any_page(), public.docs_editor(), public.conference_editor(), public.holiday_editor() TO authenticated, service_role;

-- Andaimes
DROP POLICY IF EXISTS andam_stock_sel ON public.andam_stock;
CREATE POLICY andam_stock_sel ON public.andam_stock FOR SELECT TO authenticated USING ((SELECT public.andam_any_page()));
DROP POLICY IF EXISTS andam_inv_sel ON public.andam_inventory;
CREATE POLICY andam_inv_sel ON public.andam_inventory FOR SELECT TO authenticated USING ((SELECT public.andam_any_page()) AND public.andam_client_ok(client_id));
DROP POLICY IF EXISTS andam_invi_sel ON public.andam_inventory_items;
CREATE POLICY andam_invi_sel ON public.andam_inventory_items FOR SELECT TO authenticated
  USING ((SELECT public.andam_any_page()) AND EXISTS (SELECT 1 FROM public.andam_inventory i WHERE i.id = andam_inventory_items.inventory_id AND public.andam_client_ok(i.client_id)));
DROP POLICY IF EXISTS andam_req_ins ON public.andam_requests;
CREATE POLICY andam_req_ins ON public.andam_requests FOR INSERT TO authenticated
  WITH CHECK (public.andam_can('/andaimes/solicitacoes') AND public.andam_client_ok(client_id) AND status = 'aberta' AND flow_stage = 'aguardando_aprovacao');
DROP POLICY IF EXISTS andam_req_del ON public.andam_requests;
CREATE POLICY andam_req_del ON public.andam_requests FOR DELETE TO authenticated USING ((SELECT public.is_admin()) AND (SELECT public.is_active_user()));

-- ASOs, treinamentos, integrações
DROP POLICY IF EXISTS asos_insert ON public.asos;
DROP POLICY IF EXISTS asos_update ON public.asos;
DROP POLICY IF EXISTS asos_delete ON public.asos;
CREATE POLICY asos_insert ON public.asos FOR INSERT TO authenticated WITH CHECK ((SELECT public.docs_editor()));
CREATE POLICY asos_update ON public.asos FOR UPDATE TO authenticated USING ((SELECT public.docs_editor())) WITH CHECK ((SELECT public.docs_editor()));
CREATE POLICY asos_delete ON public.asos FOR DELETE TO authenticated USING ((SELECT public.docs_editor()));
DROP POLICY IF EXISTS collaborator_trainings_insert ON public.collaborator_trainings;
DROP POLICY IF EXISTS collaborator_trainings_update ON public.collaborator_trainings;
DROP POLICY IF EXISTS collaborator_trainings_delete ON public.collaborator_trainings;
CREATE POLICY collaborator_trainings_insert ON public.collaborator_trainings FOR INSERT TO authenticated WITH CHECK ((SELECT public.docs_editor()));
CREATE POLICY collaborator_trainings_update ON public.collaborator_trainings FOR UPDATE TO authenticated USING ((SELECT public.docs_editor())) WITH CHECK ((SELECT public.docs_editor()));
CREATE POLICY collaborator_trainings_delete ON public.collaborator_trainings FOR DELETE TO authenticated USING ((SELECT public.docs_editor()));
DROP POLICY IF EXISTS integrations_insert ON public.client_integrations;
DROP POLICY IF EXISTS integrations_update ON public.client_integrations;
DROP POLICY IF EXISTS integrations_delete ON public.client_integrations;
CREATE POLICY integrations_insert ON public.client_integrations FOR INSERT TO authenticated WITH CHECK ((SELECT public.docs_editor()));
CREATE POLICY integrations_update ON public.client_integrations FOR UPDATE TO authenticated USING ((SELECT public.docs_editor())) WITH CHECK ((SELECT public.docs_editor()));
CREATE POLICY integrations_delete ON public.client_integrations FOR DELETE TO authenticated USING ((SELECT public.docs_editor()));

-- Conferência
DROP POLICY IF EXISTS conference_items_insert ON public.conference_items;
DROP POLICY IF EXISTS conference_items_update ON public.conference_items;
DROP POLICY IF EXISTS conference_items_delete ON public.conference_items;
CREATE POLICY conference_items_insert ON public.conference_items FOR INSERT TO authenticated WITH CHECK ((SELECT public.conference_editor()));
CREATE POLICY conference_items_update ON public.conference_items FOR UPDATE TO authenticated USING ((SELECT public.conference_editor())) WITH CHECK ((SELECT public.conference_editor()));
CREATE POLICY conference_items_delete ON public.conference_items FOR DELETE TO authenticated USING ((SELECT public.conference_editor()));
DROP POLICY IF EXISTS conference_checks_insert ON public.conference_checks;
DROP POLICY IF EXISTS conference_checks_update ON public.conference_checks;
DROP POLICY IF EXISTS conference_checks_delete ON public.conference_checks;
CREATE POLICY conference_checks_insert ON public.conference_checks FOR INSERT TO authenticated WITH CHECK ((SELECT public.conference_editor()));
CREATE POLICY conference_checks_update ON public.conference_checks FOR UPDATE TO authenticated USING ((SELECT public.conference_editor())) WITH CHECK ((SELECT public.conference_editor()));
CREATE POLICY conference_checks_delete ON public.conference_checks FOR DELETE TO authenticated USING ((SELECT public.conference_editor()));

-- Feriados e distâncias
DROP POLICY IF EXISTS city_holiday_catalog_write ON public.city_holiday_catalog;
CREATE POLICY city_holiday_catalog_write ON public.city_holiday_catalog FOR ALL TO authenticated USING ((SELECT public.holiday_editor())) WITH CHECK ((SELECT public.holiday_editor()));
DROP POLICY IF EXISTS holidays_insert ON public.holidays;
DROP POLICY IF EXISTS holidays_update ON public.holidays;
DROP POLICY IF EXISTS holidays_delete ON public.holidays;
CREATE POLICY holidays_insert ON public.holidays FOR INSERT TO authenticated WITH CHECK ((SELECT public.holiday_editor()));
CREATE POLICY holidays_update ON public.holidays FOR UPDATE TO authenticated USING ((SELECT public.holiday_editor())) WITH CHECK ((SELECT public.holiday_editor()));
CREATE POLICY holidays_delete ON public.holidays FOR DELETE TO authenticated USING ((SELECT public.holiday_editor()));
DROP POLICY IF EXISTS holiday_skips_write ON public.holiday_skips;
CREATE POLICY holiday_skips_write ON public.holiday_skips FOR ALL TO authenticated USING ((SELECT public.holiday_editor())) WITH CHECK ((SELECT public.holiday_editor()));
DROP POLICY IF EXISTS client_holidays_write ON public.client_holidays;
CREATE POLICY client_holidays_write ON public.client_holidays FOR ALL TO authenticated
  USING ((SELECT public.holiday_editor()) OR ((SELECT public.can_write()) AND (SELECT public.can_access_page_strict('/programacao/diaria'))))
  WITH CHECK ((SELECT public.holiday_editor()) OR ((SELECT public.can_write()) AND (SELECT public.can_access_page_strict('/programacao/diaria'))));
DROP POLICY IF EXISTS cd_write ON public.city_distances;
CREATE POLICY cd_write ON public.city_distances FOR ALL TO authenticated
  USING ((SELECT public.is_admin()) AND (SELECT public.can_write())) WITH CHECK ((SELECT public.is_admin()) AND (SELECT public.can_write()));

CREATE OR REPLACE FUNCTION public.holiday_move(_date date, _new_date date, _client_id uuid DEFAULT NULL::uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE h holidays; _name text;
BEGIN
  IF NOT public.holiday_editor() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  IF _new_date IS NULL OR _new_date = _date THEN RAISE EXCEPTION 'Escolha outro dia'; END IF;
  SELECT * INTO h FROM holidays WHERE date = _date;
  _name := coalesce(h.name, (SELECT name FROM client_holidays WHERE client_id = _client_id AND date = _date), 'Feriado');
  IF _client_id IS NULL THEN
    IF h.id IS NULL THEN RAISE EXCEPTION 'Não há feriado geral em %', to_char(_date, 'DD/MM/YYYY'); END IF;
    IF EXISTS (SELECT 1 FROM holidays WHERE date = _new_date) THEN RAISE EXCEPTION 'Já existe feriado em %', to_char(_new_date, 'DD/MM/YYYY'); END IF;
    INSERT INTO holiday_skips(date) VALUES (_date) ON CONFLICT DO NOTHING;
    DELETE FROM holidays WHERE id = h.id;
    INSERT INTO holidays(date, name, kind, city, moved_from) VALUES (_new_date, _name || ' (trocado de ' || to_char(_date, 'DD/MM') || ')', 'troca', h.city, _date);
  ELSE
    INSERT INTO client_holidays(client_id, date, is_holiday, name, moved_from) VALUES (_client_id, _date, false, _name || ' (trabalhado)', NULL)
      ON CONFLICT (client_id, date) DO UPDATE SET is_holiday = false, name = excluded.name;
    INSERT INTO client_holidays(client_id, date, is_holiday, name, moved_from) VALUES (_client_id, _new_date, true, _name || ' (trocado de ' || to_char(_date, 'DD/MM') || ')', _date)
      ON CONFLICT (client_id, date) DO UPDATE SET is_holiday = true, name = excluded.name, moved_from = excluded.moved_from;
  END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.holiday_remove(_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE h holidays;
BEGIN
  IF NOT public.holiday_editor() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  SELECT * INTO h FROM holidays WHERE id = _id;
  IF h.id IS NULL THEN RETURN; END IF;
  IF h.kind <> 'manual' THEN INSERT INTO holiday_skips(date) VALUES (h.date) ON CONFLICT DO NOTHING; END IF;
  DELETE FROM holidays WHERE id = _id;
END $function$;

CREATE OR REPLACE FUNCTION public.holidays_sync_year(y integer)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE n int := 0; p date := public.easter_date(y);
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.holiday_editor() THEN RAISE EXCEPTION 'holidays_sync_year: sem permissão'; END IF;
  WITH src(d, nm, k, ct) AS (
    VALUES (make_date(y, 1, 1), 'Confraternização Universal', 'nacional', NULL::text),
      (p - 2, 'Sexta-feira Santa', 'nacional', NULL), (make_date(y, 4, 21), 'Tiradentes', 'nacional', NULL),
      (make_date(y, 5, 1), 'Dia do Trabalho', 'nacional', NULL), (make_date(y, 7, 9), 'Revolução Constitucionalista (SP)', 'estadual', NULL),
      (make_date(y, 9, 7), 'Independência do Brasil', 'nacional', NULL), (make_date(y, 10, 12), 'Nossa Senhora Aparecida', 'nacional', NULL),
      (make_date(y, 11, 2), 'Finados', 'nacional', NULL), (make_date(y, 11, 15), 'Proclamação da República', 'nacional', NULL),
      (make_date(y, 11, 20), 'Consciência Negra', 'nacional', NULL), (make_date(y, 12, 25), 'Natal', 'nacional', NULL)
    UNION ALL
    SELECT public.city_holiday_on(c, y), c.name, 'municipal', c.city FROM city_holiday_catalog c WHERE c.auto
  )
  INSERT INTO holidays (date, name, kind, city)
  SELECT DISTINCT ON (d) d, nm, k, ct FROM src
  WHERE d IS NOT NULL AND NOT EXISTS (SELECT 1 FROM holiday_skips s WHERE s.date = src.d)
  ON CONFLICT (date) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $function$;