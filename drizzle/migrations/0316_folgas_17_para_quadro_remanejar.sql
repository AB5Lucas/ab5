-- 17/12/2026 (pedido do usuário em 16/12): as FOLGA REMUNERADA de 17/12 que restaram, menos a do Everaldo de Brito,
-- saem da folga e vão para o quadro personalizado "A REMANEJAR" da Programação desse dia, para o usuário remanejar.
CREATE TEMP TABLE _rem ON COMMIT DROP AS
SELECT o.id AS off_id, o.collaborator_id AS cid
  FROM days_off o
 WHERE o.reason = 'FOLGA REMUNERADA' AND o.date = DATE '2026-12-17' AND coalesce(o.end_date, o.date) = DATE '2026-12-17'
   AND o.collaborator_id <> 'b1d84ce0-e87d-4208-8bad-66924afac269';

DELETE FROM days_off o USING _rem r WHERE o.id = r.off_id;

INSERT INTO daily_status_entries (schedule_id, collaborator_id, box_key)
SELECT public.ensure_schedule(DATE '2026-12-17'), r.cid, 'personalizada'
  FROM _rem r
 WHERE NOT EXISTS (SELECT 1 FROM daily_status_entries e JOIN daily_schedules s ON s.id = e.schedule_id
                    WHERE s.schedule_date = DATE '2026-12-17' AND e.collaborator_id = r.cid AND e.box_key = 'personalizada');

INSERT INTO schedule_box_titles (schedule_id, box_key, title)
SELECT public.ensure_schedule(DATE '2026-12-17'), 'personalizada', 'A REMANEJAR'
 WHERE NOT EXISTS (SELECT 1 FROM schedule_box_titles t JOIN daily_schedules s ON s.id = t.schedule_id
                    WHERE s.schedule_date = DATE '2026-12-17' AND t.box_key = 'personalizada');
