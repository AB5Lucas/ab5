-- Ausências › Atestados (10/12/2026, pedido do usuário: "não está renomeando e subindo"): a sincronização estava pausada
-- desde 05/12 pelo erro da IA da Lovable ("AI Gateway rejected the request for payment reasons"), gravado antes da troca
-- para a API do Claude; toda execução parava no início. Tira a pausa e libera o lease preso de execuções manuais interrompidas.
UPDATE public.medical_leave_sync_state SET paused_reason = NULL WHERE paused_reason ILIKE '%AI Gateway%';
UPDATE public.medical_leave_sync_state SET lease_until = NULL, lease_token = NULL WHERE lease_until < now();
UPDATE public.medical_leave_sync_runs SET finished_at = now(),
  errors = '[{"file": "—", "error": "Execução interrompida (sincronização pausada pela IA antiga); tente novamente"}]'::jsonb
WHERE finished_at IS NULL AND started_at < now() - interval '15 minutes';
