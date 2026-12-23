-- EPI em dobro em out, nov e dez/2026: a rotina do custo pelo Valida (0370) foi cortada pelo tempo do servidor depois de lançar
-- as linhas "EPI:" e antes de tirar o EPI de todas as linhas do relatório de compras. Tira aqui o EPI que sobrou, só nos meses
-- que já têm custo pelo Valida, como applyLine faria (item "excluded", entradas do item apagadas, totais da linha refeitos).
WITH itens AS (
  SELECT l.id, (s.o - 1)::int AS pos, s.st->>'key' AS chave, (l.items->((s.st->>'index')::int)->>'amount')::numeric AS valor
  FROM public.purchase_cc_lines l, jsonb_array_elements(l.item_states) WITH ORDINALITY s(st, o)
  WHERE l.cc_code NOT LIKE 'EPI:%'
    AND l.ref_month IN (SELECT ref_month FROM public.purchase_cc_lines WHERE cc_code LIKE 'EPI:%')
    AND l.items->((s.st->>'index')::int)->>'code' ~* '^\s*EP\d'
    AND s.st->>'status' = 'launched'
), apagadas AS (
  DELETE FROM public.work_entries e USING itens i WHERE e.purchase_cc_id = i.id AND e.purchase_item_key = i.chave RETURNING e.id
), total AS (
  SELECT id, sum(valor) AS valor FROM itens GROUP BY id
)
UPDATE public.purchase_cc_lines l SET
  item_states = (SELECT jsonb_agg(CASE WHEN i.pos IS NULL THEN s.st ELSE s.st || jsonb_build_object('status', 'excluded',
      'reason', 'EPI: custo pela movimentação do Valida', 'excluded', i.valor, 'launched', 0, 'pending', 0) END ORDER BY s.o)
    FROM jsonb_array_elements(l.item_states) WITH ORDINALITY s(st, o) LEFT JOIN itens i ON i.id = l.id AND i.pos = s.o - 1),
  launched_amount = round(l.launched_amount - t.valor, 2),
  excluded_amount = round(l.excluded_amount + t.valor, 2)
FROM total t WHERE t.id = l.id;
--> statement-breakpoint
-- A rotina continua de onde parou: novas chamadas a cada 10 min das 08:05 às 18:55 de Brasília até terminar no dia; terminada,
-- cada chamada só faz uma consulta pequena (epiRunDone).
SELECT cron.schedule('alm-valida-epi-custo', '5-55/10 11-21 * * *', command) FROM cron.job WHERE jobname = 'alm-valida-epi-custo';
