-- Compensação de imposto/INSS (SA00036/SA00028) não é despesa: o Financeiro já cobra os impostos pela alíquota. O histórico até
-- set/2026 já é assim (0307); de out/2026 em diante a regra faltava na leitura do relatório de compras.
INSERT INTO public.purchase_exclusion_rules (match_type, value, reason, active)
SELECT 'code', v, 'Compensação de imposto: já está na alíquota de impostos', true FROM unnest(ARRAY['SA00036', 'SA00028']) v
WHERE NOT EXISTS (SELECT 1 FROM public.purchase_exclusion_rules r WHERE r.match_type = 'code' AND r.value = v);
--> statement-breakpoint
WITH itens AS (
  SELECT l.id, (s.o - 1)::int AS pos, s.st->>'key' AS chave, (l.items->((s.st->>'index')::int)->>'amount')::numeric AS valor
  FROM public.purchase_cc_lines l, jsonb_array_elements(l.item_states) WITH ORDINALITY s(st, o)
  WHERE l.ref_month >= '2026-10' AND l.items->((s.st->>'index')::int)->>'code' IN ('SA00036', 'SA00028') AND s.st->>'status' = 'launched'
    AND NOT EXISTS (SELECT 1 FROM public.purchase_asset_decisions d WHERE d.purchase_cc_id = l.id AND d.item_key = s.st->>'key')
), apagadas AS (
  DELETE FROM public.work_entries e USING itens i WHERE e.purchase_cc_id = i.id AND e.purchase_item_key = i.chave RETURNING e.id
), total AS (
  SELECT id, sum(valor) AS valor FROM itens GROUP BY id
)
UPDATE public.purchase_cc_lines l SET
  item_states = (SELECT jsonb_agg(CASE WHEN i.pos IS NULL THEN s.st ELSE s.st || jsonb_build_object('status', 'excluded',
      'reason', 'Compensação de imposto: já está na alíquota de impostos', 'excluded', i.valor, 'launched', 0, 'pending', 0) END ORDER BY s.o)
    FROM jsonb_array_elements(l.item_states) WITH ORDINALITY s(st, o) LEFT JOIN itens i ON i.id = l.id AND i.pos = s.o - 1),
  launched_amount = round(l.launched_amount - t.valor, 2),
  excluded_amount = round(l.excluded_amount + t.valor, 2)
FROM total t WHERE t.id = l.id;
