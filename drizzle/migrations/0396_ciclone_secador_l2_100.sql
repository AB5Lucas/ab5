-- MARS: Limpeza do Ciclone de Secador L2 com andamento de 100% em dezembro (pedido do usuário).
INSERT INTO public.work_progress (work_id, month, percent)
VALUES ('3d4eccbe-7dff-47a2-b5d6-bd4b38d0e483', '2026-12-28', 100)
ON CONFLICT (work_id, month) DO UPDATE SET percent = 100;
