-- Montar Transporte: em casos excepcionais o mesmo carro faz 2 (ou mais) viagens no dia, em horários diferentes.
-- O carro continua sendo UM vehicle_schedules (a grade da Transporte não muda); cada viagem extra é uma linha em
-- transport_trips (por carro do dia + cliente) e o passageiro guarda em qual viagem vai (transport_passengers.trip).
-- A viagem 1 existe sempre; uma linha com trip = 1 só guarda o horário dela.
-- Pedido do usuário em 05/12/2026.
ALTER TABLE public.transport_passengers ADD COLUMN IF NOT EXISTS trip smallint NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS public.transport_trips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_schedule_id uuid NOT NULL REFERENCES public.vehicle_schedules(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  trip smallint NOT NULL CHECK (trip BETWEEN 1 AND 4),
  label text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (vehicle_schedule_id, client_id, trip)
);
ALTER TABLE public.transport_trips ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS transport_trips_select ON public.transport_trips;
CREATE POLICY transport_trips_select ON public.transport_trips FOR SELECT USING (public.can_access_client(client_id));
GRANT SELECT ON public.transport_trips TO authenticated;
GRANT ALL ON public.transport_trips TO service_role;

-- Passageiro agora vai numa viagem do carro (_trip, padrão 1).
DROP FUNCTION IF EXISTS public.set_transport_passenger(date, uuid, uuid, uuid, boolean);
CREATE OR REPLACE FUNCTION public.set_transport_passenger(_date date, _client_id uuid, _vs_id uuid, _collaborator_id uuid, _remove boolean DEFAULT false, _trip smallint DEFAULT 1)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE sid uuid; t smallint := CASE WHEN _vs_id IS NULL THEN 1 ELSE greatest(coalesce(_trip, 1), 1) END;
BEGIN
  IF NOT public.can_access_client(_client_id) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  SELECT id INTO sid FROM daily_schedules WHERE schedule_date = _date;
  IF _remove THEN
    DELETE FROM transport_passengers WHERE schedule_date = _date AND client_id = _client_id AND collaborator_id = _collaborator_id;
  ELSE
    INSERT INTO transport_passengers (schedule_date, client_id, vehicle_schedule_id, collaborator_id, trip)
    VALUES (_date, _client_id, _vs_id, _collaborator_id, t)
    ON CONFLICT (schedule_date, client_id, collaborator_id) DO UPDATE SET vehicle_schedule_id = EXCLUDED.vehicle_schedule_id, trip = EXCLUDED.trip;
  END IF;
  IF sid IS NOT NULL THEN
    UPDATE daily_allocations a SET vt_override = CASE WHEN NOT _remove AND _vs_id IS NULL THEN true ELSE NULL END
    FROM works w WHERE a.schedule_id = sid AND a.collaborator_id = _collaborator_id AND w.id = a.work_id AND w.client_id = _client_id;
  END IF;
END $function$;
GRANT EXECUTE ON FUNCTION public.set_transport_passenger(date, uuid, uuid, uuid, boolean, smallint) TO authenticated;

-- Duplica o carro (nova viagem) para este cliente. Devolve o número da viagem criada.
CREATE OR REPLACE FUNCTION public.transport_add_trip(_vs_id uuid, _client_id uuid)
 RETURNS smallint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n smallint;
BEGIN
  IF NOT public.can_access_client(_client_id) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  IF NOT EXISTS (SELECT 1 FROM vehicle_schedules WHERE id = _vs_id AND (client_id = _client_id OR _client_id::text = ANY(extra_client_ids))) THEN
    RAISE EXCEPTION 'Carro não atende este cliente neste dia';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('trip:' || _vs_id::text || ':' || _client_id::text));
  SELECT greatest(coalesce(max(trip), 1), 1) + 1 INTO n FROM transport_trips WHERE vehicle_schedule_id = _vs_id AND client_id = _client_id;
  IF n > 4 THEN RAISE EXCEPTION 'Limite de 4 viagens por carro'; END IF;
  INSERT INTO transport_trips (vehicle_schedule_id, client_id, trip) VALUES (_vs_id, _client_id, n);
  RETURN n;
END $function$;
GRANT EXECUTE ON FUNCTION public.transport_add_trip(uuid, uuid) TO authenticated;

-- Tira uma viagem extra: quem estava nela volta para "Sem transporte" e as viagens seguintes descem um número.
CREATE OR REPLACE FUNCTION public.transport_remove_trip(_vs_id uuid, _client_id uuid, _trip smallint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d date;
BEGIN
  IF NOT public.can_access_client(_client_id) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  IF _trip IS NULL OR _trip < 2 THEN RAISE EXCEPTION 'A primeira viagem não pode ser removida'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('trip:' || _vs_id::text || ':' || _client_id::text));
  SELECT schedule_date INTO d FROM vehicle_schedules WHERE id = _vs_id;
  DELETE FROM transport_passengers WHERE schedule_date = d AND client_id = _client_id AND vehicle_schedule_id = _vs_id AND trip = _trip;
  UPDATE transport_passengers SET trip = trip - 1 WHERE schedule_date = d AND client_id = _client_id AND vehicle_schedule_id = _vs_id AND trip > _trip;
  DELETE FROM transport_trips WHERE vehicle_schedule_id = _vs_id AND client_id = _client_id AND trip = _trip;
  UPDATE transport_trips SET trip = trip - 1 WHERE vehicle_schedule_id = _vs_id AND client_id = _client_id AND trip > _trip;
END $function$;
GRANT EXECUTE ON FUNCTION public.transport_remove_trip(uuid, uuid, smallint) TO authenticated;

-- Horário (texto livre) de uma viagem do carro, para o texto do transporte.
CREATE OR REPLACE FUNCTION public.transport_set_trip_label(_vs_id uuid, _client_id uuid, _trip smallint, _label text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.can_access_client(_client_id) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  IF _trip IS NULL OR _trip < 1 OR _trip > 4 THEN RAISE EXCEPTION 'Viagem inválida'; END IF;
  IF _trip > 1 AND NOT EXISTS (SELECT 1 FROM transport_trips WHERE vehicle_schedule_id = _vs_id AND client_id = _client_id AND trip = _trip) THEN
    RAISE EXCEPTION 'Viagem não encontrada';
  END IF;
  INSERT INTO transport_trips (vehicle_schedule_id, client_id, trip, label) VALUES (_vs_id, _client_id, _trip, nullif(trim(_label), ''))
  ON CONFLICT (vehicle_schedule_id, client_id, trip) DO UPDATE SET label = EXCLUDED.label;
END $function$;
GRANT EXECUTE ON FUNCTION public.transport_set_trip_label(uuid, uuid, smallint, text) TO authenticated;

-- "Dia anterior" mantém a viagem só quando o carro de hoje também tem essa viagem; senão vai na viagem 1.
CREATE OR REPLACE FUNCTION public.copy_transport_prev(_client_id uuid, _date date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE prev date; wd int; n int := 0; sid uuid; r record; vs uuid; t smallint;
BEGIN
  IF NOT public.can_access_client(_client_id) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  wd := extract(dow from _date);
  prev := _date - CASE WHEN wd = 1 THEN 3 ELSE 1 END;
  SELECT id INTO sid FROM daily_schedules WHERE schedule_date = _date;
  IF sid IS NULL THEN RETURN 0; END IF;
  FOR r IN
    SELECT tp.collaborator_id, pv.vehicle_id, tp.vehicle_schedule_id, tp.trip
    FROM transport_passengers tp LEFT JOIN vehicle_schedules pv ON pv.id = tp.vehicle_schedule_id
    WHERE tp.schedule_date = prev AND tp.client_id = _client_id
      AND EXISTS (SELECT 1 FROM daily_allocations a JOIN works w ON w.id = a.work_id
                  WHERE a.schedule_id = sid AND a.collaborator_id = tp.collaborator_id AND w.client_id = _client_id)
      AND NOT EXISTS (SELECT 1 FROM transport_passengers x WHERE x.schedule_date = _date AND x.client_id = _client_id AND x.collaborator_id = tp.collaborator_id)
  LOOP
    vs := NULL;
    t := 1;
    IF r.vehicle_schedule_id IS NOT NULL THEN
      SELECT id INTO vs FROM vehicle_schedules WHERE schedule_date = _date AND vehicle_id = r.vehicle_id
        AND (client_id = _client_id OR _client_id::text = ANY(extra_client_ids))
        AND driver_id IS DISTINCT FROM r.collaborator_id LIMIT 1;
      IF vs IS NULL THEN CONTINUE; END IF;
      IF r.trip > 1 AND EXISTS (SELECT 1 FROM transport_trips WHERE vehicle_schedule_id = vs AND client_id = _client_id AND trip = r.trip) THEN
        t := r.trip;
      END IF;
    END IF;
    PERFORM public.set_transport_passenger(_date, _client_id, vs, r.collaborator_id, false, t);
    n := n + 1;
  END LOOP;
  RETURN n;
END $function$;
