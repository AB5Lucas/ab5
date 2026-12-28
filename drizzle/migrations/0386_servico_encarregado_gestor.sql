-- 28/12/2026 (pedido do usuário): todo serviço tem encarregado (works.supervisor_id) e gestor (works.manager_id); o aviso de
-- RDO pendente vai para o encarregado cadastrado e para quem fez o último RDO (sem nenhum dos dois, o gestor), no celular e
-- no WhatsApp. PATIO: só o encarregado, e só se ele estiver escalado no serviço no dia.
ALTER TABLE public.works ADD COLUMN IF NOT EXISTS manager_id uuid REFERENCES public.collaborators(id) ON DELETE SET NULL;

UPDATE works w SET manager_id = c.manager_id FROM clients c WHERE c.id = w.client_id AND w.manager_id IS NULL AND c.manager_id IS NOT NULL;

-- Serviço criado sem gestor (planilha, RDO Geral) recebe o do cliente.
CREATE OR REPLACE FUNCTION public.works_default_manager() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF NEW.manager_id IS NULL THEN SELECT manager_id INTO NEW.manager_id FROM clients WHERE id = NEW.client_id; END IF;
  RETURN NEW;
END $function$;
DROP TRIGGER IF EXISTS trg_works_default_manager ON public.works;
CREATE TRIGGER trg_works_default_manager BEFORE INSERT ON public.works FOR EACH ROW EXECUTE FUNCTION public.works_default_manager();

-- Troca do gestor no cliente acompanha nos serviços que tinham o gestor anterior.
CREATE OR REPLACE FUNCTION public.clients_manager_to_works() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  UPDATE works SET manager_id = NEW.manager_id WHERE client_id = NEW.id AND manager_id IS NOT DISTINCT FROM OLD.manager_id;
  RETURN NEW;
END $function$;
DROP TRIGGER IF EXISTS trg_clients_manager_to_works ON public.clients;
CREATE TRIGGER trg_clients_manager_to_works AFTER UPDATE OF manager_id ON public.clients FOR EACH ROW
  WHEN (NEW.manager_id IS DISTINCT FROM OLD.manager_id) EXECUTE FUNCTION public.clients_manager_to_works();

-- Encarregado cadastrado precisa conseguir abrir o RDO: sem nenhum vínculo com o cliente, ganha o do serviço.
CREATE OR REPLACE FUNCTION public.works_foreman_access() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _u uuid := public.purchase_user_of_collaborator(NEW.supervisor_id);
BEGIN
  IF _u IS NOT NULL AND NOT EXISTS (SELECT 1 FROM foreman_works f JOIN works w ON w.id = f.work_id WHERE f.user_id = _u AND w.client_id = NEW.client_id) THEN
    INSERT INTO foreman_works (user_id, work_id) VALUES (_u, NEW.id) ON CONFLICT (user_id, work_id) DO NOTHING;
  END IF;
  RETURN NEW;
END $function$;
DROP TRIGGER IF EXISTS trg_works_foreman_access_ins ON public.works;
CREATE TRIGGER trg_works_foreman_access_ins AFTER INSERT ON public.works FOR EACH ROW WHEN (NEW.supervisor_id IS NOT NULL) EXECUTE FUNCTION public.works_foreman_access();
DROP TRIGGER IF EXISTS trg_works_foreman_access_upd ON public.works;
CREATE TRIGGER trg_works_foreman_access_upd AFTER UPDATE OF supervisor_id ON public.works FOR EACH ROW
  WHEN (NEW.supervisor_id IS NOT NULL AND NEW.supervisor_id IS DISTINCT FROM OLD.supervisor_id) EXECUTE FUNCTION public.works_foreman_access();
REVOKE ALL ON FUNCTION public.works_default_manager(), public.clients_manager_to_works(), public.works_foreman_access() FROM public, anon, authenticated;

-- Novo serviço pela Programação: encarregado e gestor (a tela exige os dois).
DROP FUNCTION IF EXISTS public.create_client_service(uuid, text);
CREATE OR REPLACE FUNCTION public.create_client_service(_client_id uuid, _name text, _supervisor_id uuid DEFAULT NULL, _manager_id uuid DEFAULT NULL)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE nid uuid; cname text;
BEGIN
  IF NOT public.can_access_client(_client_id) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  IF coalesce(trim(_name),'') = '' THEN RAISE EXCEPTION 'Informe o nome do serviço'; END IF;
  SELECT name INTO cname FROM clients WHERE id = _client_id;
  INSERT INTO works (name, client_id, client, status, active, supervisor_id, manager_id)
  VALUES (trim(_name), _client_id, cname, 'active', true, _supervisor_id, _manager_id) RETURNING id INTO nid;
  IF NOT public.can_write() THEN
    INSERT INTO foreman_works (user_id, work_id) VALUES (auth.uid(), nid) ON CONFLICT (user_id, work_id) DO NOTHING;
  END IF;
  RETURN nid;
END $function$;
REVOKE ALL ON FUNCTION public.create_client_service(uuid, text, uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_client_service(uuid, text, uuid, uuid) TO authenticated, service_role;

-- Encarregados que já se sabe: quem faz o RDO (fora da MARS) e a coluna RESPONSÁVEL da planilha da MARS (dezembro/2026).
UPDATE works w SET supervisor_id = v.person::uuid
  FROM clients c, (VALUES
    ('CRISTÁLIA ITA', 'Mão de Obra HH', '31a89e64-3c3a-40ca-af5e-3e552c0f18d8'),
    ('MAHLE', 'Inspeção e Manutenção de Linha de Vida', '59a5ff2c-bb26-4040-993e-b1949a7c6e2f'),
    ('PATIO', 'Manutenção dos Andaimes', 'dd778cef-77f9-49d9-8291-55e5d2a5a06c'),
    ('TENNECO', 'Limpeza de Cabine de Pintura 2026', 'c6716bf0-de65-467c-8dee-a5c4ef5a9585')
  ) v(client, work, person)
 WHERE c.id = w.client_id AND c.name = v.client AND w.name = v.work AND w.supervisor_id IS NULL;
UPDATE works w SET supervisor_id = v.person::uuid
  FROM clients c, (VALUES
    ('26/533', '26d04cc6-bad3-440b-923c-8dc414f9403b'), ('26/667', '26d04cc6-bad3-440b-923c-8dc414f9403b'), ('26/707', '26d04cc6-bad3-440b-923c-8dc414f9403b'),
    ('26/540', '96d4c123-3881-43ce-8deb-4cadbd3eed51'), ('26/546', '96d4c123-3881-43ce-8deb-4cadbd3eed51'), ('26/711', '96d4c123-3881-43ce-8deb-4cadbd3eed51'),
    ('26/700', 'd5fb75fd-819d-40c6-94bf-30826bc42048'), ('26/701', 'd5fb75fd-819d-40c6-94bf-30826bc42048'), ('26/702', 'd5fb75fd-819d-40c6-94bf-30826bc42048'),
    ('26/719', '892c342e-0136-4e90-9f75-1b63b5dcbdf6')
  ) v(quote, person)
 WHERE c.id = w.client_id AND c.name = 'MARS MM' AND trim(w.quote_number) = v.quote AND w.supervisor_id IS NULL;
UPDATE works w SET supervisor_id = '26d04cc6-bad3-440b-923c-8dc414f9403b'
  FROM clients c
 WHERE c.id = w.client_id AND c.name = 'MARS MM' AND w.supervisor_id IS NULL
   AND w.name IN ('Adc - Ciclfiltro MT', 'Adc - Curva HRCI', 'Adc - Ciclofiltro MA/MT', 'Adc - Sala de Ar Limpo', 'Adc - Ciclofilto Prep/HRCI Wet', 'Adc - Limpeza Apoio Wet', 'Adc - Telhadista');

CREATE OR REPLACE FUNCTION public.rdo_pending_list(_today date DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date)
 RETURNS TABLE (user_id uuid, work_id uuid, work_name text, client_name text, report_date date)
 LANGUAGE sql STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH days AS (
    SELECT d::date AS d
      FROM generate_series(_today - CASE extract(isodow FROM _today)::int WHEN 1 THEN 3 WHEN 2 THEN 1 WHEN 3 THEN 1 WHEN 4 THEN 1 WHEN 5 THEN 1 ELSE 0 END,
                           _today - 1, interval '1 day') d
     WHERE extract(isodow FROM _today) BETWEEN 1 AND 5
  ), act AS (
    SELECT ds.schedule_date AS d, w.id AS work_id, w.name AS work_name, w.client_id, c.name AS client_name
      FROM daily_allocations a
      JOIN daily_schedules ds ON ds.id = a.schedule_id
      JOIN days ON days.d = ds.schedule_date
      JOIN works w ON w.id = a.work_id AND NOT w.rdo_general
      LEFT JOIN clients c ON c.id = w.client_id
     WHERE upper(coalesce(c.name, '')) NOT IN ('ADM', 'COMERCIAL')
       AND upper(trim(w.name)) <> 'ADMINISTRATIVO' -- serviço Administrativo (MARS MM) não faz RDO (pedido do usuário, 22/12)
     GROUP BY ds.schedule_date, w.id, w.name, w.client_id, c.name
    -- TRÊS CORAÇÕES só com mais de 2 colaboradores no serviço no dia (pedido do usuário, 22/12).
    HAVING upper(coalesce(c.name, '')) <> 'TRÊS CORAÇÕES' OR count(DISTINCT a.collaborator_id) > 2
  ), pend AS (
    SELECT act.* FROM act
     WHERE NOT EXISTS (SELECT 1 FROM rdos r WHERE r.work_id = act.work_id AND r.report_date = act.d)
       AND NOT EXISTS (SELECT 1 FROM rdos r JOIN works g ON g.id = r.work_id AND g.rdo_general
                        WHERE g.client_id = act.client_id AND r.report_date = act.d)
  ), resp AS ( -- usuários do encarregado e do gestor cadastrados no serviço
    SELECT w.id AS work_id, w.supervisor_id, public.purchase_user_of_collaborator(w.supervisor_id) AS foreman, public.purchase_user_of_collaborator(w.manager_id) AS manager
      FROM works w WHERE w.id IN (SELECT work_id FROM pend)
  ), last_resp AS (
    SELECT DISTINCT ON (r.work_id) r.work_id, r.user_id
      FROM rdos r JOIN users_profiles u ON u.id = r.user_id AND u.active
     WHERE r.work_id IN (SELECT work_id FROM pend)
     ORDER BY r.work_id, r.report_date DESC, r.created_at DESC
  )
  SELECT DISTINCT x.u, p.work_id, p.work_name, p.client_name, p.d
    FROM pend p JOIN resp s ON s.work_id = p.work_id LEFT JOIN last_resp l ON l.work_id = p.work_id
   CROSS JOIN LATERAL (
     SELECT s.foreman AS u WHERE coalesce(p.client_name, '') <> 'PATIO' OR EXISTS (
       SELECT 1 FROM daily_allocations a JOIN daily_schedules ds ON ds.id = a.schedule_id
        WHERE a.work_id = p.work_id AND a.collaborator_id = s.supervisor_id AND ds.schedule_date = p.d)
     UNION SELECT l.user_id WHERE coalesce(p.client_name, '') <> 'PATIO'
     UNION SELECT s.manager WHERE s.foreman IS NULL AND l.user_id IS NULL AND coalesce(p.client_name, '') <> 'PATIO'
   ) x
   WHERE x.u IS NOT NULL
$function$;
REVOKE ALL ON FUNCTION public.rdo_pending_list(date) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.rdo_pending_notify(_today date DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date)
 RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE g record; _id uuid; n int := 0;
BEGIN
  FOR g IN
    SELECT l.user_id, count(*) AS qty,
           string_agg(coalesce(l.client_name || ' · ', '') || l.work_name || ' (' || to_char(l.report_date, 'DD/MM') || ')',
                      E'\n' ORDER BY l.report_date, l.client_name, l.work_name) AS lista
      FROM public.rdo_pending_list(_today) l
     GROUP BY l.user_id
  LOOP
    _id := public.notify_user(g.user_id, 'rdo', 'rdo_pendente',
      CASE WHEN g.qty = 1 THEN 'RDO pendente' ELSE g.qty || ' RDOs pendentes' END,
      'Serviço com atividade e sem RDO:' || E'\n' || g.lista,
      '/externo/relatorio-diario', NULL, NULL, NULL,
      'rdo_pendente:' || g.user_id || ':' || _today);
    IF _id IS NOT NULL THEN
      -- Push e WhatsApp sempre, mesmo sem ligar nas preferências.
      INSERT INTO notification_deliveries (notification_id, channel) VALUES (_id, 'push'), (_id, 'whatsapp')
      ON CONFLICT (notification_id, channel) DO NOTHING;
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END $function$;
REVOKE ALL ON FUNCTION public.rdo_pending_notify(date) FROM public, anon, authenticated;
