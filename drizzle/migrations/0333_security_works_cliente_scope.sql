DROP POLICY IF EXISTS works_select ON public.works;
CREATE POLICY works_select ON public.works FOR SELECT TO authenticated
  USING ((SELECT public.is_active_user()) AND (NOT (SELECT public.is_cliente()) OR public.can_access_work(id)));