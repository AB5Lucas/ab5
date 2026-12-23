-- Compras › Emergencial, abas por pessoa (lista do usuário, 23/12/2026): Fábio Teixeira e Marcelo Barrella só autorizam (sem Minhas compras);
-- quem está na lista de autorizadores vê sempre a aba Autorização. Relatórios não muda (emergency_can_report).
CREATE OR REPLACE FUNCTION public.emergency_can_buy() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_active_user() AND public.can_access_page('/compras/emergencial')
    AND auth.uid() NOT IN ('080037dd-220e-46ed-b672-6acbb9e89bf9', 'cfd87887-421e-48f6-871c-a229e8634700')
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.emergency_my_tabs() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'mine', public.emergency_can_buy(),
    'auth', public.is_active_user() AND auth.uid() IN (SELECT public.emergency_authorizer_id(n) FROM unnest(ARRAY[
      'CAROLINA RONDINI PEREIRA', 'FÁBIO TEIXEIRA', 'FELIPE HIDEKI OKI', 'JÉSSICA LETICIA GELAIN', 'MARCELO BARRELLA MARTIN', 'MARCELO HENRIQUE NERY DE CARVALHO',
      'RICARDO CENEDESI', 'SUZIELMO DE SOUZA SANTOS', 'THIAGO BRUNO QUARESMA', 'VITÓRIA DE MELO BRASILINO']) n),
    'report', public.emergency_can_report())
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.emergency_can_buy(), public.emergency_my_tabs() FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.emergency_can_buy(), public.emergency_my_tabs() TO authenticated;
--> statement-breakpoint
ALTER POLICY emergency_purchases_insert ON public.emergency_purchases
  WITH CHECK (public.emergency_can_buy() AND user_id = auth.uid() AND person_name IS NULL AND forms_id IS NULL
    AND counts AND counts_by IS NULL AND counts_at IS NULL AND po_number IS NULL AND po_by IS NULL AND po_at IS NULL AND po_file_path IS NULL
    AND purchase_date <= (now() AT TIME ZONE 'America/Sao_Paulo')::date
    AND (nf_path IS NULL OR nf_path LIKE auth.uid()::text || '/%')
    AND NOT EXISTS (SELECT 1 FROM unnest(nf_paths) p WHERE p IS NULL OR p NOT LIKE auth.uid()::text || '/%'));
