-- Transporte automático da integração (0257/0260/0261), pedido do usuário em 09/12/2026: "os que vão para a Unilever vão
-- no carro junto com o Alan". Os lugares livres passam a ser preenchidos primeiro no carro de quem já vai ao cliente
-- sem estar na integração (motorista da equipe/visita), depois nos carros dirigidos por quem está na integração.
-- Em seguida monta o transporte das integrações já agendadas (de amanhã em diante; hoje já está montado) que precisam de transporte:
-- os carros já existiam na Transporte, mas ninguém estava como passageiro.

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
  DELETE FROM _itp_pending WHERE true;
  INSERT INTO _itp_pending
  SELECT DISTINCT ON (a.collaborator_id) a.collaborator_id, coalesce(c.is_driver, false),
         c.driver_license_expiry IS NULL OR c.driver_license_expiry >= _date, a.pays_transport_voucher,
         (SELECT count(*) FROM vehicle_schedules x WHERE x.driver_id = a.collaborator_id AND x.schedule_date BETWEEN _date - 60 AND _date)::int,
         c.full_name
    FROM appointments a JOIN collaborators c ON c.id = a.collaborator_id
   WHERE a.type = 'integracao' AND a.client_id = _client_id AND a.scheduled_date = _date AND a.status = 'agendado'
     AND a.needs_transport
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
              -- Primeiro o carro de quem já vai ao cliente sem estar na integração (ex.: Alan na Unilever), depois os outros.
              ORDER BY EXISTS (SELECT 1 FROM appointments x WHERE x.type = 'integracao' AND x.client_id = _client_id
                                  AND x.scheduled_date = _date AND x.status = 'agendado' AND x.collaborator_id = vs.driver_id),
                       vs.auto_integration DESC, v.plate LOOP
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

SELECT public.plan_integration_transport(x.scheduled_date, x.client_id)
  FROM (SELECT DISTINCT scheduled_date, client_id FROM public.appointments
         WHERE type = 'integracao' AND status = 'agendado' AND needs_transport AND client_id IS NOT NULL
           AND scheduled_date > current_date) x
 ORDER BY x.scheduled_date;
