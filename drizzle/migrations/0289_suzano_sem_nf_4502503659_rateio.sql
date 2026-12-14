-- SUZANO, faturamento Sem NF de 11/12/2026 (pedido 4502503659, R$ 678.702,66): a sincronização rateou pelo valor de cada
-- pedido e deixou R$ 239.108,43 no Bandejamento e R$ 439.594,23 no PG. Rateio pedido pelo usuário em 14/12/2026:
--   Item 01 Montagem andaimes bandejamento elétrico -> Bandejamento Engenharia Klaus          R$ 119.554,21
--   Item 02 Montagem de andaimes PG 2027             -> PG Engenharia Klaus                    R$ 459.178,38
--   Item 03 Isolamento térmico                       -> Recomposição Isolamento Térmico        R$  38.471,45
--   Adicional 01 bandejamento elétrico               -> Adicional Bandejamento Engenharia Klaus R$  61.498,62
-- A nota passa a method = 'manual': billing_sync_process deixa a nota e os lançamentos como estão enquanto o valor na
-- planilha não mudar (manual_kept). Lançamentos sincronizados só mudam com app.industry_manual = on.
SELECT set_config('app.industry_manual', 'on', true);

UPDATE public.work_entries SET amount = 119554.21, sync_cancelled = false, updated_at = now()
 WHERE id = '81df7b4e-1b06-40a4-94cf-134666d03c8d' AND sync_note_id = 'eef7acc4-7c58-4596-811f-11e46fb8a690';

UPDATE public.work_entries SET amount = 459178.38, sync_cancelled = false, updated_at = now()
 WHERE id = '23d9f40d-2cbd-4da5-b1ab-f88bd64b1d75' AND sync_split_note_id = 'eef7acc4-7c58-4596-811f-11e46fb8a690';

INSERT INTO public.work_entries (work_id, entry_date, category, description, amount, sync_split_note_id)
SELECT v.work_id, DATE '2026-12-11', 'faturamento', 'Sem NF · Pedido 4502503659', v.amount, 'eef7acc4-7c58-4596-811f-11e46fb8a690'
  FROM (VALUES ('6d5df1ed-eb1c-4ee1-a3d1-73de9c5c63f3'::uuid, 38471.45::numeric),
               ('bf0848c8-ce61-495f-8f01-2c5cef1129e1'::uuid, 61498.62::numeric)) AS v(work_id, amount)
 WHERE NOT EXISTS (SELECT 1 FROM public.work_entries e
                    WHERE e.work_id = v.work_id AND e.sync_split_note_id = 'eef7acc4-7c58-4596-811f-11e46fb8a690');

UPDATE public.billing_sync_notes
   SET method = 'manual', status = 'posted', expected_cents = 67870266, difference_cents = 0,
       reason = 'Rateado à mão: Bandejamento R$ 119.554,21; PG R$ 459.178,38; Isolamento Térmico R$ 38.471,45; Adicional Bandejamento R$ 61.498,62',
       last_attempt_at = now()
 WHERE id = 'eef7acc4-7c58-4596-811f-11e46fb8a690';

INSERT INTO public.billing_sync_history (note_id, action, snapshot)
VALUES ('eef7acc4-7c58-4596-811f-11e46fb8a690', 'manual_split',
        jsonb_build_object('by', 'pedido do usuário 14/12/2026', 'parts', jsonb_build_array(
          jsonb_build_object('work', 'Bandejamento Engenharia Klaus', 'amount', 119554.21),
          jsonb_build_object('work', 'PG Engenharia Klaus', 'amount', 459178.38),
          jsonb_build_object('work', 'Recomposição Isolamento Térmico', 'amount', 38471.45),
          jsonb_build_object('work', 'Adicional Bandejamento Engenharia Klaus', 'amount', 61498.62))));
