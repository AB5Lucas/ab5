-- Transporte montado acompanha o motorista quando o carro da obra é trocado.
-- Antes: os passageiros ficavam presos à linha do carro (vehicle_schedules) e eram apagados junto com ela
-- (FK ON DELETE CASCADE) ou ficavam no carro antigo quando o motorista trocava de carro.
-- Agora:
--   * ao apagar a linha de um carro, ou trocar o motorista dela, os passageiros vão para o "estacionamento"
--     (transport_passengers_parked), guardados com o motorista, a data e o cliente;
--   * em seguida, e sempre que um carro do mesmo dia recebe esse motorista, eles voltam para o carro novo do
--     motorista, desde que o carro atenda o cliente do passageiro (cliente principal ou extra).
-- Quem já foi colocado à mão em outro carro no mesmo dia e cliente continua onde está (ON CONFLICT DO NOTHING).

CREATE TABLE IF NOT EXISTS public.transport_passengers_parked (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_date date NOT NULL,
  driver_id uuid NOT NULL,
  client_id uuid NOT NULL,
  collaborator_id uuid NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  trip smallint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS transport_passengers_parked_date_driver_idx
  ON public.transport_passengers_parked (schedule_date, driver_id);
-- Só as funções abaixo (SECURITY DEFINER) usam a tabela.
ALTER TABLE public.transport_passengers_parked ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.transport_park_passengers(_vs uuid, _driver uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM transport_passengers_parked WHERE schedule_date < current_date - 30;
  DELETE FROM transport_passengers_parked k
   USING transport_passengers p
   WHERE p.vehicle_schedule_id = _vs
     AND k.schedule_date = p.schedule_date AND k.client_id = p.client_id AND k.collaborator_id = p.collaborator_id;
  INSERT INTO transport_passengers_parked (schedule_date, driver_id, client_id, collaborator_id, sort_order, trip)
  SELECT p.schedule_date, _driver, p.client_id, p.collaborator_id, p.sort_order, p.trip
    FROM transport_passengers p WHERE p.vehicle_schedule_id = _vs;
  DELETE FROM transport_passengers WHERE vehicle_schedule_id = _vs;
END $$;

CREATE OR REPLACE FUNCTION public.transport_restore_passengers(_date date, _driver uuid, _except uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id, client_id, extra_client_ids FROM vehicle_schedules
            WHERE schedule_date = _date AND driver_id = _driver AND id IS DISTINCT FROM _except
            ORDER BY created_at, id LOOP
    INSERT INTO transport_passengers (schedule_date, client_id, vehicle_schedule_id, collaborator_id, sort_order, trip)
    SELECT k.schedule_date, k.client_id, r.id, k.collaborator_id, k.sort_order, k.trip
      FROM transport_passengers_parked k
     WHERE k.schedule_date = _date AND k.driver_id = _driver
       AND (k.client_id = r.client_id OR k.client_id::text = ANY (coalesce(r.extra_client_ids, '{}')))
    ON CONFLICT (schedule_date, client_id, collaborator_id) DO NOTHING;
    DELETE FROM transport_passengers_parked k
     WHERE k.schedule_date = _date AND k.driver_id = _driver
       AND (k.client_id = r.client_id OR k.client_id::text = ANY (coalesce(r.extra_client_ids, '{}')));
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.vehicle_schedules_passengers_follow_driver()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.driver_id IS NOT NULL THEN
      PERFORM transport_park_passengers(OLD.id, OLD.driver_id);
      PERFORM transport_restore_passengers(OLD.schedule_date, OLD.driver_id, OLD.id);
    END IF;
    RETURN OLD;
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.driver_id IS NOT NULL THEN
      PERFORM transport_restore_passengers(NEW.schedule_date, NEW.driver_id, NULL);
    END IF;
  ELSE
    IF NEW.driver_id IS DISTINCT FROM OLD.driver_id THEN
      IF OLD.driver_id IS NOT NULL THEN
        PERFORM transport_park_passengers(NEW.id, OLD.driver_id);
        PERFORM transport_restore_passengers(NEW.schedule_date, OLD.driver_id, NEW.id);
      END IF;
      IF NEW.driver_id IS NOT NULL THEN
        PERFORM transport_restore_passengers(NEW.schedule_date, NEW.driver_id, NULL);
      END IF;
    ELSIF NEW.driver_id IS NOT NULL
      AND (NEW.client_id IS DISTINCT FROM OLD.client_id OR NEW.extra_client_ids IS DISTINCT FROM OLD.extra_client_ids) THEN
      PERFORM transport_restore_passengers(NEW.schedule_date, NEW.driver_id, NULL);
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- "a_" no nome: roda antes de trg_vehicle_schedules_drop_stale_passengers (gatilhos AFTER rodam em ordem alfabética),
-- para guardar os passageiros antes que a troca de cliente os descarte.
DROP TRIGGER IF EXISTS trg_vehicle_schedules_a_follow_driver ON public.vehicle_schedules;
CREATE TRIGGER trg_vehicle_schedules_a_follow_driver
  AFTER INSERT OR UPDATE ON public.vehicle_schedules
  FOR EACH ROW EXECUTE FUNCTION public.vehicle_schedules_passengers_follow_driver();
DROP TRIGGER IF EXISTS trg_vehicle_schedules_a_follow_driver_del ON public.vehicle_schedules;
CREATE TRIGGER trg_vehicle_schedules_a_follow_driver_del
  BEFORE DELETE ON public.vehicle_schedules
  FOR EACH ROW EXECUTE FUNCTION public.vehicle_schedules_passengers_follow_driver();
