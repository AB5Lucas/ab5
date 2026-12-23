-- Compras › Emergencial (pedido do usuário, 23/12/2026): nº do Pedido de Compras de cada compra emergencial; vazio = pendente.
-- Quem vê os Relatórios (compradores, Diretoria e administradores) preenche; po_file_path guarda o link do PDF achado na pasta de pedidos
-- (um por pedido, separados por quebra de linha, como em purchase_request_items.order_file_path).
ALTER TABLE public.emergency_purchases ADD COLUMN IF NOT EXISTS po_number text;
--> statement-breakpoint
ALTER TABLE public.emergency_purchases ADD COLUMN IF NOT EXISTS po_by uuid;
--> statement-breakpoint
ALTER TABLE public.emergency_purchases ADD COLUMN IF NOT EXISTS po_at timestamptz;
--> statement-breakpoint
ALTER TABLE public.emergency_purchases ADD COLUMN IF NOT EXISTS po_file_path text;
--> statement-breakpoint
-- A compra nasce sempre com o pedido pendente: quem registra não preenche o número.
ALTER POLICY emergency_purchases_insert ON public.emergency_purchases
  WITH CHECK (public.is_active_user() AND public.can_access_page('/compras/emergencial') AND user_id = auth.uid()
    AND counts AND counts_by IS NULL AND counts_at IS NULL AND po_number IS NULL AND po_by IS NULL AND po_at IS NULL AND po_file_path IS NULL
    AND purchase_date <= (now() AT TIME ZONE 'America/Sao_Paulo')::date
    AND (nf_path IS NULL OR nf_path LIKE auth.uid()::text || '/%')
    AND NOT EXISTS (SELECT 1 FROM unnest(nf_paths) p WHERE p IS NULL OR p NOT LIKE auth.uid()::text || '/%'));
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.emergency_purchase_set_po(_id uuid, _po text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _n text := nullif(btrim(_po), '');
BEGIN
  IF NOT public.emergency_can_report() THEN RAISE EXCEPTION 'Só os compradores preenchem o Pedido de Compras'; END IF;
  IF length(_n) > 80 THEN RAISE EXCEPTION 'Número do pedido muito longo'; END IF;
  UPDATE emergency_purchases SET po_number = _n, po_by = auth.uid(), po_at = now(),
    po_file_path = CASE WHEN po_number IS NOT DISTINCT FROM _n THEN po_file_path END WHERE id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Compra não encontrada'; END IF;
END $$;
--> statement-breakpoint
-- Liga o PDF achado; só vale se o número ainda é o que foi procurado.
CREATE OR REPLACE FUNCTION public.emergency_purchase_set_po_file(_id uuid, _po text, _path text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.emergency_can_report() THEN RAISE EXCEPTION 'Só os compradores preenchem o Pedido de Compras'; END IF;
  UPDATE emergency_purchases SET po_file_path = nullif(_path, '') WHERE id = _id AND po_number = _po;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.emergency_purchase_set_po(uuid, text), public.emergency_purchase_set_po_file(uuid, text, text) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.emergency_purchase_set_po(uuid, text), public.emergency_purchase_set_po_file(uuid, text, text) TO authenticated;
