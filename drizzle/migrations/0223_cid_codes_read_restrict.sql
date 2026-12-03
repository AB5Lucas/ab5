DROP POLICY IF EXISTS "cid_codes_read" ON public.cid_codes;
CREATE POLICY "cid_codes_read" ON public.cid_codes FOR SELECT TO authenticated USING (public.is_active_user() AND NOT public.is_cliente());