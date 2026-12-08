-- MARS MM: o item 26/533 (pedido 4500778049, R$ 23.283,40, categoria ALPINISMO) estava como linha do
-- Contrato Andaimes e por isso não aparecia para escalar. Vira serviço próprio, como a leitura cria os itens
-- (BDI, andamento 100%, não mensal); a linha sai do Contrato Andaimes e o controle Q:26/533 passa ao serviço novo.
-- O sufixo do CC fica vazio: a próxima leitura da planilha preenche pela coluna C. Sem escala, despesa ou nota
-- desse item no Contrato Andaimes em 08/12/2026 (nada a mover). Idempotente.
INSERT INTO public.works (id, client_id, name, quote_number, order_number, order_value, orders, budget_items,
  status, active, monthly_enabled, cc_suffix, supervisor_id, notes)
SELECT '7f3c2a10-5330-4b6e-9d21-26533a000001', w.client_id,
  'ANDAIME DE ACESSO E FORNECIMENTO DE RESGATISTA PARA MANUT. - ETE', '26/533', '4500778049', 23283.40,
  '[{"date":"2026-11-17","number":"4500778049","value":23283.4}]'::jsonb,
  '{"mo":0,"materiais":0,"ferramentas":0,"andaimes":0,"transporte":0,"bdi":1}'::jsonb,
  'active', true, false, NULL, NULL, 'MARS: Luís Damáglio · ALPINISMO'
FROM public.works w
WHERE w.id = 'a0655105-9aa3-4104-a3a0-a5ff1cb596bd'
  AND NOT EXISTS (SELECT 1 FROM public.works WHERE id = '7f3c2a10-5330-4b6e-9d21-26533a000001');

INSERT INTO public.work_progress (work_id, month, percent)
SELECT '7f3c2a10-5330-4b6e-9d21-26533a000001', DATE '2026-11-17', 100
WHERE EXISTS (SELECT 1 FROM public.works WHERE id = '7f3c2a10-5330-4b6e-9d21-26533a000001')
  AND NOT EXISTS (SELECT 1 FROM public.work_progress WHERE work_id = '7f3c2a10-5330-4b6e-9d21-26533a000001');

-- Mesmos encarregados do Contrato Andaimes.
INSERT INTO public.foreman_works (user_id, work_id)
SELECT f.user_id, '7f3c2a10-5330-4b6e-9d21-26533a000001'
FROM public.foreman_works f
WHERE f.work_id = 'a0655105-9aa3-4104-a3a0-a5ff1cb596bd'
  AND EXISTS (SELECT 1 FROM public.works WHERE id = '7f3c2a10-5330-4b6e-9d21-26533a000001')
  AND NOT EXISTS (SELECT 1 FROM public.foreman_works x
                  WHERE x.work_id = '7f3c2a10-5330-4b6e-9d21-26533a000001' AND x.user_id = f.user_id);

-- Tira a linha do pedido 4500778049 do Contrato Andaimes e refaz número/valor do pedido.
WITH kept AS (
  SELECT coalesce(jsonb_agg(o ORDER BY i), '[]'::jsonb) AS orders
  FROM public.works w, jsonb_array_elements(w.orders) WITH ORDINALITY AS t(o, i)
  WHERE w.id = 'a0655105-9aa3-4104-a3a0-a5ff1cb596bd'
    AND NOT (o->>'number' = '4500778049' AND (o->>'value')::numeric = 23283.40)
)
UPDATE public.works w SET
  orders = kept.orders,
  order_value = (SELECT coalesce(sum((o->>'value')::numeric), 0) FROM jsonb_array_elements(kept.orders) o),
  order_number = (SELECT nullif(string_agg(n, ' / ' ORDER BY f), '') FROM (
    SELECT o->>'number' AS n, min(i) AS f FROM jsonb_array_elements(kept.orders) WITH ORDINALITY AS t(o, i)
    WHERE coalesce(o->>'number', '') <> '' GROUP BY o->>'number') s)
FROM kept
WHERE w.id = 'a0655105-9aa3-4104-a3a0-a5ff1cb596bd'
  AND w.orders::text LIKE '%4500778049%'
  AND EXISTS (SELECT 1 FROM public.works WHERE id = '7f3c2a10-5330-4b6e-9d21-26533a000001');

UPDATE public.mars_sync_items SET work_id = '7f3c2a10-5330-4b6e-9d21-26533a000001', action = 'created', updated_at = now()
WHERE key = 'Q:26/533'
  AND EXISTS (SELECT 1 FROM public.works WHERE id = '7f3c2a10-5330-4b6e-9d21-26533a000001');
