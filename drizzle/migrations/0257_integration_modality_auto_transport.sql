-- Integração presencial ou online, com transporte automático para as presenciais (pedido do usuário em 08/12/2026:
-- "quando agendar integração, perguntar se é presencial ou online; se for presencial, já escalar os carros de acordo
-- com a quantidade de pessoas na aba Transporte").
--
-- appointments.modality: 'presencial' | 'online' (só integração). As integrações que já existiam ficam presenciais.
-- vehicle_schedules.auto_integration: carro criado sozinho para integração; pode ser desfeito sozinho quando
-- o agendamento é cancelado, remarcado ou vira online.
--
-- plan_integration_transport(data, cliente), chamado pelo gatilho dos agendamentos e pela tela depois de agendar:
--   0. carro automático sem motorista: promove um passageiro motorista; carro automático vazio sem motorista é apagado.
--   1. quem tem "Pagar VT" vai como Próprio (transport_passengers sem carro).
--   2. os demais ocupam primeiro os lugares livres dos carros que já vão para o cliente nesse dia (quem não dirige primeiro).
--   3. sobrando gente, cria um carro: motorista = alguém do grupo com is_driver e CNH válida (o que mais dirigiu nos
--      últimos 60 dias primeiro); veículo = Carro/Van livre no dia (fora manutenção, inativo, Logística), o menor que
--      leva todo mundo ou, se nenhum leva, o maior; empate = o que o motorista mais usou. Repete enquanto der.
--   Quem não couber fica sem transporte e aparece nos Avisos da Programação.
-- Só mexe em datas de hoje em diante.

ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS modality text;
ALTER TABLE public.appointments DROP CONSTRAINT IF EXISTS appointments_modality_check;
ALTER TABLE public.appointments ADD CONSTRAINT appointments_modality_check CHECK (modality IS NULL OR modality IN ('presencial', 'online'));
UPDATE public.appointments SET modality = 'presencial' WHERE type = 'integracao' AND modality IS NULL;

ALTER TABLE public.vehicle_schedules ADD COLUMN IF NOT EXISTS auto_integration boolean NOT NULL DEFAULT false;

-- Resumo do transporte do cliente no dia, para a mensagem depois de agendar.
CREATE OR REPLACE FUNCTION public.integration_transport_summary(_date date, _client_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'cars', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'plate', v.plate, 'model', v.model, 'auto', vs.auto_integration,
               'driver', d.full_name,
               'passengers', coalesce((SELECT jsonb_agg(c.full_name ORDER BY c.full_name) FROM transport_passengers tp
                                        JOIN collaborators c ON c.id = tp.collaborator_id
                                       WHERE tp.vehicle_schedule_id = vs.id AND tp.client_id = _client_id), '[]'::jsonb))
             ORDER BY v.plate)
        FROM vehicle_schedules vs JOIN vehicles v ON v.id = vs.vehicle_id LEFT JOIN collaborators d ON d.id = vs.driver_id
       WHERE vs.schedule_date = _date AND NOT vs.is_maintenance
         AND (vs.client_id = _client_id OR _client_id::text = ANY (vs.extra_client_ids))), '[]'::jsonb),
    'own', coalesce((SELECT jsonb_agg(c.full_name ORDER BY c.full_name) FROM transport_passengers tp JOIN collaborators c ON c.id = tp.collaborator_id
                      WHERE tp.schedule_date = _date AND tp.client_id = _client_id AND tp.vehicle_schedule_id IS NULL), '[]'::jsonb),
    'pending', coalesce((
      SELECT jsonb_agg(DISTINCT c.full_name) FROM appointments a JOIN collaborators c ON c.id = a.collaborator_id
       WHERE a.type = 'integracao' AND a.client_id = _client_id AND a.scheduled_date = _date AND a.status = 'agendado'
         AND coalesce(a.modality, 'presencial') = 'presencial'
         AND NOT EXISTS (SELECT 1 FROM transport_passengers tp WHERE tp.schedule_date = _date AND tp.client_id = _client_id AND tp.collaborator_id = a.collaborator_id)
         AND NOT EXISTS (SELECT 1 FROM vehicle_schedules vs WHERE vs.schedule_date = _date
                          AND (vs.driver_id = a.collaborator_id OR a.collaborator_id::text = ANY (vs.extra_driver_ids)))), '[]'::jsonb));
$function$;
GRANT EXECUTE ON FUNCTION public.integration_transport_summary(date, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.plan_integration_transport(_date date, _client_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  car record; p record; drv uuid; veh record; vs_id uuid; free int; need int; km numeric; guard int := 0;
BEGIN
  IF _date IS NULL OR _client_id IS NULL THEN RETURN NULL; END IF;
  IF auth.uid() IS NOT NULL AND NOT public.can_write() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  IF _date < current_date THEN RETURN public.integration_transport_summary(_date, _client_id); END IF;
  PERFORM pg_advisory_xact_lock(hashtext('integ-transport:' || _client_id::text || ':' || _date::text));

  CREATE TEMP TABLE IF NOT EXISTS _itp_pending (collaborator_id uuid PRIMARY KEY, is_driver boolean, cnh_ok boolean, own boolean, drove int, name text) ON COMMIT DROP;

  -- 0. Carros automáticos deste cliente/dia: sem motorista, promove um passageiro motorista; vazio e sem motorista, apaga.
  FOR car IN SELECT vs.id FROM vehicle_schedules vs
              WHERE vs.schedule_date = _date AND vs.client_id = _client_id AND vs.auto_integration AND vs.driver_id IS NULL LOOP
    SELECT tp.collaborator_id INTO drv FROM transport_passengers tp JOIN collaborators c ON c.id = tp.collaborator_id
     WHERE tp.vehicle_schedule_id = car.id AND c.is_driver AND c.status = 'active'
       AND (c.driver_license_expiry IS NULL OR c.driver_license_expiry >= _date)
     ORDER BY c.full_name LIMIT 1;
    IF drv IS NOT NULL THEN
      UPDATE vehicle_schedules SET driver_id = drv, driver_bonus = public.driver_bonus_default(drv), updated_at = now() WHERE id = car.id;
      DELETE FROM transport_passengers WHERE schedule_date = _date AND client_id = _client_id AND collaborator_id = drv;
    ELSIF NOT EXISTS (SELECT 1 FROM transport_passengers tp WHERE tp.vehicle_schedule_id = car.id) THEN
      DELETE FROM vehicle_schedules WHERE id = car.id;
    END IF;
  END LOOP;

  -- Quem vai presencial e ainda não tem lugar (nem é motorista de algum carro no dia).
  DELETE FROM _itp_pending;
  INSERT INTO _itp_pending
  SELECT DISTINCT ON (a.collaborator_id) a.collaborator_id, coalesce(c.is_driver, false),
         c.driver_license_expiry IS NULL OR c.driver_license_expiry >= _date, a.pays_transport_voucher,
         (SELECT count(*) FROM vehicle_schedules x WHERE x.driver_id = a.collaborator_id AND x.schedule_date BETWEEN _date - 60 AND _date)::int,
         c.full_name
    FROM appointments a JOIN collaborators c ON c.id = a.collaborator_id
   WHERE a.type = 'integracao' AND a.client_id = _client_id AND a.scheduled_date = _date AND a.status = 'agendado'
     AND coalesce(a.modality, 'presencial') = 'presencial'
     AND NOT EXISTS (SELECT 1 FROM transport_passengers tp WHERE tp.schedule_date = _date AND tp.client_id = _client_id AND tp.collaborator_id = a.collaborator_id)
     AND NOT EXISTS (SELECT 1 FROM vehicle_schedules vs WHERE vs.schedule_date = _date
                      AND (vs.driver_id = a.collaborator_id OR a.collaborator_id::text = ANY (vs.extra_driver_ids)))
   ORDER BY a.collaborator_id, a.pays_transport_voucher DESC;

  -- 1. Pagar VT: vai por conta (Próprio).
  INSERT INTO transport_passengers (schedule_date, client_id, vehicle_schedule_id, collaborator_id, trip)
  SELECT _date, _client_id, NULL, collaborator_id, 1 FROM _itp_pending WHERE own
  ON CONFLICT (schedule_date, client_id, collaborator_id) DO NOTHING;
  DELETE FROM _itp_pending WHERE own;

  -- 2. Lugares livres nos carros que já vão para o cliente (1ª viagem; o motorista ocupa um lugar).
  FOR car IN SELECT vs.id, v.passenger_capacity cap FROM vehicle_schedules vs JOIN vehicles v ON v.id = vs.vehicle_id
              WHERE vs.schedule_date = _date AND NOT vs.is_maintenance AND NOT coalesce(vs.is_external, false)
                AND (vs.client_id = _client_id OR _client_id::text = ANY (vs.extra_client_ids))
                AND coalesce(v.passenger_capacity, 0) > 1
              ORDER BY vs.auto_integration DESC, v.plate LOOP
    SELECT car.cap - 1 - count(*) INTO free FROM transport_passengers tp WHERE tp.vehicle_schedule_id = car.id AND tp.trip = 1;
    FOR p IN SELECT collaborator_id FROM _itp_pending ORDER BY is_driver, name LIMIT greatest(free, 0) LOOP
      INSERT INTO transport_passengers (schedule_date, client_id, vehicle_schedule_id, collaborator_id, trip)
      VALUES (_date, _client_id, car.id, p.collaborator_id, 1)
      ON CONFLICT (schedule_date, client_id, collaborator_id) DO UPDATE SET vehicle_schedule_id = EXCLUDED.vehicle_schedule_id, trip = 1;
      DELETE FROM _itp_pending WHERE collaborator_id = p.collaborator_id;
    END LOOP;
  END LOOP;

  -- 3. Carros novos com motorista do próprio grupo.
  SELECT coalesce(distance_km, 0) INTO km FROM clients WHERE id = _client_id;
  LOOP
    guard := guard + 1;
    EXIT WHEN guard > 20;
    SELECT count(*) INTO need FROM _itp_pending;
    EXIT WHEN need = 0;
    SELECT collaborator_id INTO drv FROM _itp_pending WHERE is_driver AND cnh_ok ORDER BY drove DESC, name LIMIT 1;
    EXIT WHEN drv IS NULL;
    SELECT v.id, v.passenger_capacity cap INTO veh FROM vehicles v
     WHERE v.type IN ('Carro', 'Van') AND NOT coalesce(v.assign_by_work, false)
       AND v.status::text NOT IN ('maintenance', 'inactive') AND coalesce(v.passenger_capacity, 0) > 1
       AND NOT EXISTS (SELECT 1 FROM vehicle_schedules x WHERE x.vehicle_id = v.id AND x.schedule_date = _date)
       AND NOT EXISTS (SELECT 1 FROM log_demands l WHERE l.vehicle_id = v.id AND l.scheduled_date = _date AND coalesce(l.status, '') <> 'cancelada')
     ORDER BY (v.passenger_capacity >= need) DESC,
              CASE WHEN v.passenger_capacity >= need THEN v.passenger_capacity ELSE -v.passenger_capacity END,
              (SELECT count(*) FROM vehicle_schedules x WHERE x.vehicle_id = v.id AND x.driver_id = drv AND x.schedule_date BETWEEN _date - 60 AND _date) DESC,
              v.plate
     LIMIT 1;
    EXIT WHEN NOT FOUND;
    PERFORM pg_advisory_xact_lock(hashtext('veh:' || veh.id::text || ':' || _date::text));
    INSERT INTO vehicle_schedules (schedule_date, vehicle_id, driver_id, client_id, km, driver_bonus, auto_integration, notes)
    VALUES (_date, veh.id, drv, _client_id, km, public.driver_bonus_default(drv), true, 'Integração')
    RETURNING id INTO vs_id;
    DELETE FROM _itp_pending WHERE collaborator_id = drv;
    FOR p IN SELECT collaborator_id FROM _itp_pending ORDER BY is_driver, name LIMIT greatest(veh.cap - 1, 0) LOOP
      INSERT INTO transport_passengers (schedule_date, client_id, vehicle_schedule_id, collaborator_id, trip)
      VALUES (_date, _client_id, vs_id, p.collaborator_id, 1)
      ON CONFLICT (schedule_date, client_id, collaborator_id) DO UPDATE SET vehicle_schedule_id = EXCLUDED.vehicle_schedule_id, trip = 1;
      DELETE FROM _itp_pending WHERE collaborator_id = p.collaborator_id;
    END LOOP;
    drv := NULL;
  END LOOP;

  RETURN public.integration_transport_summary(_date, _client_id);
END $function$;
GRANT EXECUTE ON FUNCTION public.plan_integration_transport(date, uuid) TO authenticated;

-- Tira a pessoa do transporte da integração (cancelada, remarcada, outro cliente ou online), se não tiver outro motivo
-- para ir ao cliente no dia (outra integração presencial ou escalação). Motorista de carro automático sai do volante.
CREATE OR REPLACE FUNCTION public.release_integration_transport(_date date, _client_id uuid, _collaborator_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF _date IS NULL OR _client_id IS NULL OR _date < current_date THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM appointments a WHERE a.type = 'integracao' AND a.client_id = _client_id AND a.scheduled_date = _date
              AND a.collaborator_id = _collaborator_id AND a.status = 'agendado' AND coalesce(a.modality, 'presencial') = 'presencial') THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM daily_allocations da JOIN daily_schedules s ON s.id = da.schedule_id JOIN works w ON w.id = da.work_id
              WHERE s.schedule_date = _date AND da.collaborator_id = _collaborator_id AND w.client_id = _client_id) THEN RETURN; END IF;
  DELETE FROM transport_passengers WHERE schedule_date = _date AND client_id = _client_id AND collaborator_id = _collaborator_id;
  UPDATE vehicle_schedules SET driver_id = NULL, driver_bonus = false, updated_at = now()
   WHERE schedule_date = _date AND client_id = _client_id AND auto_integration AND driver_id = _collaborator_id;
END $function$;

CREATE OR REPLACE FUNCTION public.trg_appointments_integration_transport()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE changed boolean := false;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.type = 'integracao' AND OLD.client_id IS NOT NULL THEN
    changed := TG_OP = 'DELETE'
      OR NEW.status IS DISTINCT FROM OLD.status OR NEW.scheduled_date IS DISTINCT FROM OLD.scheduled_date
      OR NEW.client_id IS DISTINCT FROM OLD.client_id OR NEW.modality IS DISTINCT FROM OLD.modality
      OR NEW.pays_transport_voucher IS DISTINCT FROM OLD.pays_transport_voucher OR NEW.type IS DISTINCT FROM OLD.type;
    IF changed AND (TG_OP = 'DELETE' OR NEW.status = 'cancelado' OR NEW.status = 'agendado') THEN
      PERFORM public.release_integration_transport(OLD.scheduled_date, OLD.client_id, OLD.collaborator_id);
      -- Mudou só o VT: o lugar é refeito abaixo.
      IF TG_OP = 'UPDATE' AND NEW.pays_transport_voucher IS DISTINCT FROM OLD.pays_transport_voucher
         AND NEW.scheduled_date = OLD.scheduled_date AND NEW.client_id = OLD.client_id THEN
        DELETE FROM transport_passengers WHERE schedule_date = OLD.scheduled_date AND client_id = OLD.client_id AND collaborator_id = OLD.collaborator_id;
      END IF;
      PERFORM public.plan_integration_transport(OLD.scheduled_date, OLD.client_id);
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF NEW.type = 'integracao' AND NEW.client_id IS NOT NULL AND NEW.status = 'agendado'
     AND coalesce(NEW.modality, 'presencial') = 'presencial' AND (TG_OP = 'INSERT' OR changed) THEN
    PERFORM public.plan_integration_transport(NEW.scheduled_date, NEW.client_id);
  END IF;
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS trg_appointments_integration_transport ON public.appointments;
CREATE TRIGGER trg_appointments_integration_transport
AFTER INSERT OR UPDATE OR DELETE ON public.appointments
FOR EACH ROW EXECUTE FUNCTION public.trg_appointments_integration_transport();
