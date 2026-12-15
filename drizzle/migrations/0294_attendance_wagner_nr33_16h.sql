-- Lista de presença da NR-33 de 14/12/2026 só com o Wagner Ribeiro de Jesus (Inicial, 16 h) saiu com 8 h, a carga do
-- certificado Periódico do Abraão no mesmo dia. Corrige o registro salvo para a reimpressão sair com 16 h
-- (pedido do usuário em 15/12/2026; a tela passou a usar a carga das pessoas marcadas).
UPDATE public.attendance_lists SET snapshot = jsonb_set(snapshot, '{hours}', '16'::jsonb)
 WHERE id = '4d5fd610-6891-4fe5-b107-d686ad439359' AND (snapshot->>'hours')::numeric = 8
   AND snapshot->'people' = '[{"cpf": "024.886.458-00", "name": "WAGNER RIBEIRO DE JESUS"}]'::jsonb;
