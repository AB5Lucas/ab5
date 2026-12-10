-- Atestados: arquivos cujo download caiu no meio ("error reading a body from connection") ficaram marcados
-- "conferir leitura da IA" sem a IA ter sido chamada, e a sincronização passou a pular esses arquivos.
-- Também volta para a fila o que falhou com o erro antigo da IA da Lovable.
UPDATE public.medical_leave_sync_files
SET status = 'pending', needs_review = false, last_error = NULL, attempts = 0, attempt_date = NULL, updated_at = now()
WHERE status = 'error' AND ai_raw IS NULL
  AND (last_error = 'error reading a body from connection' OR last_error ILIKE '%AI Gateway%');
