-- MARS: serviço criado pela planilha e ainda "Aguardando execução" fica com andamento 0% (pedido do usuário, 29/12/2026).
-- Só os que não têm nota nem RDO e têm um único andamento (o automático de 100% da criação).
UPDATE work_progress p SET percent = 0, updated_at = now()
WHERE p.percent = 100
  AND p.work_id IN (
    SELECT i.work_id FROM mars_sync_items i
    WHERE i.action = 'created' AND i.sheet_status ILIKE 'aguardando execu%' AND i.work_id IS NOT NULL)
  AND (SELECT count(*) FROM work_progress x WHERE x.work_id = p.work_id) = 1
  AND NOT EXISTS (SELECT 1 FROM work_entries e WHERE e.work_id = p.work_id AND e.category = 'faturamento')
  AND NOT EXISTS (SELECT 1 FROM rdos r WHERE r.work_id = p.work_id);
