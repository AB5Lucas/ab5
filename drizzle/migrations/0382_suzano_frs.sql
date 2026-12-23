-- FRs da Suzano: leitura do Portal EVA (Apontamento de Serviços), PDF da FR e e-mail de faturamento (janela dia 1 a 20).
CREATE TABLE IF NOT EXISTS public.suzano_frs_config (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  active boolean NOT NULL DEFAULT true,
  to_emails text[] NOT NULL DEFAULT ARRAY['adm2@ab5.com.br', 'adm4@ab5.com.br'],
  cc_emails text[] NOT NULL DEFAULT ARRAY['marcelo@ab5.com.br', 'viviane@ab5.com.br', 'sidney.pestana@ab5.com.br', 'marcelo.negro@ab5.com.br'],
  notify_user_ids uuid[] NOT NULL DEFAULT '{}',
  last_send_day integer NOT NULL DEFAULT 20 CHECK (last_send_day BETWEEN 1 AND 28),
  started_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
--> statement-breakpoint
INSERT INTO public.suzano_frs_config (id, notify_user_ids)
SELECT 1, coalesce(array_agg(id), '{}') FROM public.users_profiles WHERE active AND lower(email) = 'adm4@ab5.com.br'
ON CONFLICT (id) DO NOTHING;
--> statement-breakpoint
-- Um registro por apontamento do portal (o número da FR só existe depois da aprovação).
CREATE TABLE IF NOT EXISTS public.suzano_frs (
  confirmation_id text PRIMARY KEY,
  po_number text NOT NULL,
  title text NOT NULL DEFAULT '',
  portal_status text NOT NULL,
  portal_updated_at timestamptz,
  frs_number text UNIQUE,
  po_item text,
  description text,
  amount numeric(14,2),
  payment_term text,
  pdf_path text,
  approved_on date,
  email_status text NOT NULL DEFAULT 'aguardando_fr'
    CHECK (email_status IN ('historico', 'aguardando_fr', 'aguardando_data', 'enviar', 'na_fila', 'enviado', 'erro')),
  send_on date,
  queued_at timestamptz,
  sent_at timestamptz,
  email_subject text,
  email_text text,
  error text,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  checked_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS suzano_frs_email_status_idx ON public.suzano_frs (email_status);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS public.suzano_frs_runs (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL,
  ok boolean NOT NULL,
  message text,
  details jsonb
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS suzano_frs_runs_at_idx ON public.suzano_frs_runs (at DESC);
--> statement-breakpoint
ALTER TABLE public.suzano_frs_config ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.suzano_frs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.suzano_frs_runs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Leitura para quem acessa Pedidos; gravação só pelo servidor (service role) e pelas funções abaixo.
CREATE POLICY "suzano frs config read" ON public.suzano_frs_config FOR SELECT TO authenticated USING (public.can_access_page_strict('/fechamentos/suzano'));
--> statement-breakpoint
CREATE POLICY "suzano frs read" ON public.suzano_frs FOR SELECT TO authenticated USING (public.can_access_page_strict('/fechamentos/suzano'));
--> statement-breakpoint
CREATE POLICY "suzano frs runs read" ON public.suzano_frs_runs FOR SELECT TO authenticated USING (public.can_access_page_strict('/fechamentos/suzano'));
--> statement-breakpoint
CREATE POLICY "suzano frs config write" ON public.suzano_frs_config FOR UPDATE TO authenticated
  USING (public.can_access_page_strict('/fechamentos/suzano')) WITH CHECK (public.can_access_page_strict('/fechamentos/suzano'));
--> statement-breakpoint
INSERT INTO storage.buckets (id, name, public) VALUES ('suzano-frs', 'suzano-frs', false) ON CONFLICT (id) DO NOTHING;
--> statement-breakpoint
CREATE POLICY "suzano frs pdf read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'suzano-frs' AND public.can_access_page_strict('/fechamentos/suzano'));
--> statement-breakpoint
-- Conferência no portal às 9h, 12h, 15h e 18h de Brasília (todos os dias) e envio dos acumulados às 8h do dia 1.
SELECT cron.schedule('suzano-frs', '0 12,15,18,21 * * *', replace(command, '"daily"', '"suzano-frs"'))
FROM cron.job WHERE jobname = 'billing-excel-daily' AND command LIKE '%"daily"%';
--> statement-breakpoint
SELECT cron.schedule('suzano-frs-dia1', '0 11 1 * *', replace(command, '"daily"', '"suzano-frs"'))
FROM cron.job WHERE jobname = 'billing-excel-daily' AND command LIKE '%"daily"%';
