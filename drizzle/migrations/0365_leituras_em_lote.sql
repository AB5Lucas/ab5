-- Desempenho (22/12): Financeiro, Resultados, Fechamento e Remuneração liam as tabelas em blocos de 1.000 linhas
-- (Resultados: 268 consultas na 1ª abertura). Estas funções devolvem as mesmas linhas e colunas numa ida só.
-- SECURITY INVOKER: valem as mesmas permissões (RLS) de quem está logado. Só leitura.
CREATE OR REPLACE FUNCTION public.finance_active_works(_from date, _to date)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(x.work_id), '{}') FROM (
    SELECT e.work_id FROM work_entries e WHERE NOT e.sync_cancelled
      AND (e.entry_date BETWEEN _from AND _to OR e.competence_month BETWEEN to_char(_from, 'YYYY-MM') AND to_char(_to, 'YYYY-MM'))
    UNION SELECT r.work_id FROM rdos r WHERE r.report_date BETWEEN _from AND _to
    UNION SELECT a.work_id FROM daily_allocations a JOIN daily_schedules s ON s.id = a.schedule_id WHERE s.schedule_date BETWEEN _from AND _to
  ) x WHERE x.work_id IS NOT NULL
$$;

CREATE OR REPLACE FUNCTION public.finance_shared_rows()
RETURNS json LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public' AS $$
  SELECT json_build_object(
    'people', (SELECT coalesce(json_agg(row_to_json(t) ORDER BY t.id), '[]') FROM (
      SELECT c.id, c.salary, c.full_name, c.contract_type, c.no_overtime_premium, c.city, c.vt_enabled, c.vt_always_full, c.travel_bonus_enabled,
        (SELECT coalesce(json_agg(json_build_object('valid_until', h.valid_until, 'salary', h.salary)), '[]') FROM collaborator_rate_history h WHERE h.collaborator_id = c.id) AS collaborator_rate_history,
        (SELECT coalesce(json_agg(json_build_object('ym', h.ym, 'hourly_cost', h.hourly_cost)), '[]') FROM payroll_hourly h WHERE h.collaborator_id = c.id) AS payroll_hourly,
        (SELECT coalesce(json_agg(json_build_object('ym', h.ym)), '[]') FROM pj_invoice_months h WHERE h.collaborator_id = c.id) AS pj_invoice_months,
        (SELECT json_build_object('name', p.name) FROM positions p WHERE p.id = c.position_id) AS positions
      FROM collaborators c) t),
    'noVtRows', (SELECT coalesce(json_agg(json_build_object('schedule_id', e.schedule_id, 'collaborator_id', e.collaborator_id, 'daily_schedules', json_build_object('schedule_date', s.schedule_date)) ORDER BY e.id), '[]')
      FROM daily_status_entries e JOIN daily_schedules s ON s.id = e.schedule_id
      WHERE e.box_key IN ('folga', 'ferias', 'afastado', 'falta', 'atestado', 'medico', 'interjornada', 'licenca', 'abono')),
    'leaves', (SELECT coalesce(json_agg(json_build_object('collaborator_id', collaborator_id, 'start_date', start_date, 'end_date', end_date) ORDER BY id), '[]') FROM medical_leaves),
    'daysOff', (SELECT coalesce(json_agg(json_build_object('collaborator_id', collaborator_id, 'date', date, 'end_date', end_date) ORDER BY id), '[]') FROM days_off),
    'vacations', (SELECT coalesce(json_agg(json_build_object('collaborator_id', collaborator_id, 'start_date', start_date, 'end_date', end_date) ORDER BY id), '[]') FROM vacations),
    'lodgingStays', (SELECT coalesce(json_agg(json_build_object('collaborator_id', collaborator_id, 'lodging', lodging, 'start_date', start_date, 'end_date', end_date) ORDER BY id), '[]') FROM lodging_stays),
    'vtRules', (SELECT coalesce(json_agg(row_to_json(t)), '[]') FROM transport_voucher_rules t WHERE t.active),
    'dbRules', (SELECT coalesce(json_agg(row_to_json(t)), '[]') FROM driver_bonus_rules t WHERE t.active),
    'tbRules', (SELECT coalesce(json_agg(row_to_json(t)), '[]') FROM travel_bonus_rules t WHERE t.active),
    'cityDist', (SELECT coalesce(json_agg(json_build_object('city_a', city_a, 'city_b', city_b, 'km', km)), '[]') FROM city_distances),
    'rdoWorkforce', (SELECT coalesce(json_agg(json_build_object('work_id', work_id, 'collaborator_id', collaborator_id, 'report_date', report_date) ORDER BY id), '[]') FROM rdo_workforce),
    'industryIds', (SELECT coalesce(json_agg(id ORDER BY id::text COLLATE "C"), '[]') FROM clients WHERE name ILIKE '%ind_stria%'),
    'appts', (SELECT coalesce(json_agg(json_build_object('collaborator_id', collaborator_id, 'scheduled_date', scheduled_date, 'status', status) ORDER BY id), '[]')
      FROM appointments WHERE type IN ('aso', 'treinamento', 'integracao') AND scheduled_date >= '2026-11-26'),
    'mirrorDays', (SELECT coalesce(json_agg(json_build_object('collaborator_id', m.collaborator_id, 'work_date', d.work_date, 'minutes', coalesce(d.normal_min, 0) + coalesce(d.extra_min, 0) + coalesce(d.holiday_min, 0)) ORDER BY d.id), '[]')
      FROM timesheet_mirror_days d JOIN timesheet_mirrors m ON m.id = d.mirror_id
      WHERE d.day_kind = 'trabalho' AND m.collaborator_id IS NOT NULL AND coalesce(d.normal_min, 0) + coalesce(d.extra_min, 0) + coalesce(d.holiday_min, 0) > 0)
  )
$$;

CREATE OR REPLACE FUNCTION public.finance_rows(_works uuid[], _clients uuid[], _until date DEFAULT NULL)
RETURNS json LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path TO 'public' AS $$
DECLARE scope uuid[]; names text[]; suzano boolean; vs_ids uuid[]; drivers text[]; dvs_ids uuid[]; pclients uuid[]; ctext text[] := _clients::text[];
BEGIN
  SELECT coalesce(array_agg(DISTINCT x), '{}') INTO scope FROM (SELECT unnest(_works) x UNION SELECT w.id FROM works w WHERE w.client_id = ANY(_clients)) q;
  SELECT coalesce(array_agg('integracao:' || c.name), '{}'), coalesce(bool_or(c.name ILIKE '%suzano%'), false) INTO names, suzano FROM clients c WHERE c.id = ANY(_clients);
  -- Fretes dos clientes (principal ou extra; Suzano Local só se algum cliente é a Suzano), os motoristas deles e todas as linhas desses motoristas
  SELECT coalesce(array_agg(v.id), '{}') INTO vs_ids FROM vehicle_schedules v
    WHERE (v.client_id = ANY(_clients) OR v.extra_client_ids && ctext OR (suzano AND v.is_suzano_local)) AND (_until IS NULL OR v.schedule_date <= _until);
  SELECT coalesce(array_agg(DISTINCT d), '{}') INTO drivers FROM (
    SELECT v.driver_id::text d FROM vehicle_schedules v WHERE v.id = ANY(vs_ids)
    UNION SELECT unnest(v.extra_driver_ids) FROM vehicle_schedules v WHERE v.id = ANY(vs_ids)) q WHERE d <> '';
  SELECT coalesce(array_agg(v.id), '{}') INTO dvs_ids FROM vehicle_schedules v
    WHERE (v.driver_id::text = ANY(drivers) OR v.extra_driver_ids && drivers) AND (_until IS NULL OR v.schedule_date <= _until);
  SELECT coalesce(array_agg(DISTINCT x::uuid), '{}') INTO pclients FROM (
    SELECT unnest(ctext) x UNION SELECT v.client_id::text FROM vehicle_schedules v WHERE v.id = ANY(dvs_ids)
    UNION SELECT unnest(v.extra_client_ids) FROM vehicle_schedules v WHERE v.id = ANY(dvs_ids)) q
    WHERE x ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  RETURN json_build_object(
    'siblings', (SELECT coalesce(json_agg(json_build_object('id', w.id, 'client_id', w.client_id, 'monthly_enabled', w.monthly_enabled, 'night_shift', w.night_shift)), '[]') FROM works w WHERE w.client_id = ANY(_clients)),
    'clients', (SELECT coalesce(json_agg(json_build_object('id', c.id, 'name', c.name, 'has_toll', c.has_toll, 'toll_amount', c.toll_amount, 'city', c.city, 'distance_km', c.distance_km, 'needs_transport_voucher', c.needs_transport_voucher)), '[]') FROM clients c WHERE c.id = ANY(_clients)),
    'clientHolidays', (SELECT coalesce(json_agg(json_build_object('client_id', h.client_id, 'date', h.date, 'is_holiday', h.is_holiday, 'name', h.name)), '[]') FROM client_holidays h WHERE h.client_id = ANY(_clients)),
    'allocs', (SELECT coalesce(json_agg(json_build_object('work_id', a.work_id, 'collaborator_id', a.collaborator_id, 'schedule_id', a.schedule_id, 'driver', a.driver, 'vt_override', a.vt_override, 'travel_bonus_override', a.travel_bonus_override, 'daily_schedules', json_build_object('schedule_date', s.schedule_date)) ORDER BY a.id), '[]')
      FROM daily_allocations a JOIN daily_schedules s ON s.id = a.schedule_id WHERE a.work_id = ANY(scope) AND (_until IS NULL OR s.schedule_date <= _until)),
    'rdoWf', (SELECT coalesce(json_agg(json_build_object('work_id', r.work_id, 'collaborator_id', r.collaborator_id, 'report_date', r.report_date, 'present', r.present, 'worked_hours', r.worked_hours, 'entry_time', r.entry_time, 'exit_time', r.exit_time, 'break_minutes', r.break_minutes, 'split_from_id', r.split_from_id, 'position_id', r.position_id,
        'collaborators', CASE WHEN c.id IS NOT NULL THEN json_build_object('position_id', c.position_id) END, 'rdos', CASE WHEN d.id IS NOT NULL THEN json_build_object('shift', d.shift) END) ORDER BY r.id), '[]')
      FROM rdo_workforce r LEFT JOIN collaborators c ON c.id = r.collaborator_id LEFT JOIN rdos d ON d.id = r.rdo_id WHERE r.work_id = ANY(scope) AND (_until IS NULL OR r.report_date <= _until)),
    'progress', (SELECT coalesce(json_agg(row_to_json(p) ORDER BY p.month), '[]') FROM work_progress p WHERE p.work_id = ANY(_works)),
    'entries', (SELECT coalesce(json_agg(row_to_json(e) ORDER BY e.entry_date DESC, e.id), '[]') FROM work_entries e WHERE NOT e.sync_cancelled AND e.work_id = ANY(_works) AND (_until IS NULL OR e.category = 'faturamento' OR e.entry_date <= _until)),
    'vsIds', to_json(vs_ids),
    'dvsIds', to_json(dvs_ids),
    'vs', (SELECT coalesce(json_agg(row_to_json(t) ORDER BY t.id), '[]') FROM (
      SELECT v.id, v.schedule_date, v.km, v.trips, v.extra_km, v.client_id, v.work_id, v.driver_id, v.driver_bonus, v.is_suzano_local, v.is_external, v.is_maintenance, v.external_place, v.place_toll, v.extra_client_ids, v.extra_driver_ids, v.extra_work_ids, v.extra_places,
        (SELECT json_build_object('km_rate', x.km_rate, 'plate', x.plate, 'assign_by_work', x.assign_by_work) FROM vehicles x WHERE x.id = v.vehicle_id) AS vehicles,
        (SELECT json_build_object('full_name', x.full_name) FROM collaborators x WHERE x.id = v.driver_id) AS collaborators
      FROM vehicle_schedules v WHERE v.id = ANY(vs_ids || dvs_ids)) t),
    'workVt', (SELECT coalesce(json_agg(json_build_object('schedule_id', t.schedule_id, 'work_id', t.work_id, 'pays_vt', t.pays_vt) ORDER BY t.schedule_id, t.work_id), '[]') FROM schedule_work_vt t WHERE t.work_id = ANY(scope)),
    'workTravel', (SELECT coalesce(json_agg(json_build_object('schedule_id', t.schedule_id, 'work_id', t.work_id, 'pays_bonus', t.pays_bonus) ORDER BY t.schedule_id, t.work_id), '[]') FROM schedule_work_travel t WHERE t.work_id = ANY(scope)),
    'integAppts', (SELECT coalesce(json_agg(json_build_object('client_id', t.client_id, 'collaborator_id', t.collaborator_id, 'scheduled_date', t.scheduled_date, 'completed_date', t.completed_date, 'status', t.status, 'pays_transport_voucher', t.pays_transport_voucher) ORDER BY t.id), '[]') FROM appointments t WHERE t.type = 'integracao' AND t.client_id = ANY(_clients)),
    'integBoxes', (SELECT coalesce(json_agg(json_build_object('id', e.id, 'schedule_id', e.schedule_id, 'box_key', e.box_key, 'collaborator_id', e.collaborator_id, 'daily_schedules', json_build_object('schedule_date', s.schedule_date),
        'travel', (SELECT p.pays_bonus FROM schedule_person_vt p WHERE p.schedule_id = e.schedule_id AND p.box_key = e.box_key AND p.collaborator_id = e.collaborator_id LIMIT 1)) ORDER BY e.id), '[]')
      FROM daily_status_entries e JOIN daily_schedules s ON s.id = e.schedule_id WHERE e.box_key = ANY(names)),
    'rdos', (SELECT coalesce(json_agg(json_build_object('work_id', r.work_id, 'report_date', r.report_date) ORDER BY r.id), '[]') FROM rdos r WHERE r.work_id = ANY(scope) AND (_until IS NULL OR r.report_date <= _until)),
    'support', (SELECT coalesce(json_agg(json_build_object('client_id', t.client_id, 'collaborator_id', t.collaborator_id)), '[]') FROM result_support_allocations t WHERE t.client_id = ANY(_clients)),
    'integChoices', (SELECT coalesce(json_agg(json_build_object('client_id', t.client_id, 'collaborator_id', t.collaborator_id, 'schedule_date', t.schedule_date, 'work_id', t.work_id) ORDER BY t.schedule_date, t.collaborator_id, t.client_id), '[]') FROM integration_service_choices t WHERE t.client_id = ANY(_clients) AND (_until IS NULL OR t.schedule_date <= _until)),
    'rdoAfter', CASE WHEN _until IS NOT NULL THEN (SELECT coalesce(json_agg(w.id ORDER BY w.id::text COLLATE "C"), '[]') FROM works w WHERE w.id = ANY(_works) AND w.hh_enabled AND EXISTS (SELECT 1 FROM rdo_workforce r WHERE r.work_id = w.id AND r.report_date > _until)) END,
    'passengers', (SELECT coalesce(json_agg(json_build_object('client_id', p.client_id, 'schedule_date', p.schedule_date, 'collaborator_id', p.collaborator_id, 'vehicle_schedule_id', p.vehicle_schedule_id) ORDER BY p.id), '[]') FROM transport_passengers p WHERE p.client_id = ANY(pclients) AND (_until IS NULL OR p.schedule_date <= _until))
  );
END $$;

-- Fechamento/Remuneração: tudo do ciclo (_start inclusive, _end exclusivo).
CREATE OR REPLACE FUNCTION public.closing_rows(_start date, _end date)
RETURNS json LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path TO 'public' AS $$
DECLARE ids uuid[];
BEGIN
  SELECT coalesce(array_agg(id), '{}') INTO ids FROM daily_schedules WHERE schedule_date >= _start AND schedule_date < _end;
  RETURN json_build_object(
    'schedules', (SELECT coalesce(json_agg(json_build_object('id', id, 'schedule_date', schedule_date)), '[]') FROM daily_schedules WHERE id = ANY(ids)),
    'allocs', (SELECT coalesce(json_agg(json_build_object('collaborator_id', a.collaborator_id, 'schedule_id', a.schedule_id, 'work_id', a.work_id, 'driver', a.driver, 'overnight', a.overnight, 'vt_override', a.vt_override, 'travel_bonus_override', a.travel_bonus_override,
        'vehicles', CASE WHEN v.id IS NOT NULL THEN json_build_object('plate', v.plate) END,
        'collaborators', CASE WHEN c.id IS NOT NULL THEN json_build_object('full_name', c.full_name, 'registration_number', c.registration_number, 'city', c.city, 'vt_enabled', c.vt_enabled, 'vt_always_full', c.vt_always_full, 'travel_bonus_enabled', c.travel_bonus_enabled, 'positions', CASE WHEN p.id IS NOT NULL THEN json_build_object('name', p.name) END) END,
        'works', CASE WHEN w.id IS NOT NULL THEN json_build_object('name', w.name, 'city', w.city, 'distance_km', w.distance_km, 'client_id', w.client_id, 'clients', CASE WHEN k.id IS NOT NULL THEN json_build_object('name', k.name, 'city', k.city, 'distance_km', k.distance_km, 'needs_transport_voucher', k.needs_transport_voucher) END) END) ORDER BY a.id), '[]')
      FROM daily_allocations a LEFT JOIN vehicles v ON v.id = a.vehicle_id LEFT JOIN collaborators c ON c.id = a.collaborator_id LEFT JOIN positions p ON p.id = c.position_id LEFT JOIN works w ON w.id = a.work_id LEFT JOIN clients k ON k.id = w.client_id
      WHERE a.schedule_id = ANY(ids)),
    'entries', (SELECT coalesce(json_agg(json_build_object('schedule_id', e.schedule_id, 'collaborator_id', e.collaborator_id, 'box_key', e.box_key, 'collaborators', CASE WHEN c.id IS NOT NULL THEN json_build_object('full_name', c.full_name, 'registration_number', c.registration_number, 'city', c.city, 'travel_bonus_enabled', c.travel_bonus_enabled) END) ORDER BY e.id), '[]')
      FROM daily_status_entries e LEFT JOIN collaborators c ON c.id = e.collaborator_id WHERE e.schedule_id = ANY(ids)),
    'workVt', (SELECT coalesce(json_agg(json_build_object('schedule_id', schedule_id, 'work_id', work_id, 'pays_vt', pays_vt)), '[]') FROM schedule_work_vt WHERE schedule_id = ANY(ids)),
    'boxVt', (SELECT coalesce(json_agg(json_build_object('schedule_id', schedule_id, 'box_key', box_key, 'pays_vt', pays_vt)), '[]') FROM schedule_box_vt WHERE schedule_id = ANY(ids)),
    'personVt', (SELECT coalesce(json_agg(json_build_object('schedule_id', schedule_id, 'box_key', box_key, 'collaborator_id', collaborator_id, 'pays_vt', pays_vt, 'pays_bonus', pays_bonus)), '[]') FROM schedule_person_vt WHERE schedule_id = ANY(ids)),
    'workTravel', (SELECT coalesce(json_agg(json_build_object('schedule_id', schedule_id, 'work_id', work_id, 'pays_bonus', pays_bonus)), '[]') FROM schedule_work_travel WHERE schedule_id = ANY(ids)),
    'holidays', (SELECT coalesce(json_agg(json_build_object('date', date, 'name', name)), '[]') FROM holidays WHERE date >= _start AND date < _end),
    'clientHolidays', (SELECT coalesce(json_agg(json_build_object('client_id', client_id, 'date', date, 'is_holiday', is_holiday, 'name', name)), '[]') FROM client_holidays WHERE date >= _start AND date < _end),
    'daysOff', (SELECT coalesce(json_agg(json_build_object('collaborator_id', collaborator_id, 'date', date, 'end_date', end_date) ORDER BY id), '[]') FROM days_off WHERE date < _end AND (end_date >= _start OR (end_date IS NULL AND date >= _start))),
    'vacations', (SELECT coalesce(json_agg(json_build_object('collaborator_id', collaborator_id, 'start_date', start_date, 'end_date', end_date) ORDER BY id), '[]') FROM vacations WHERE start_date < _end AND end_date >= _start),
    'leaves', (SELECT coalesce(json_agg(json_build_object('collaborator_id', collaborator_id, 'start_date', start_date, 'end_date', end_date) ORDER BY id), '[]') FROM medical_leaves WHERE start_date < _end AND end_date >= _start),
    'rdoWf', (SELECT coalesce(json_agg(json_build_object('collaborator_id', collaborator_id, 'report_date', report_date, 'present', present, 'final_classification', final_classification, 'reported_reason', reported_reason) ORDER BY id), '[]') FROM rdo_workforce WHERE report_date >= _start AND report_date < _end),
    'vtRules', (SELECT coalesce(json_agg(row_to_json(t)), '[]') FROM transport_voucher_rules t WHERE t.active),
    'tbRules', (SELECT coalesce(json_agg(row_to_json(t)), '[]') FROM travel_bonus_rules t WHERE t.active),
    'dbRules', (SELECT coalesce(json_agg(row_to_json(t)), '[]') FROM driver_bonus_rules t WHERE t.active),
    'adjustments', (SELECT coalesce(json_agg(row_to_json(t) ORDER BY t.entry_date), '[]') FROM closing_adjustments t WHERE t.entry_date >= _start AND t.entry_date < _end),
    'cityDist', (SELECT coalesce(json_agg(json_build_object('city_a', city_a, 'city_b', city_b, 'km', km)), '[]') FROM city_distances),
    'clients', (SELECT coalesce(json_agg(json_build_object('id', id, 'name', name, 'city', city, 'distance_km', distance_km, 'has_toll', has_toll, 'toll_amount', toll_amount)), '[]') FROM clients),
    'stays', (SELECT coalesce(json_agg(json_build_object('collaborator_id', collaborator_id, 'lodging', lodging, 'start_date', start_date, 'end_date', end_date)), '[]') FROM lodging_stays WHERE start_date < _end AND (end_date IS NULL OR end_date >= _start)),
    'passengers', (SELECT coalesce(json_agg(json_build_object('client_id', client_id, 'schedule_date', schedule_date, 'collaborator_id', collaborator_id, 'vehicle_schedule_id', vehicle_schedule_id) ORDER BY id), '[]') FROM transport_passengers WHERE schedule_date >= _start AND schedule_date < _end),
    'appts', (SELECT coalesce(json_agg(json_build_object('client_id', client_id, 'collaborator_id', collaborator_id, 'scheduled_date', scheduled_date, 'completed_date', completed_date, 'status', status) ORDER BY id), '[]') FROM appointments WHERE type = 'integracao' AND client_id IS NOT NULL AND scheduled_date >= _start AND scheduled_date < _end),
    'vsch', (SELECT coalesce(json_agg(json_build_object('driver_id', driver_id, 'client_id', client_id, 'work_id', work_id, 'driver_bonus', driver_bonus, 'schedule_date', schedule_date, 'km', km, 'trips', trips, 'extra_km', extra_km, 'extra_client_ids', extra_client_ids, 'extra_driver_ids', extra_driver_ids, 'extra_places', extra_places, 'extra_work_ids', extra_work_ids, 'is_external', is_external, 'is_maintenance', is_maintenance, 'external_place', external_place, 'is_suzano_local', is_suzano_local, 'place_toll', place_toll) ORDER BY id), '[]') FROM vehicle_schedules WHERE schedule_date >= _start AND schedule_date < _end),
    'people', (SELECT coalesce(json_agg(json_build_object('id', id, 'full_name', full_name, 'registration_number', registration_number, 'contract_type', contract_type)), '[]') FROM collaborators)
  );
END $$;

REVOKE ALL ON FUNCTION public.finance_active_works(date, date), public.finance_shared_rows(), public.finance_rows(uuid[], uuid[], date), public.closing_rows(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finance_active_works(date, date), public.finance_shared_rows(), public.finance_rows(uuid[], uuid[], date), public.closing_rows(date, date) TO authenticated, service_role;
NOTIFY pgrst, 'reload schema';
