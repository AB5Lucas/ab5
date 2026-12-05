-- Ketlin Karolaine de Paula Gomes (matrícula 2092): demitida em 02/11/2026. Pedido do usuário em 05/12/2026.
-- Gravar termination_date dispara trg_collaborators_termination -> collaborator_apply_termination, que apaga as
-- escalações dela a partir de 02/11 (daily_allocations, daily_status_entries, schedule_person_vt, transporte,
-- integration_service_choices, motorista) e encerra a equipe base na véspera.
UPDATE public.collaborators
   SET status = 'inactive', termination_date = DATE '2026-11-02', updated_at = now()
 WHERE id = '12bf6bb9-8a81-4b1f-ba85-0fc2a703708e';
