-- Trocar serviço no RDO (pedido do usuário em 10/12/2026): no X do colaborador, "Trocar serviço" tira a pessoa deste RDO
-- (não fica falta nem nada) e a coloca no RDO do serviço escolhido no mesmo dia, mesmo que esse RDO já tenha sido aberto.
-- A escala do dia (daily_allocations) muda junto, para a Programação, o custo e a sincronização do RDO seguirem o novo serviço.

-- Serviços para onde a pessoa pode ir: os que o usuário acessa, ativos, sem RDO geral, exceto o atual.
CREATE OR REPLACE FUNCTION public.rdo_move_targets(_wf_id uuid)
RETURNS TABLE (work_id uuid, work_name text, client_name text, locked boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT w.id, w.name, c.name,
         EXISTS (SELECT 1 FROM rdos r WHERE r.work_id = w.id AND r.report_date = a.report_date AND NOT public.can_edit_rdo(r.id))
    FROM rdo_workforce a
    JOIN works w ON w.active AND w.id <> a.work_id AND NOT coalesce(w.rdo_general, false)
    LEFT JOIN clients c ON c.id = w.client_id
   WHERE a.id = _wf_id AND public.can_edit_rdo(a.rdo_id) AND public.can_access_work(w.id)
   ORDER BY c.name NULLS LAST, w.name;
$$;

CREATE OR REPLACE FUNCTION public.rdo_move_worker(_wf_id uuid, _work_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE a record; ra record; wa record; wb record; sid uuid; aid uuid; rb_id uuid; new_id uuid; nm text; wd int; prev date;
BEGIN
  SELECT * INTO a FROM rdo_workforce WHERE id = _wf_id;
  IF a.id IS NULL THEN RAISE EXCEPTION 'Linha do RDO não encontrada'; END IF;
  IF NOT public.can_edit_rdo(a.rdo_id) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  IF a.split_from_id IS NOT NULL OR EXISTS (SELECT 1 FROM rdo_workforce x WHERE x.split_from_id = a.id) THEN
    RAISE EXCEPTION 'O dia desta pessoa está dividido entre serviços. Desfaça a divisão antes de trocar o serviço.';
  END IF;
  SELECT * INTO ra FROM rdos WHERE id = a.rdo_id;
  SELECT id, client_id, rdo_general INTO wa FROM works WHERE id = ra.work_id;
  SELECT id, client_id, rdo_general, active, name INTO wb FROM works WHERE id = _work_id;
  IF wb.id IS NULL OR NOT wb.active THEN RAISE EXCEPTION 'Serviço não encontrado ou inativo'; END IF;
  IF wb.id = a.work_id OR wb.id = ra.work_id THEN RAISE EXCEPTION 'Escolha outro serviço'; END IF;
  IF NOT public.can_access_work(wb.id) THEN RAISE EXCEPTION 'Você não tem acesso a esse serviço'; END IF;
  IF coalesce(wa.rdo_general, false) OR coalesce(wb.rdo_general, false) THEN
    RAISE EXCEPTION 'O RDO geral do cliente não troca serviço: ajuste na Programação';
  END IF;

  -- RDO de destino: usa o que já existe no dia ou abre um.
  SELECT id INTO rb_id FROM rdos WHERE work_id = wb.id AND report_date = ra.report_date;
  IF rb_id IS NULL THEN
    SELECT full_name INTO nm FROM users_profiles WHERE id = auth.uid();
    INSERT INTO rdos (work_id, client_id, report_date, schedule_id, user_id, responsible_name, shift)
    VALUES (wb.id, wb.client_id, ra.report_date, ra.schedule_id, auth.uid(), nm, coalesce(ra.shift, 'day')) RETURNING id INTO rb_id;
  ELSIF NOT public.can_edit_rdo(rb_id) THEN
    RAISE EXCEPTION 'O RDO de % deste dia já foi enviado e não pode receber a pessoa', wb.name;
  END IF;
  IF EXISTS (SELECT 1 FROM rdo_workforce x WHERE x.rdo_id = rb_id AND x.collaborator_id = a.collaborator_id) THEN
    RAISE EXCEPTION 'A pessoa já está no RDO de % neste dia', wb.name;
  END IF;

  -- Escala do dia passa para o novo serviço.
  SELECT id INTO sid FROM daily_schedules WHERE schedule_date = ra.report_date;
  IF sid IS NULL THEN
    INSERT INTO daily_schedules(schedule_date, created_by) VALUES (ra.report_date, auth.uid()) RETURNING id INTO sid;
  END IF;
  SELECT id INTO aid FROM daily_allocations WHERE schedule_id = sid AND collaborator_id = a.collaborator_id
   ORDER BY (id = a.allocation_id) DESC NULLS LAST, created_at DESC LIMIT 1;
  IF aid IS NULL THEN
    INSERT INTO daily_allocations(schedule_id, work_id, collaborator_id, position_id, source)
    VALUES (sid, wb.id, a.collaborator_id, a.position_id, 'manual') RETURNING id INTO aid;
  ELSE
    UPDATE daily_allocations SET work_id = wb.id, updated_at = now() WHERE id = aid;
  END IF;
  -- Integração com serviço escolhido: segue a pessoa (senão o RDO de origem a traria de volta).
  UPDATE integration_service_choices SET work_id = wb.id, client_id = wb.client_id, updated_by = auth.uid(), updated_at = now()
   WHERE schedule_date = ra.report_date AND collaborator_id = a.collaborator_id AND work_id = a.work_id;

  -- Sai deste RDO sem deixar falta e entra no outro com os mesmos horário e função.
  DELETE FROM rdo_workforce WHERE id = a.id;
  UPDATE rdos SET schedule_id = sid WHERE id = rb_id AND schedule_id IS NULL;
  INSERT INTO rdo_workforce (rdo_id, work_id, report_date, collaborator_id, allocation_id, position_id, planned, present,
                             entry_time, exit_time, break_minutes)
  VALUES (rb_id, wb.id, a.report_date, a.collaborator_id, aid, a.position_id, true, true,
          a.entry_time, a.exit_time, a.break_minutes)
  -- A troca da escala já pode ter trazido a pessoa para o RDO de destino (sincronização): mantém horário e função de origem.
  ON CONFLICT (rdo_id, collaborator_id) DO UPDATE SET allocation_id = EXCLUDED.allocation_id, position_id = EXCLUDED.position_id,
     present = true, entry_time = EXCLUDED.entry_time, exit_time = EXCLUDED.exit_time, break_minutes = EXCLUDED.break_minutes
  RETURNING id INTO new_id;

  -- Cliente de destino aparece na Programação do dia.
  IF wb.client_id IS NOT NULL THEN
    wd := extract(dow FROM ra.report_date);
    IF NOT EXISTS (SELECT 1 FROM schedule_client_visibility WHERE schedule_date = ra.report_date) AND wd NOT IN (0,6) THEN
      SELECT max(schedule_date) INTO prev FROM schedule_client_visibility WHERE schedule_date < ra.report_date;
      IF prev IS NOT NULL THEN
        INSERT INTO schedule_client_visibility(schedule_date, client_id, visible)
        SELECT ra.report_date, client_id, visible FROM schedule_client_visibility WHERE schedule_date = prev;
      END IF;
    END IF;
    UPDATE schedule_client_visibility SET visible = true, updated_at = now() WHERE schedule_date = ra.report_date AND client_id = wb.client_id;
    IF NOT FOUND THEN
      INSERT INTO schedule_client_visibility(schedule_date, client_id, visible) VALUES (ra.report_date, wb.client_id, true);
    END IF;
  END IF;
  RETURN rb_id;
END $$;

REVOKE ALL ON FUNCTION public.rdo_move_targets(uuid) FROM anon;
REVOKE ALL ON FUNCTION public.rdo_move_worker(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.rdo_move_targets(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rdo_move_worker(uuid, uuid) TO authenticated;
