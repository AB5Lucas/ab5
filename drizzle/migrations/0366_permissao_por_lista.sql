-- Desempenho (22/12): coordenador, encarregado e cliente conferiam a permissão linha a linha (passageiros até 1,8 s,
-- fotos do RDO até 2,3 s). Agora a lista de clientes/RDOs da pessoa é montada uma vez por consulta.
-- Mesmas regras de can_access_client e can_access_rdo: conferido usuário por usuário, sem diferença.
CREATE OR REPLACE FUNCTION public.my_client_ids() RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(DISTINCT w.client_id), '{}') FROM foreman_works fw JOIN works w ON w.id = fw.work_id WHERE fw.user_id = auth.uid() AND w.client_id IS NOT NULL $$;
CREATE OR REPLACE FUNCTION public.my_rdo_ids() RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(r.id), '{}') FROM rdos r JOIN works wt ON wt.id = r.work_id WHERE (SELECT is_active_user()) AND EXISTS (
    SELECT 1 FROM foreman_works fw JOIN works wl ON wl.id = fw.work_id WHERE fw.user_id = auth.uid()
      AND (fw.work_id = wt.id OR ((SELECT NOT is_cliente()) AND wt.client_id IS NOT NULL AND wl.client_id = wt.client_id))) $$;
REVOKE ALL ON FUNCTION public.my_client_ids(), public.my_rdo_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_client_ids(), public.my_rdo_ids() TO authenticated, service_role;
ALTER POLICY tp_select ON public.transport_passengers USING (( SELECT NOT is_cliente() AND can_access_page('/programacao/servicos'::text)) AND (( SELECT has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'programmer'::app_role)) OR client_id IN ( SELECT unnest(my_client_ids()))));
ALTER POLICY rdo_media_sel ON public.rdo_media USING (( SELECT can_write() OR has_role(auth.uid(), 'viewer'::app_role)) OR rdo_id IN ( SELECT unnest(my_rdo_ids())));
ALTER POLICY rdo_signatures_sel ON public.rdo_signatures USING (( SELECT can_write() OR has_role(auth.uid(), 'viewer'::app_role)) OR rdo_id IN ( SELECT unnest(my_rdo_ids())));
ALTER POLICY rdo_scaffolds_sel ON public.rdo_scaffolds USING (( SELECT can_write() OR has_role(auth.uid(), 'viewer'::app_role)) OR rdo_id IN ( SELECT unnest(my_rdo_ids())));
ALTER POLICY rdo_services_sel ON public.rdo_services USING (( SELECT can_write() OR has_role(auth.uid(), 'viewer'::app_role)) OR rdo_id IN ( SELECT unnest(my_rdo_ids())));
