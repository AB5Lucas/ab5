-- Dividir o dia de uma pessoa entre dois serviços do mesmo cliente (pedido do usuário em 10/12/2026).
-- A linha do RDO do serviço A fica até o horário informado; uma linha nova no RDO do serviço B (criado se não existir)
-- vai do horário de retomada até a saída que estava em A. A linha de B aponta para a de A (split_from_id): o RH vê o
-- dia inteiro (entrada em A, saída em B); o cliente vê só o trecho do serviço. O custo da MO do dia é rateado pelas
-- horas de cada trecho nos Resultados.
ALTER TABLE public.rdo_workforce
  ADD COLUMN IF NOT EXISTS split_from_id uuid REFERENCES public.rdo_workforce(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS rdo_workforce_split_from_idx ON public.rdo_workforce (split_from_id) WHERE split_from_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.rdo_split_worker(_wf_id uuid, _work_id uuid, _until time, _resume time)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE a record; ra record; wa record; wb record; rb_id uuid; new_id uuid; nm text;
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
  IF _until IS NULL OR _resume IS NULL OR _until <= a.entry_time OR _resume < _until OR _resume >= a.exit_time THEN
    RAISE EXCEPTION 'Horários inválidos: a troca precisa ficar entre a entrada (%) e a saída (%)', to_char(a.entry_time, 'HH24:MI'), to_char(a.exit_time, 'HH24:MI');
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
                             entry_time, exit_time, break_minutes, split_from_id)
  VALUES (rb_id, wb.id, a.report_date, a.collaborator_id, NULL, a.position_id, false, true,
          _resume, a.exit_time, 0, a.id) RETURNING id INTO new_id;
  -- Com intervalo entre os trechos, ele é o almoço: nenhum dos dois desconta. Sem intervalo, o almoço fica em A.
  UPDATE rdo_workforce SET exit_time = _until,
         break_minutes = CASE WHEN _resume > _until THEN 0 ELSE break_minutes END
   WHERE id = a.id;
  RETURN new_id;
END $$;

CREATE OR REPLACE FUNCTION public.rdo_unsplit_worker(_wf_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE a record; b record;
BEGIN
  SELECT * INTO b FROM rdo_workforce WHERE id = _wf_id AND split_from_id IS NOT NULL;
  IF b.id IS NULL THEN SELECT * INTO b FROM rdo_workforce WHERE split_from_id = _wf_id LIMIT 1; END IF;
  IF b.id IS NULL THEN RAISE EXCEPTION 'Este dia não está dividido'; END IF;
  SELECT * INTO a FROM rdo_workforce WHERE id = b.split_from_id;
  IF NOT public.can_edit_rdo(a.rdo_id) OR NOT public.can_edit_rdo(b.rdo_id) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  UPDATE rdo_workforce SET exit_time = b.exit_time,
         break_minutes = CASE WHEN a.break_minutes = 0 THEN 60 ELSE a.break_minutes END
   WHERE id = a.id;
  DELETE FROM rdo_workforce WHERE id = b.id;
END $$;

GRANT EXECUTE ON FUNCTION public.rdo_split_worker(uuid, uuid, time, time) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rdo_unsplit_worker(uuid) TO authenticated;
