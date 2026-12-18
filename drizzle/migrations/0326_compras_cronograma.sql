-- Compras › Comprador › Cronograma (pedido do usuário, 18/12/2026): programação mensal das compras, gerada no HUB pelas
-- regras da skill "cronograma-compras" (dias úteis, feriados e exceções informadas). Só orientação: não trava compra.
-- Uma linha por mês (dia 1); events guarda as atividades calculadas e message o texto pronto para o WhatsApp.
-- Todos os usuários ativos leem; só quem acessa o Comprador (ou admin) programa.
CREATE TABLE IF NOT EXISTS public.purchase_schedules (
  month date PRIMARY KEY CHECK (extract(day FROM month) = 1),
  exceptions jsonb NOT NULL DEFAULT '[]'::jsonb,
  events jsonb NOT NULL DEFAULT '[]'::jsonb,
  message text,
  updated_by uuid DEFAULT auth.uid(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE public.purchase_schedules ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY purchase_schedules_read ON public.purchase_schedules FOR SELECT TO authenticated USING (public.is_active_user());
--> statement-breakpoint
CREATE POLICY purchase_schedules_insert ON public.purchase_schedules FOR INSERT TO authenticated WITH CHECK (public.purchase_is_buyer());
--> statement-breakpoint
CREATE POLICY purchase_schedules_update ON public.purchase_schedules FOR UPDATE TO authenticated USING (public.purchase_is_buyer()) WITH CHECK (public.purchase_is_buyer());
--> statement-breakpoint
CREATE POLICY purchase_schedules_delete ON public.purchase_schedules FOR DELETE TO authenticated USING (public.purchase_is_buyer());
--> statement-breakpoint
REVOKE ALL ON public.purchase_schedules FROM anon;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_schedules TO authenticated;
