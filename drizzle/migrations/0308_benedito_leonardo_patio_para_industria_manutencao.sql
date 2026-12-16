-- Benedito Raymundo e Leonardo Pereira Araujo: todos os dias no PATIO (Manutenção dos Andaimes) de 16/11 a
-- 18/12/2026 passam para INDUSTRIA › Manutenção (pedido do usuário). As horas dos RDOs do PATIO vão para o RDO
-- da Manutenção do mesmo dia; onde a Manutenção não tinha RDO, é criado um com o mesmo responsável, turno e
-- situação do RDO do PATIO.
CREATE TEMP TABLE _bm ON COMMIT DROP AS
SELECT rw.id AS rw_id, r.id AS patio_rdo, r.report_date, r.schedule_id, r.user_id, r.responsible_name, r.shift, r.status, r.finalized_at
  FROM rdo_workforce rw JOIN rdos r ON r.id = rw.rdo_id
 WHERE rw.collaborator_id IN ('cffb5a26-90aa-46c0-ba0f-6f5f8420a827', '5f7c83c9-a0ed-411f-8114-7465cd4c9924')
   AND r.work_id = '343a71fa-9aeb-438a-87e3-caf24150bc7f'
   AND r.report_date BETWEEN '2026-11-16' AND '2026-12-18';

INSERT INTO rdos (work_id, client_id, report_date, schedule_id, user_id, responsible_name, shift, status, finalized_at)
SELECT DISTINCT ON (b.report_date) '0885f6e1-667f-45d3-a463-58ea81016a5d'::uuid, 'b6516c63-cbf7-4ff3-90c5-8a118e4fac32'::uuid,
       b.report_date, b.schedule_id, b.user_id, b.responsible_name, b.shift, b.status, b.finalized_at
  FROM _bm b
 WHERE NOT EXISTS (SELECT 1 FROM rdos x WHERE x.work_id = '0885f6e1-667f-45d3-a463-58ea81016a5d' AND x.report_date = b.report_date)
 ORDER BY b.report_date;

UPDATE rdo_workforce rw
   SET rdo_id = t.id, work_id = '0885f6e1-667f-45d3-a463-58ea81016a5d'
  FROM _bm b JOIN rdos t ON t.work_id = '0885f6e1-667f-45d3-a463-58ea81016a5d' AND t.report_date = b.report_date
 WHERE rw.id = b.rw_id;

UPDATE daily_allocations a
   SET work_id = '0885f6e1-667f-45d3-a463-58ea81016a5d', service_assigned = true
  FROM daily_schedules ds
 WHERE ds.id = a.schedule_id
   AND a.collaborator_id IN ('cffb5a26-90aa-46c0-ba0f-6f5f8420a827', '5f7c83c9-a0ed-411f-8114-7465cd4c9924')
   AND a.work_id = '343a71fa-9aeb-438a-87e3-caf24150bc7f'
   AND ds.schedule_date BETWEEN '2026-11-16' AND '2026-12-18';
