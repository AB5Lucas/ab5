CREATE OR REPLACE FUNCTION public.can_manage_prize_hours() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 select public.is_active_user() and (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'programmer')
  or exists(select 1 from public.user_page_access where user_id=auth.uid() and path='@horas-premio' and allowed)) $$;
REVOKE EXECUTE ON FUNCTION public.can_manage_prize_hours() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_prize_hours() TO authenticated;
CREATE POLICY "Individual prize hours access" ON public.prize_hours FOR ALL TO authenticated USING (public.can_manage_prize_hours()) WITH CHECK (public.can_manage_prize_hours());
INSERT INTO public.user_page_access(user_id,path,allowed) VALUES ('6ad20e14-ead3-4184-9f05-54de44946882','@horas-premio',true);