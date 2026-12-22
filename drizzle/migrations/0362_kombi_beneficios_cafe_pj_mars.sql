-- 22/12/2026, pedidos do usuário (Financeiro):
-- 1) Kombi: parcelamento por trechos com destino próprio (purchase_asset_decisions.segments). Dez/2026 a mar/2027
--    R$ 5.000/mês na PG Engenharia Klaus; o saldo segue de abr/2027 em diante em parcelas de R$ 4.583,33 rateadas pelas
--    horas dos serviços ativos da Suzano. O rateio antigo de out e nov sai no reprocessamento das compras.
-- 2) Café da manhã pago na folha (rubrica 434): lançado nos serviços pelas horas do mês, em work_entries marcadas com
--    payroll_ym (substituídas a cada leitura do extrato).
-- 3) PJ ainda sem código de compras: reconhecido pelo nome na descrição (code '*' + desc_match) e lançado no cliente fixo
--    (target_client_id). Cristiano Binati e Julio Cesar Ribeiro → MARS MM.
ALTER TABLE public.purchase_asset_decisions ADD COLUMN IF NOT EXISTS segments jsonb;
UPDATE public.purchase_asset_decisions
SET segments = '[{"start":"2026-12","months":4,"monthly":5000,"target_work_id":"4946fe20-681d-4c09-bd25-bd53a2b292cd"},{"start":"2027-04","monthly":4583.33}]'::jsonb
WHERE id = '0eca10b8-1af8-4256-9270-2a0b36c1f844';

ALTER TABLE public.work_entries ADD COLUMN IF NOT EXISTS payroll_ym text;
CREATE INDEX IF NOT EXISTS work_entries_payroll_ym_idx ON public.work_entries (payroll_ym) WHERE payroll_ym IS NOT NULL;

ALTER TABLE public.pj_purchase_codes ADD COLUMN IF NOT EXISTS desc_match text;
ALTER TABLE public.pj_purchase_codes ADD COLUMN IF NOT EXISTS target_client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL;
INSERT INTO public.pj_purchase_codes (code, pj_name, kind, collaborator_id, desc_match, target_client_id) VALUES
  ('*', 'Cristiano Binati', 'servico', 'b1725b41-999a-4be3-b87f-ae0d331d2321', 'BINATI', '2bdaa336-23f9-473c-93bb-c3188c134545'),
  ('*', 'Julio Cesar Ribeiro', 'servico', 'a48e18c9-1774-4b88-9d99-2b5381aec99f', 'JULIO CESAR', '2bdaa336-23f9-473c-93bb-c3188c134545')
ON CONFLICT (code, pj_name) DO UPDATE SET kind = EXCLUDED.kind, collaborator_id = EXCLUDED.collaborator_id, desc_match = EXCLUDED.desc_match, target_client_id = EXCLUDED.target_client_id;

CREATE OR REPLACE FUNCTION public.refresh_pj_invoice_months(p_ym text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM public.pj_invoice_months WHERE p_ym IS NULL OR ym = p_ym;
  INSERT INTO public.pj_invoice_months (collaborator_id, ym, amount)
  SELECT p.collaborator_id, l.ref_month, sum(coalesce((i->>'amount')::numeric, 0))
  FROM public.purchase_cc_lines l
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(l.items) = 'array' THEN l.items ELSE '[]'::jsonb END) i
  JOIN public.pj_purchase_codes p ON p.kind = 'servico' AND p.collaborator_id IS NOT NULL
    AND (upper(trim(i->>'code')) = p.code
      OR (p.code = '*' AND p.desc_match IS NOT NULL AND upper(trim(i->>'code')) ~ '^S[AP]' AND upper(i->>'desc') LIKE '%' || upper(p.desc_match) || '%'))
  WHERE l.ref_month >= '2026-10' AND (p_ym IS NULL OR l.ref_month = p_ym)
  GROUP BY p.collaborator_id, l.ref_month;
$$;
REVOKE ALL ON FUNCTION public.refresh_pj_invoice_months(text) FROM public, anon, authenticated;
SELECT public.refresh_pj_invoice_months(NULL);
