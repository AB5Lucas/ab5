-- 1) Encarregado adiciona colaborador no RDO em qualquer dia (antes só fim de semana e feriado), como já faz na
--    Programação → Serviços. Pedido do usuário em 10/12/2026.
CREATE OR REPLACE FUNCTION public.rdo_add_worker(_rdo_id uuid, _collaborator_id uuid, _position_id uuid, _entry time without time zone, _exit time without time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r record; sid uuid; aid uuid; cid uuid; prev date; wd int;
BEGIN
  IF NOT public.can_edit_rdo(_rdo_id) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  SELECT * INTO r FROM rdos WHERE id = _rdo_id;
  wd := extract(dow from r.report_date);
  SELECT id INTO sid FROM daily_schedules WHERE schedule_date = r.report_date;
  IF sid IS NULL THEN
    INSERT INTO daily_schedules(schedule_date, created_by) VALUES (r.report_date, auth.uid()) RETURNING id INTO sid;
  END IF;
  SELECT id INTO aid FROM daily_allocations WHERE schedule_id = sid AND work_id = r.work_id AND collaborator_id = _collaborator_id LIMIT 1;
  IF aid IS NULL THEN
    IF EXISTS (SELECT 1 FROM daily_allocations a WHERE a.schedule_id = sid AND a.collaborator_id = _collaborator_id) THEN
      RAISE EXCEPTION 'Esta pessoa já está escalada em outro serviço neste dia: peça para a programação trocar a escala';
    END IF;
    INSERT INTO daily_allocations(schedule_id, work_id, collaborator_id, position_id, source)
    VALUES (sid, r.work_id, _collaborator_id, _position_id, 'manual') RETURNING id INTO aid;
  END IF;
  UPDATE rdos SET schedule_id = sid WHERE id = _rdo_id AND schedule_id IS NULL;
  INSERT INTO rdo_workforce(rdo_id, work_id, report_date, collaborator_id, allocation_id, position_id, planned, entry_time, exit_time)
  VALUES (_rdo_id, r.work_id, r.report_date, _collaborator_id, aid, _position_id, true, _entry, _exit)
  ON CONFLICT (rdo_id, collaborator_id) DO NOTHING;
  -- Reexibe o cliente na programação do dia
  SELECT client_id INTO cid FROM works WHERE id = r.work_id;
  IF cid IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM schedule_client_visibility WHERE schedule_date = r.report_date) AND wd NOT IN (0,6) THEN
      SELECT max(schedule_date) INTO prev FROM schedule_client_visibility WHERE schedule_date < r.report_date;
      IF prev IS NOT NULL THEN
        INSERT INTO schedule_client_visibility(schedule_date, client_id, visible)
        SELECT r.report_date, client_id, visible FROM schedule_client_visibility WHERE schedule_date = prev;
      END IF;
    END IF;
    UPDATE schedule_client_visibility SET visible = true, updated_at = now() WHERE schedule_date = r.report_date AND client_id = cid;
    IF NOT FOUND THEN
      INSERT INTO schedule_client_visibility(schedule_date, client_id, visible) VALUES (r.report_date, cid, true);
    END IF;
  END IF;
END $function$;

-- 2) Miguel Valdecir Carmona Ortiz no RDO de 09/12/2026 da CRISTÁLIA ITA - Mão de Obra HH, como Pedreiro N3, 07:00–17:00
--    (estava escalado lá e em integração na Cristália no mesmo dia). O RDO do dia é criado e segue a Programação.
DO $$
DECLARE _work uuid; _client uuid; _sid uuid; _rdo uuid; _col uuid; _alloc uuid; _pos uuid;
BEGIN
  SELECT w.id, w.client_id INTO _work, _client FROM works w JOIN clients c ON c.id = w.client_id
   WHERE c.name = 'CRISTÁLIA ITA' AND w.name = 'Mão de Obra HH';
  SELECT id INTO _sid FROM daily_schedules WHERE schedule_date = DATE '2026-12-09';
  SELECT id INTO _col FROM collaborators WHERE full_name = 'Miguel Valdecir Carmona Ortiz';
  SELECT id INTO _pos FROM positions WHERE name = 'Pedreiro N3';
  IF _work IS NULL OR _col IS NULL OR _pos IS NULL THEN RAISE EXCEPTION 'Dados não encontrados'; END IF;
  SELECT id INTO _alloc FROM daily_allocations WHERE schedule_id = _sid AND collaborator_id = _col AND work_id = _work;
  SELECT id INTO _rdo FROM rdos WHERE work_id = _work AND report_date = DATE '2026-12-09';
  IF _rdo IS NULL THEN
    INSERT INTO rdos (work_id, client_id, report_date, schedule_id, shift) VALUES (_work, _client, DATE '2026-12-09', _sid, 'day')
    RETURNING id INTO _rdo;
  END IF;
  PERFORM public.rdo_sync_workforce(_rdo);
  INSERT INTO rdo_workforce (rdo_id, work_id, report_date, collaborator_id, allocation_id, position_id, planned, present, entry_time, exit_time)
  VALUES (_rdo, _work, DATE '2026-12-09', _col, _alloc, _pos, false, true, '07:00', '17:00')
  ON CONFLICT (rdo_id, collaborator_id) DO UPDATE SET position_id = EXCLUDED.position_id, present = true,
    entry_time = EXCLUDED.entry_time, exit_time = EXCLUDED.exit_time, planned = false;
END $$;
