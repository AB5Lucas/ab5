-- Agendamentos atrasados (status agendado com data antes de 08/12/2026) saem da aba Agendamentos: viram "cancelado"
-- (ficam no histórico). Eram 30, todos treinamentos de 05/12/2026: NR-12 (em dobro) e NR-26. Pedido do usuário em 08/12/2026.
UPDATE public.appointments
   SET status = 'cancelado', updated_at = now()
 WHERE status = 'agendado' AND scheduled_date < DATE '2026-12-08';
