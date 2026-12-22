-- Compras › Cronograma (pedido do usuário, 22/12/2026):
-- 1) Só quem tem a alçada Comprador (purchase_alcadas.alcada = 'comprador') programa e altera eventos; os demais só veem.
-- 2) Categoria do evento: Inventário, Envio de SC ou Comprar (os eventos atuais recebem a categoria pelo tipo).
CREATE OR REPLACE FUNCTION public.purchase_schedule_can_edit() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_active_user() AND EXISTS (SELECT 1 FROM purchase_alcadas WHERE user_id = auth.uid() AND alcada = 'comprador')
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.purchase_schedule_can_edit() FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.purchase_schedule_can_edit() TO authenticated;
--> statement-breakpoint
DROP POLICY IF EXISTS purchase_schedules_insert ON public.purchase_schedules;
--> statement-breakpoint
DROP POLICY IF EXISTS purchase_schedules_update ON public.purchase_schedules;
--> statement-breakpoint
DROP POLICY IF EXISTS purchase_schedules_delete ON public.purchase_schedules;
--> statement-breakpoint
CREATE POLICY purchase_schedules_insert ON public.purchase_schedules FOR INSERT TO authenticated WITH CHECK (public.purchase_schedule_can_edit());
--> statement-breakpoint
CREATE POLICY purchase_schedules_update ON public.purchase_schedules FOR UPDATE TO authenticated USING (public.purchase_schedule_can_edit()) WITH CHECK (public.purchase_schedule_can_edit());
--> statement-breakpoint
CREATE POLICY purchase_schedules_delete ON public.purchase_schedules FOR DELETE TO authenticated USING (public.purchase_schedule_can_edit());
--> statement-breakpoint
DROP POLICY IF EXISTS purchase_schedule_events_insert ON public.purchase_schedule_events;
--> statement-breakpoint
DROP POLICY IF EXISTS purchase_schedule_events_update ON public.purchase_schedule_events;
--> statement-breakpoint
DROP POLICY IF EXISTS purchase_schedule_events_delete ON public.purchase_schedule_events;
--> statement-breakpoint
CREATE POLICY purchase_schedule_events_insert ON public.purchase_schedule_events FOR INSERT TO authenticated WITH CHECK (public.purchase_schedule_can_edit());
--> statement-breakpoint
CREATE POLICY purchase_schedule_events_update ON public.purchase_schedule_events FOR UPDATE TO authenticated USING (public.purchase_schedule_can_edit()) WITH CHECK (public.purchase_schedule_can_edit());
--> statement-breakpoint
CREATE POLICY purchase_schedule_events_delete ON public.purchase_schedule_events FOR DELETE TO authenticated USING (public.purchase_schedule_can_edit());
--> statement-breakpoint
ALTER TABLE public.purchase_schedule_events ADD COLUMN IF NOT EXISTS category text
  CHECK (category IS NULL OR category IN ('inventario', 'envio_sc', 'comprar'));
--> statement-breakpoint
UPDATE public.purchase_schedule_events SET category = CASE
  WHEN kind IN ('inventario', 'mars') THEN 'inventario'
  WHEN kind IN ('ferramentas', 'consumo', 'papelaria') THEN 'envio_sc'
  WHEN kind IN ('compra', 'mars-compra') THEN 'comprar' END
WHERE category IS NULL;
