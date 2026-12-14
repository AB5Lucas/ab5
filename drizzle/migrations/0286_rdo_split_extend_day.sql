-- Dividir dia no RDO (ajuste pedido em 14/12/2026): a faixa no outro serviço pode ficar antes ou depois do horário do
-- serviço principal, estendendo o dia (ex.: RDO 05:30–16:00 e 16:00–17:00 no outro serviço). Faixa que encosta ou passa do
-- fim corta a saída do principal; que encosta ou passa do início corta a entrada; no meio aumenta o intervalo.

DROP FUNCTION IF EXISTS public.rdo_split_worker(uuid, uuid, time, time);
CREATE FUNCTION public.rdo_split_worker(_wf_id uuid, _work_id uuid, _from time, _to time)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE a record; ra record; wa record; wb record; rb_id uuid; new_id uuid; nm text; mins int;
BEGIN
  SELECT * INTO a FROM rdo_workforce WHERE id = _wf_id;
  IF a.id IS NULL THEN RAISE EXCEPTION 'Linha do RDO não encontrada'; END IF;
  IF NOT public.can_edit_rdo(a.rdo_id) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  IF NOT a.present THEN RAISE EXCEPTION 'Só dá para dividir o dia de quem está presente'; END IF;
  IF a.split_from_id IS NOT NULL OR EXISTS (SELECT 1 FROM rdo_workforce x WHERE x.split_from_id = a.id) THEN
    RAISE EXCEPTION 'O dia desta pessoa já está dividido. Desfaça a divisão para mudar.';
  END IF;
  SELECT * INTO ra FROM rdos WHERE id = a.rdo_id;
  IF ra.shift = 'night' THEN RAISE EXCEPTION 'Turno noturno não pode ser dividido'; END IF;
  IF a.entry_time IS NULL OR a.exit_time IS NULL OR a.exit_time <= a.entry_time THEN
    RAISE EXCEPTION 'Preencha entrada e saída antes de dividir o dia';
  END IF;
  IF _from IS NULL OR _to IS NULL OR _from >= _to THEN
    RAISE EXCEPTION 'Horários inválidos: o horário final precisa ser depois do inicial';
  END IF;
  IF _from <= a.entry_time AND _to >= a.exit_time THEN
    RAISE EXCEPTION 'Essa faixa cobre o dia inteiro: troque a pessoa de serviço';
  END IF;
  mins := (extract(epoch FROM (_to - _from)) / 60)::int;
  IF _from > a.entry_time AND _to < a.exit_time
     AND extract(epoch FROM (a.exit_time - a.entry_time)) / 60 - a.break_minutes - mins <= 0 THEN
    RAISE EXCEPTION 'Não sobram horas no serviço principal';
  END IF;
  SELECT id, client_id, rdo_general INTO wa FROM works WHERE id = a.work_id;
  SELECT id, client_id, rdo_general, active, name INTO wb FROM works WHERE id = _work_id;
  IF wb.id IS NULL OR NOT wb.active THEN RAISE EXCEPTION 'Serviço não encontrado ou inativo'; END IF;
  IF wb.id = wa.id THEN RAISE EXCEPTION 'Escolha outro serviço'; END IF;
  IF wa.client_id IS NULL OR wb.client_id IS DISTINCT FROM wa.client_id THEN RAISE EXCEPTION 'Só dá para dividir entre serviços do mesmo cliente'; END IF;
  IF coalesce(wa.rdo_general, false) OR coalesce(wb.rdo_general, false) THEN RAISE EXCEPTION 'O RDO geral do cliente não pode ser dividido'; END IF;

  SELECT id INTO rb_id FROM rdos WHERE work_id = wb.id AND report_date = ra.report_date;
  IF rb_id IS NULL THEN
    SELECT full_name INTO nm FROM users_profiles WHERE id = auth.uid();
    INSERT INTO rdos (work_id, client_id, report_date, schedule_id, user_id, responsible_name, shift)
    VALUES (wb.id, wb.client_id, ra.report_date, ra.schedule_id, auth.uid(), nm, 'day') RETURNING id INTO rb_id;
  ELSIF NOT public.can_edit_rdo(rb_id) THEN
    RAISE EXCEPTION 'O RDO de % deste dia já foi enviado e não pode receber a pessoa', wb.name;
  END IF;
  IF EXISTS (SELECT 1 FROM rdo_workforce x WHERE x.rdo_id = rb_id AND x.collaborator_id = a.collaborator_id) THEN
    RAISE EXCEPTION 'A pessoa já está no RDO de % neste dia', wb.name;
  END IF;

  INSERT INTO rdo_workforce (rdo_id, work_id, report_date, collaborator_id, allocation_id, position_id, planned, present,
                             entry_time, exit_time, break_minutes, split_from_id, split_restore)
  VALUES (rb_id, wb.id, a.report_date, a.collaborator_id, NULL, a.position_id, false, true, _from, _to, 0, a.id,
          jsonb_build_object('entry_time', a.entry_time, 'exit_time', a.exit_time, 'break_minutes', a.break_minutes))
  RETURNING id INTO new_id;
  IF _from >= a.exit_time OR _to <= a.entry_time THEN
    NULL; -- faixa antes ou depois do dia: estende o dia, este serviço fica igual
  ELSIF _from > a.entry_time AND _to < a.exit_time THEN
    UPDATE rdo_workforce SET break_minutes = a.break_minutes + mins WHERE id = a.id;
  ELSIF _to >= a.exit_time THEN
    UPDATE rdo_workforce SET exit_time = _from WHERE id = a.id;
  ELSE
    UPDATE rdo_workforce SET entry_time = _to WHERE id = a.id;
  END IF;
  IF (SELECT coalesce(worked_hours, 0) FROM rdo_workforce WHERE id = a.id) <= 0 THEN
    RAISE EXCEPTION 'Não sobram horas no serviço principal';
  END IF;
  RETURN new_id;
END $$;

GRANT EXECUTE ON FUNCTION public.rdo_split_worker(uuid, uuid, time, time) TO authenticated;
