-- 17/12/2026 (pedido do usuário em 16/12): das 35 FOLGA REMUNERADA restantes de 17/12,
--   * quem está na MARS MM em 16/12 sai da folga e trabalha em 17/12 no mesmo serviço de 16/12;
--   * quem estava na MAHLE em 15/12 sai da folga e trabalha em 17/12 no mesmo serviço de 15/12;
--   * os demais continuam de folga.
-- Everaldo de Brito volta para a FOLGA REMUNERADA de 17/12 (sai do DRY T2 desse dia, migração 0313).
-- Eliano Tobias de Araujo vai para a MAHLE em 17/12 (estava na MARS MM, Contrato Andaimes).
CREATE TEMP TABLE _f17 ON COMMIT DROP AS
SELECT o.id AS off_id, o.collaborator_id AS cid,
       (SELECT a.id FROM daily_allocations a JOIN daily_schedules s ON s.id = a.schedule_id JOIN works w ON w.id = a.work_id
         WHERE a.collaborator_id = o.collaborator_id AND s.schedule_date = DATE '2026-12-16'
           AND w.client_id = '2bdaa336-23f9-473c-93bb-c3188c134545' ORDER BY a.created_at DESC LIMIT 1) AS src_alloc
  FROM days_off o
 WHERE o.reason = 'FOLGA REMUNERADA' AND o.date = DATE '2026-12-17' AND coalesce(o.end_date, o.date) = DATE '2026-12-17';

UPDATE _f17 f SET src_alloc = (SELECT a.id FROM daily_allocations a JOIN daily_schedules s ON s.id = a.schedule_id JOIN works w ON w.id = a.work_id
                                 WHERE a.collaborator_id = f.cid AND s.schedule_date = DATE '2026-12-15'
                                   AND w.client_id = 'aab377c5-1b13-492c-be4f-65de69025d4c' ORDER BY a.created_at DESC LIMIT 1)
 WHERE f.src_alloc IS NULL;

DELETE FROM days_off o USING _f17 f WHERE o.id = f.off_id AND f.src_alloc IS NOT NULL;

INSERT INTO daily_allocations (schedule_id, work_id, collaborator_id, position_id, driver, source, confirmation_status,
                               service_assigned, sort_order, vt_override, travel_bonus_override)
SELECT public.ensure_schedule(DATE '2026-12-17'), a.work_id, a.collaborator_id, a.position_id, a.driver, 'manual', 'pending',
       a.service_assigned, a.sort_order, a.vt_override, a.travel_bonus_override
  FROM _f17 f JOIN daily_allocations a ON a.id = f.src_alloc
 WHERE NOT EXISTS (SELECT 1 FROM daily_allocations x JOIN daily_schedules s2 ON s2.id = x.schedule_id
                    WHERE s2.schedule_date = DATE '2026-12-17' AND x.collaborator_id = a.collaborator_id);

-- Everaldo de Brito: folga em 17/12.
DELETE FROM daily_allocations a USING daily_schedules s
 WHERE s.id = a.schedule_id AND s.schedule_date = DATE '2026-12-17'
   AND a.collaborator_id = 'b1d84ce0-e87d-4208-8bad-66924afac269'
   AND NOT EXISTS (SELECT 1 FROM rdo_workforce f WHERE f.collaborator_id = a.collaborator_id AND f.report_date = DATE '2026-12-17');
INSERT INTO days_off (collaborator_id, date, end_date, reason)
SELECT 'b1d84ce0-e87d-4208-8bad-66924afac269', DATE '2026-12-17', DATE '2026-12-17', 'FOLGA REMUNERADA'
 WHERE NOT EXISTS (SELECT 1 FROM days_off WHERE collaborator_id = 'b1d84ce0-e87d-4208-8bad-66924afac269'
                    AND date <= DATE '2026-12-17' AND coalesce(end_date, date) >= DATE '2026-12-17');

-- Eliano Tobias de Araujo: MAHLE (Inspeção e Manutenção de Linha de Vida) em 17/12.
UPDATE daily_allocations a SET work_id = '0d2c55d5-c1c7-460b-bc9f-e61bfa5a83e1', service_assigned = true
  FROM daily_schedules s
 WHERE s.id = a.schedule_id AND s.schedule_date = DATE '2026-12-17'
   AND a.collaborator_id = '92737681-7a0a-449c-871e-6226183011c2';
