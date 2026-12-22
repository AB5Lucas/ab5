-- PJ pela nota paga (22/12/2026, pedido do usuário): cada PJ tem código no relatório de compras (ABCOM003).
-- pj_purchase_codes: código → PJ (kind servico = a nota do serviço; reembolso = despesas que ele reembolsa).
--   collaborator_id nulo = PJ sem cadastro/escala no HUB (a nota só entra como despesa pelo centro de custo).
-- pj_invoice_months: PJ do cadastro com nota de serviço no mês (a partir de out/2026). Nesse mês a MO dele nas obras é a
--   nota (lançada pelas compras no centro de custo, categoria mão de obra) e a escala deixa de cobrar hora × valor hora.
--   Sem nota no mês, segue hora × valor hora. Mantida por gatilho em purchase_cc_lines.
CREATE TABLE IF NOT EXISTS public.pj_purchase_codes (
  code text NOT NULL,
  pj_name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('servico', 'reembolso')),
  collaborator_id uuid REFERENCES public.collaborators(id) ON DELETE SET NULL,
  PRIMARY KEY (code, pj_name)
);
CREATE TABLE IF NOT EXISTS public.pj_invoice_months (
  collaborator_id uuid NOT NULL REFERENCES public.collaborators(id) ON DELETE CASCADE,
  ym text NOT NULL,
  amount numeric NOT NULL,
  PRIMARY KEY (collaborator_id, ym)
);
ALTER TABLE public.pj_purchase_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pj_invoice_months ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pj_purchase_codes_select ON public.pj_purchase_codes;
CREATE POLICY pj_purchase_codes_select ON public.pj_purchase_codes FOR SELECT TO authenticated USING ((SELECT public.is_active_user()));
DROP POLICY IF EXISTS pj_purchase_codes_admin ON public.pj_purchase_codes;
CREATE POLICY pj_purchase_codes_admin ON public.pj_purchase_codes FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS pj_invoice_months_select ON public.pj_invoice_months;
CREATE POLICY pj_invoice_months_select ON public.pj_invoice_months FOR SELECT TO authenticated USING ((SELECT public.is_active_user()));
GRANT SELECT ON public.pj_purchase_codes, public.pj_invoice_months TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.pj_purchase_codes TO authenticated;

INSERT INTO public.pj_purchase_codes (code, pj_name, kind, collaborator_id) VALUES
  ('SA00038', 'Felipe Oki', 'servico', '8ff8135e-a34d-43d9-8077-9e24a6f40973'),
  ('SA00061', 'Felipe Oki', 'reembolso', '8ff8135e-a34d-43d9-8077-9e24a6f40973'),
  ('SA00059', 'Matheus Ramos', 'servico', NULL),
  ('SA00061', 'Matheus Ramos', 'reembolso', NULL),
  ('SPI0017', 'Silvio Luiz Lauro', 'servico', '9e5be384-9a63-441f-9f23-35b22b53039b'),
  ('SA00061', 'Silvio Luiz Lauro', 'reembolso', '9e5be384-9a63-441f-9f23-35b22b53039b'),
  ('SPI001C', 'Marco', 'servico', NULL),
  ('SA00011', 'Daniela Faria', 'servico', NULL),
  ('SP00066', 'Maurilio Elias', 'servico', '1984fa5a-6b98-4921-ad40-6954706dfcee'),
  ('SA00021', 'Jonifer (Vendexa)', 'servico', NULL),
  ('SPI001C', 'Isac Silva dos Santos', 'servico', 'bf055fcc-aec3-498b-ab22-8a346def8a19'),
  ('SA00061', 'Isac Silva dos Santos', 'reembolso', 'bf055fcc-aec3-498b-ab22-8a346def8a19'),
  ('SA00045', 'Ana Claudia Pereira de Lima', 'servico', 'cf73e20e-505c-406c-a538-4d53811105ce'),
  ('SA00045', 'Jean Carlo Pintor (Increase Green)', 'servico', 'deece702-c829-44bb-ba79-c0463eb991dd')
ON CONFLICT (code, pj_name) DO UPDATE SET kind = EXCLUDED.kind, collaborator_id = EXCLUDED.collaborator_id;

-- Recalcula os meses com nota de um mês (ou de todos, com NULL).
CREATE OR REPLACE FUNCTION public.refresh_pj_invoice_months(p_ym text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM public.pj_invoice_months WHERE p_ym IS NULL OR ym = p_ym;
  INSERT INTO public.pj_invoice_months (collaborator_id, ym, amount)
  SELECT p.collaborator_id, l.ref_month, sum(coalesce((i->>'amount')::numeric, 0))
  FROM public.purchase_cc_lines l
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(l.items) = 'array' THEN l.items ELSE '[]'::jsonb END) i
  JOIN public.pj_purchase_codes p ON p.kind = 'servico' AND p.collaborator_id IS NOT NULL AND upper(trim(i->>'code')) = p.code
  WHERE l.ref_month >= '2026-10' AND (p_ym IS NULL OR l.ref_month = p_ym)
  GROUP BY p.collaborator_id, l.ref_month;
$$;
REVOKE ALL ON FUNCTION public.refresh_pj_invoice_months(text) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.pj_invoice_months_trg()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN PERFORM public.refresh_pj_invoice_months(OLD.ref_month); END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') AND (TG_OP = 'INSERT' OR NEW.ref_month IS DISTINCT FROM OLD.ref_month) THEN PERFORM public.refresh_pj_invoice_months(NEW.ref_month); END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS pj_invoice_months_lines ON public.purchase_cc_lines;
CREATE TRIGGER pj_invoice_months_lines AFTER INSERT OR DELETE OR UPDATE OF items, ref_month ON public.purchase_cc_lines
  FOR EACH ROW EXECUTE FUNCTION public.pj_invoice_months_trg();

CREATE OR REPLACE FUNCTION public.pj_invoice_codes_trg()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public.refresh_pj_invoice_months(NULL); RETURN NULL; END $$;
DROP TRIGGER IF EXISTS pj_invoice_months_codes ON public.pj_purchase_codes;
CREATE TRIGGER pj_invoice_months_codes AFTER INSERT OR UPDATE OR DELETE ON public.pj_purchase_codes
  FOR EACH STATEMENT EXECUTE FUNCTION public.pj_invoice_codes_trg();

SELECT public.refresh_pj_invoice_months(NULL);
