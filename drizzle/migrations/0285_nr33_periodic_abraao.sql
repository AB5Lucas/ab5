-- NR-33 periódico (8 h) do Abraão em 14/12: o certificado saiu com o período 11/12 a 14/12 (2 dias das 16 h do Inicial)
-- e a lista de presença com 16 h. Corrige os registros salvos para a reimpressão sair certa: só 14/12 e 8 h.
UPDATE public.training_certificates SET snapshot = jsonb_set(snapshot, '{startDate}', 'null'::jsonb)
WHERE id = '3842afcc-48fe-4782-a842-4b26fece39fc';
UPDATE public.attendance_lists al SET snapshot = jsonb_set(al.snapshot, '{hours}', '8'::jsonb)
FROM public.trainings t
WHERE t.id = al.training_id AND t.name = 'NR-33' AND al.training_date = '2026-12-14'
  AND al.snapshot->'people' @> '[{"cpf":"367.384.358-35"}]'::jsonb AND jsonb_array_length(al.snapshot->'people') = 1;
