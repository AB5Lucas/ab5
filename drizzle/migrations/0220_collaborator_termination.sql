-- Data de demissão: ao inativar o colaborador, o cadastro pede a data. A partir dela (inclusive) a pessoa sai de
-- todas as escalações: Programação (daily_allocations e quadros daily_status_entries), VT/prêmio por pessoa,
-- passageiro e motorista do transporte (vehicle_schedules principal e extras, transport_allocations) e equipe base
-- das obras (work_base_teams termina na véspera). Dias antes da demissão ficam como estão (RDO, VT e custos).
-- Depois da data ninguém consegue escalá-la de novo (gatilho em daily_allocations).
ALTER TABLE public.collaborators ADD COLUMN IF NOT EXISTS termination_date date;

CREATE OR REPLACE FUNCTION public.collaborator_apply_termination(_collaborator_id uuid, _date date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  cid text := _collaborator_id::text;
BEGIN
  IF _collaborator_id IS NULL OR _date IS NULL THEN RETURN; END IF;

  DELETE FROM public.daily_allocations a USING public.daily_schedules s
    WHERE a.schedule_id = s.id AND a.collaborator_id = _collaborator_id AND s.schedule_date >= _date;
  DELETE FROM public.daily_status_entries e USING public.daily_schedules s
    WHERE e.schedule_id = s.id AND e.collaborator_id = _collaborator_id AND s.schedule_date >= _date;
  DELETE FROM public.schedule_person_vt p USING public.daily_schedules s
    WHERE p.schedule_id = s.id AND p.collaborator_id = _collaborator_id AND s.schedule_date >= _date;
  DELETE FROM public.transport_passengers
    WHERE collaborator_id = _collaborator_id AND schedule_date >= _date;
  DELETE FROM public.integration_service_choices
    WHERE collaborator_id = _collaborator_id AND schedule_date >= _date;

  UPDATE public.transport_allocations t SET driver_id = NULL, updated_at = now()
    FROM public.daily_schedules s
    WHERE t.schedule_id = s.id AND t.driver_id = _collaborator_id AND s.schedule_date >= _date;

  -- Motorista do frete: principal fica vazio; nos clientes adicionais a posição do array fica '' (índice alinhado
  -- com extra_client_ids/extra_driver_toggles).
  UPDATE public.vehicle_schedules SET driver_id = NULL, driver_bonus = false, updated_at = now()
    WHERE driver_id = _collaborator_id AND schedule_date >= _date;
  UPDATE public.vehicle_schedules v
    SET extra_driver_ids = ARRAY(SELECT CASE WHEN x = cid THEN '' ELSE x END
                                 FROM unnest(v.extra_driver_ids) WITH ORDINALITY AS u(x, n) ORDER BY n),
        updated_at = now()
    WHERE schedule_date >= _date AND cid = ANY(v.extra_driver_ids);

  -- Equipe base: períodos que começam na demissão ou depois saem; os abertos/que passam dela terminam na véspera.
  DELETE FROM public.work_base_teams WHERE collaborator_id = _collaborator_id AND start_date >= _date;
  UPDATE public.work_base_teams SET end_date = _date - 1, updated_at = now()
    WHERE collaborator_id = _collaborator_id AND (end_date IS NULL OR end_date >= _date);
END $function$;

REVOKE ALL ON FUNCTION public.collaborator_apply_termination(uuid, date) FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION public.trg_collaborators_termination()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.termination_date IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.termination_date IS DISTINCT FROM OLD.termination_date OR NEW.status IS DISTINCT FROM OLD.status) THEN
    PERFORM public.collaborator_apply_termination(NEW.id, NEW.termination_date);
  END IF;
  RETURN NULL;
END $function$;

DROP TRIGGER IF EXISTS trg_collaborators_termination ON public.collaborators;
CREATE TRIGGER trg_collaborators_termination
  AFTER INSERT OR UPDATE OF termination_date, status ON public.collaborators
  FOR EACH ROW EXECUTE FUNCTION public.trg_collaborators_termination();

-- Bloqueia escalar alguém na data da demissão ou depois.
CREATE OR REPLACE FUNCTION public.trg_daily_allocations_termination()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  d date; sd date; who text;
BEGIN
  SELECT termination_date, full_name INTO d, who FROM public.collaborators WHERE id = NEW.collaborator_id;
  IF d IS NULL THEN RETURN NEW; END IF;
  SELECT schedule_date INTO sd FROM public.daily_schedules WHERE id = NEW.schedule_id;
  IF sd >= d THEN
    RAISE EXCEPTION '% foi demitido(a) em % e não pode ser escalado(a) a partir dessa data', who, to_char(d, 'DD/MM/YYYY');
  END IF;
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS trg_daily_allocations_termination ON public.daily_allocations;
CREATE TRIGGER trg_daily_allocations_termination
  BEFORE INSERT OR UPDATE OF collaborator_id, schedule_id ON public.daily_allocations
  FOR EACH ROW EXECUTE FUNCTION public.trg_daily_allocations_termination();
