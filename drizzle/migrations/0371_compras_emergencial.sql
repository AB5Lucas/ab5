-- Compras › Emergencial (pedido do usuário, 23/12/2026): registro das compras emergenciais, que era feito no Microsoft Forms.
-- Limite de R$ 300,00 por pessoa e por mês (pela data da compra), sem acumular; passar do limite não bloqueia.
-- Cada um vê só as suas; compradores e administradores veem todas (Relatórios). Toda compra nasce descontando do limite, e só
-- Marcelo Barrella e Vitória (purchase_fa_director / purchase_fa_vitoria) mudam isso ou excluem um registro.
CREATE TABLE IF NOT EXISTS public.emergency_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  authorized_by text NOT NULL CHECK (btrim(authorized_by) <> ''),
  authorized_how text NOT NULL CHECK (btrim(authorized_how) <> ''),
  category text NOT NULL CHECK (btrim(category) <> ''),
  destination text NOT NULL CHECK (btrim(destination) <> ''),
  department text,
  execution text,
  purchase_date date NOT NULL,
  supplier text NOT NULL CHECK (btrim(supplier) <> ''),
  reason text NOT NULL CHECK (btrim(reason) <> ''),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  payment text NOT NULL CHECK (payment IN ('CARTÃO DE CRÉDITO', 'DINHEIRO', 'BOLETO/PIX')),
  refund boolean NOT NULL,
  nf_path text,
  nf_missing_reason text,
  counts boolean NOT NULL DEFAULT true,
  counts_by uuid REFERENCES auth.users(id),
  counts_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT emergency_purchases_nf CHECK (nf_path IS NOT NULL OR btrim(coalesce(nf_missing_reason, '')) <> '')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS emergency_purchases_user_date_idx ON public.emergency_purchases (user_id, purchase_date);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS emergency_purchases_date_idx ON public.emergency_purchases (purchase_date);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.emergency_can_review() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_active_user() AND coalesce(auth.uid() IN (public.purchase_fa_director(), public.purchase_fa_vitoria()), false)
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.emergency_can_report() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_active_user() AND (public.has_role(auth.uid(), 'admin') OR public.emergency_can_review()
    OR EXISTS (SELECT 1 FROM purchase_alcadas WHERE user_id = auth.uid() AND alcada = 'comprador'))
$$;
--> statement-breakpoint
ALTER TABLE public.emergency_purchases ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.emergency_purchases FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON public.emergency_purchases TO authenticated;
--> statement-breakpoint
CREATE POLICY emergency_purchases_select ON public.emergency_purchases FOR SELECT TO authenticated
  USING ((SELECT public.is_active_user()) AND (user_id = (SELECT auth.uid()) OR (SELECT public.emergency_can_report())));
--> statement-breakpoint
CREATE POLICY emergency_purchases_insert ON public.emergency_purchases FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user() AND public.can_access_page('/compras/emergencial') AND user_id = auth.uid()
    AND counts AND counts_by IS NULL AND counts_at IS NULL
    AND purchase_date <= (now() AT TIME ZONE 'America/Sao_Paulo')::date
    AND (nf_path IS NULL OR nf_path LIKE auth.uid()::text || '/%'));
--> statement-breakpoint
CREATE POLICY emergency_purchases_delete ON public.emergency_purchases FOR DELETE TO authenticated USING ((SELECT public.emergency_can_review()));
--> statement-breakpoint
-- Descontar ou não do limite mensal da pessoa.
CREATE OR REPLACE FUNCTION public.emergency_purchase_set_counts(_id uuid, _counts boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.emergency_can_review() THEN RAISE EXCEPTION 'Só a Vitória e o Marcelo Barrella decidem o que desconta do limite'; END IF;
  UPDATE emergency_purchases SET counts = _counts, counts_by = auth.uid(), counts_at = now() WHERE id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Compra não encontrada'; END IF;
END $$;
--> statement-breakpoint
-- Nota fiscal enviada depois do registro (só na própria compra, enquanto não há nota).
CREATE OR REPLACE FUNCTION public.emergency_purchase_attach_nf(_id uuid, _path text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_active_user() OR _path IS NULL OR _path NOT LIKE auth.uid()::text || '/%' THEN RAISE EXCEPTION 'Arquivo inválido'; END IF;
  UPDATE emergency_purchases SET nf_path = _path WHERE id = _id AND user_id = auth.uid() AND nf_path IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Compra não encontrada ou já com nota fiscal'; END IF;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.emergency_can_review(), public.emergency_can_report(), public.emergency_purchase_set_counts(uuid, boolean),
  public.emergency_purchase_attach_nf(uuid, text) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.emergency_can_review(), public.emergency_can_report(), public.emergency_purchase_set_counts(uuid, boolean),
  public.emergency_purchase_attach_nf(uuid, text) TO authenticated;
--> statement-breakpoint
-- Notas fiscais: pasta de cada pessoa ({user_id}/arquivo); lê quem enviou e quem vê o relatório.
INSERT INTO storage.buckets (id, name, public) VALUES ('emergency-nf', 'emergency-nf', false) ON CONFLICT (id) DO NOTHING;
--> statement-breakpoint
CREATE POLICY "emergency nf read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'emergency-nf' AND public.is_active_user() AND ((storage.foldername(name))[1] = auth.uid()::text OR public.emergency_can_report()));
--> statement-breakpoint
CREATE POLICY "emergency nf insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'emergency-nf' AND public.is_active_user() AND (storage.foldername(name))[1] = auth.uid()::text);
--> statement-breakpoint
-- Página: fechada por perfil (menos admin); liberada para os colaboradores autorizados no Forms que têm usuário no HUB.
INSERT INTO role_page_access (role, path, allowed)
SELECT x::app_role, '/compras/emergencial', false FROM unnest(ARRAY['programmer', 'coordenador', 'encarregado', 'viewer', 'cliente']) x
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO user_page_access (user_id, path, allowed)
SELECT id, '/compras/emergencial', true FROM users_profiles WHERE active AND full_name IN (
  'Alan Ferreira', 'Carolina Rondini', 'Emerson Ricardo Pires', 'Felipe Hideki Oki', 'Jéssica Gelain', 'Marcelo Negro', 'Marcelo Carvalho',
  'Ricardo Cenedesi', 'Rikelme Augusto Da Silva Calixto', 'Suzielmo Souza', 'Thiago Quaresma', 'Vitória De Melo Brasilino', 'Vitoria Quaresma Amazio')
ON CONFLICT (user_id, path) DO UPDATE SET allowed = true;
