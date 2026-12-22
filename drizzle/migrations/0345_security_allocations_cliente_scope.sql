-- Segurança: cliente externo lê só as escalações dos serviços marcados para ele.
-- Funcionários internos seguem lendo todas (Programação, RDO, Fechamento, avisos).
DROP POLICY IF EXISTS daily_allocations_select ON public.daily_allocations;
CREATE POLICY daily_allocations_select ON public.daily_allocations
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_active_user())
    AND ((NOT (SELECT public.is_cliente())) OR public.can_access_work(work_id))
  );
