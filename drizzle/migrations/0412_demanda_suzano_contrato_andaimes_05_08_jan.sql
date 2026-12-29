-- 29/12/2026 (pedido do usuário): demanda de pessoas da SUZANO › Contrato Andaimes (sem nomes escalados), em
-- work_staffing_demands (migração 0385): 05, 07 e 08/01/2027 = 6 montadores + 1 encarregado;
-- 06/01/2027 = 9 montadores + 1 encarregado + 1 TST. Turno do dia.
-- Encarregado conta encarregado, líder, coordenador ou supervisor escalado no serviço.
INSERT INTO public.work_staffing_demands (work_id, demand_date, shift, role, role_order, position_pattern, quantity, source)
SELECT '506894fa-df5a-4eae-9a78-9127b78a1143'::uuid, v.d, 'dia', v.r,
       CASE v.r WHEN 'Encarregado' THEN 1 WHEN 'TST' THEN 2 WHEN 'Montador' THEN 3 END,
       CASE v.r WHEN 'Encarregado' THEN '^(encarregado|l[ií]der|coordenador|supervisor)' WHEN 'TST' THEN 'seguran'
                WHEN 'Montador' THEN '^montador' END,
       v.q, 'Pedido do usuário 29/12/2026'
  FROM (VALUES
    (DATE '2027-01-05', 'Encarregado', 1), (DATE '2027-01-05', 'Montador', 6),
    (DATE '2027-01-06', 'Encarregado', 1), (DATE '2027-01-06', 'TST', 1), (DATE '2027-01-06', 'Montador', 9),
    (DATE '2027-01-07', 'Encarregado', 1), (DATE '2027-01-07', 'Montador', 6),
    (DATE '2027-01-08', 'Encarregado', 1), (DATE '2027-01-08', 'Montador', 6)
  ) AS v(d, r, q)
ON CONFLICT (work_id, demand_date, shift, role) DO UPDATE SET quantity = EXCLUDED.quantity, updated_at = now();
