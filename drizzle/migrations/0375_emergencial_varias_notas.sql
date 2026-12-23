-- Compras › Emergencial (pedido do usuário, 23/12/2026): vários arquivos de nota fiscal por compra. nf_paths guarda todos e nf_path,
-- o primeiro. A nota passa a ser obrigatória no formulário (saiu o "sem a nota agora"); dá para incluir mais arquivos depois.
ALTER TABLE public.emergency_purchases ADD COLUMN IF NOT EXISTS nf_paths text[] NOT NULL DEFAULT '{}';
--> statement-breakpoint
UPDATE public.emergency_purchases SET nf_paths = ARRAY[nf_path] WHERE nf_path IS NOT NULL AND nf_paths = '{}';
--> statement-breakpoint
ALTER POLICY emergency_purchases_insert ON public.emergency_purchases
  WITH CHECK (public.is_active_user() AND public.can_access_page('/compras/emergencial') AND user_id = auth.uid()
    AND counts AND counts_by IS NULL AND counts_at IS NULL
    AND purchase_date <= (now() AT TIME ZONE 'America/Sao_Paulo')::date
    AND (nf_path IS NULL OR nf_path LIKE auth.uid()::text || '/%')
    AND NOT EXISTS (SELECT 1 FROM unnest(nf_paths) p WHERE p IS NULL OR p NOT LIKE auth.uid()::text || '/%'));
--> statement-breakpoint
-- Inclui mais um arquivo de nota na própria compra (nunca troca nem apaga os que já estão).
CREATE OR REPLACE FUNCTION public.emergency_purchase_attach_nf(_id uuid, _path text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_active_user() OR _path IS NULL OR _path NOT LIKE auth.uid()::text || '/%' THEN RAISE EXCEPTION 'Arquivo inválido'; END IF;
  UPDATE emergency_purchases SET nf_paths = array_append(CASE WHEN nf_paths = '{}' AND nf_path IS NOT NULL THEN ARRAY[nf_path] ELSE nf_paths END, _path),
    nf_path = coalesce(nf_path, _path) WHERE id = _id AND user_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Compra não encontrada'; END IF;
END $$;
