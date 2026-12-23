-- 1) Convênio farmácia (RH00035): é descontado dos funcionários na folha; não é despesa. Regra, lançamentos de out/2026 em diante e histórico do ADM.
INSERT INTO public.purchase_exclusion_rules (match_type, value, reason, active)
SELECT 'code', 'RH00035', 'Descontado dos funcionários na folha', true
WHERE NOT EXISTS (SELECT 1 FROM public.purchase_exclusion_rules r WHERE r.match_type = 'code' AND r.value = 'RH00035');
--> statement-breakpoint
WITH itens AS (
  SELECT l.id, (s.o - 1)::int AS pos, s.st->>'key' AS chave, (l.items->((s.st->>'index')::int)->>'amount')::numeric AS valor
  FROM public.purchase_cc_lines l, jsonb_array_elements(l.item_states) WITH ORDINALITY s(st, o)
  WHERE l.ref_month >= '2026-10' AND l.items->((s.st->>'index')::int)->>'code' = 'RH00035' AND s.st->>'status' = 'launched'
    AND NOT EXISTS (SELECT 1 FROM public.purchase_asset_decisions d WHERE d.purchase_cc_id = l.id AND d.item_key = s.st->>'key')
), apagadas AS (
  DELETE FROM public.work_entries e USING itens i WHERE e.purchase_cc_id = i.id AND e.purchase_item_key = i.chave RETURNING e.id
), total AS (
  SELECT id, sum(valor) AS valor FROM itens GROUP BY id
)
UPDATE public.purchase_cc_lines l SET
  item_states = (SELECT jsonb_agg(CASE WHEN i.pos IS NULL THEN s.st ELSE s.st || jsonb_build_object('status', 'excluded',
      'reason', 'Descontado dos funcionários na folha', 'excluded', i.valor, 'launched', 0, 'pending', 0) END ORDER BY s.o)
    FROM jsonb_array_elements(l.item_states) WITH ORDINALITY s(st, o) LEFT JOIN itens i ON i.id = l.id AND i.pos = s.o - 1),
  launched_amount = round(l.launched_amount - t.valor, 2),
  excluded_amount = round(l.excluded_amount + t.valor, 2)
FROM total t WHERE t.id = l.id;
--> statement-breakpoint
UPDATE public.finance_backfill b SET amount = b.amount - f.valor, source = replace(b.source, 'pedágio e compensações)', 'pedágio, compensações e farmácia)')
FROM (VALUES ('2025-01', 1780.31), ('2025-03', 4636.59), ('2025-04', 2562.61), ('2025-06', 6325.68), ('2025-07', 2995.22), ('2025-08', 2989.88), ('2025-10', 6379.01), ('2025-12', 6803.05), ('2026-01', 2684.12), ('2026-02', 3684.01), ('2026-03', 4008.79), ('2026-04', 4173.30), ('2026-05', 3951.47), ('2026-06', 2907.78), ('2026-07', 3254.51), ('2026-08', 3015.50), ('2026-09', 2991.85)) f(ym, valor)
WHERE b.ym = f.ym AND b.client_name = 'ADM' AND b.category = 'materiais' AND b.source LIKE '%pedágio e compensações)';
--> statement-breakpoint
-- 2) Andaime próprio da AMCOR (430 m³): continua lançado todo mês pela recorrência, agora identificado como depreciação.
UPDATE public.work_entry_recurrences SET description = 'Depreciação do andaime próprio (430 m³)' WHERE id = 'd9af08fc-595f-4d87-9ecf-44a2b950df72';
--> statement-breakpoint
UPDATE public.work_entries SET description = 'Depreciação do andaime próprio (430 m³)' WHERE recurrence_id = 'd9af08fc-595f-4d87-9ecf-44a2b950df72';
--> statement-breakpoint
-- 3) COCA: a NF 1730 (22/10) está nas duas planilhas; na de serviços como "1130/1730" em 12/11. Fica só outubro.
-- A sincronização respeita decision.duplicateOf enquanto a outra nota estiver lançada e o valor não mudar.
DO $mig$
DECLARE
  d text := pg_get_functiondef('public.billing_sync_process(uuid, jsonb)'::regprocedure);
  o text := '  IF oldnote.id IS NULL AND NOT coalesce((n->>''noInvoice'')::boolean,false) THEN';
BEGIN
  IF position('duplicateOf' in d) > 0 THEN RETURN; END IF;
  IF (length(d) - length(replace(d, o, ''))) / length(o) <> 1 THEN RAISE EXCEPTION 'billing_sync_process: trecho não encontrado exatamente 1 vez'; END IF;
  EXECUTE replace(d, o, '  -- duplicateOf: mesma nota já lançada por outra planilha (decisão do usuário); não volta enquanto a outra estiver lançada
  IF oldnote.id IS NOT NULL AND oldnote.cancelled AND oldnote.decision->>''duplicateOf'' IS NOT NULL AND round(oldnote.amount*100)=(n->>''amountCents'')::bigint AND EXISTS(SELECT 1 FROM billing_sync_notes x WHERE x.id::text=oldnote.decision->>''duplicateOf'' AND x.status=''posted'' AND NOT x.cancelled) THEN CONTINUE; END IF;
' || o);
END $mig$;
--> statement-breakpoint
DO $mig$
BEGIN
  PERFORM set_config('app.industry_manual', 'on', true);
  UPDATE public.work_entries SET sync_cancelled = true, updated_at = now() WHERE sync_note_id = 'fb0e8134-92b5-4312-9642-f6da7e774bb6' AND NOT sync_cancelled;
  UPDATE public.billing_sync_notes SET cancelled = true, cancelled_at = now(), status = 'cancelled',
    reason = 'Mesma nota da NF 1730 de 22/10 (R$ 24.910,00), já lançada em outubro',
    decision = coalesce(decision, '{}'::jsonb) || jsonb_build_object('duplicateOf', '6afddef5-96db-4240-afd9-805ac84a716e')
  WHERE id = 'fb0e8134-92b5-4312-9642-f6da7e774bb6' AND NOT cancelled;
  INSERT INTO public.billing_sync_history (note_id, action, snapshot)
  VALUES ('fb0e8134-92b5-4312-9642-f6da7e774bb6', 'superseded', jsonb_build_object('by', '6afddef5-96db-4240-afd9-805ac84a716e', 'invoice', '1730'));
END $mig$;
