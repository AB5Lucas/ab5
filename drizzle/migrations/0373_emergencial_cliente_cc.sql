-- Compras › Emergencial (pedido do usuário, 23/12/2026): destino = cliente do cadastro; centro de custo = serviço do cliente
-- (vazio = rateio geral) e CC, como nas Solicitações. destination e department guardam os nomes do dia do registro.
ALTER TABLE public.emergency_purchases ADD COLUMN IF NOT EXISTS client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE public.emergency_purchases ADD COLUMN IF NOT EXISTS work_id uuid REFERENCES public.works(id) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE public.emergency_purchases ADD COLUMN IF NOT EXISTS cc_code text;
