CREATE TABLE public.candidates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  data_cadastro date, data_recebimento date, data_entrevista date,
  nome text NOT NULL, nome_norm text NOT NULL DEFAULT '',
  cidade text, sexo text, idade integer, data_nascimento date,
  contato_principal text, contato_secundario text, email text,
  phones text[] NOT NULL DEFAULT '{}',
  funcao_primaria text, funcao_secundaria text,
  familia_primaria text, familia_secundaria text,
  familias jsonb NOT NULL DEFAULT '[]'::jsonb,
  observacao text,
  origem text NOT NULL DEFAULT 'manual' CHECK (origem IN ('planilha','pasta','manual')),
  aba text,
  file_name text, drive_item_id text UNIQUE, file_url text, suggested_name text,
  ai jsonb, ai_raw jsonb,
  status text NOT NULL DEFAULT 'disponivel' CHECK (status IN ('disponivel','contratado','descartado')),
  collaborator_id uuid REFERENCES public.collaborators(id) ON DELETE SET NULL,
  hiring_request_id uuid REFERENCES public.hiring_requests(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX candidates_nome_norm_idx ON public.candidates(nome_norm);
CREATE INDEX candidates_receb_idx ON public.candidates(data_recebimento);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.candidates TO authenticated;
GRANT ALL ON public.candidates TO service_role;
ALTER TABLE public.candidates ENABLE ROW LEVEL SECURITY;
CREATE POLICY candidates_all ON public.candidates FOR ALL TO authenticated
  USING (public.is_active_user() AND public.can_access_page('/demandas/contratacoes'))
  WITH CHECK (public.is_active_user() AND public.can_access_page('/demandas/contratacoes'));

CREATE TABLE public.candidate_function_map (raw text PRIMARY KEY, family text);
GRANT SELECT ON public.candidate_function_map TO authenticated;
GRANT ALL ON public.candidate_function_map TO service_role;
ALTER TABLE public.candidate_function_map ENABLE ROW LEVEL SECURITY;
CREATE POLICY candidate_function_map_read ON public.candidate_function_map FOR SELECT TO authenticated USING (public.can_access_page('/demandas/contratacoes'));

CREATE TABLE public.candidate_sync_files (
  drive_item_id text PRIMARY KEY, name text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','done','error','skipped')),
  last_error text, suggested_name text, attempts integer NOT NULL DEFAULT 0, attempt_date date,
  ai_raw jsonb, candidate_id uuid REFERENCES public.candidates(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.candidate_sync_files TO authenticated;
GRANT ALL ON public.candidate_sync_files TO service_role;
ALTER TABLE public.candidate_sync_files ENABLE ROW LEVEL SECURITY;
CREATE POLICY candidate_sync_files_read ON public.candidate_sync_files FOR SELECT TO authenticated USING (public.can_access_page('/demandas/contratacoes'));

CREATE TABLE public.candidate_sync_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), started_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz,
  processed integer NOT NULL DEFAULT 0, created integer NOT NULL DEFAULT 0, linked integer NOT NULL DEFAULT 0,
  renamed integer NOT NULL DEFAULT 0, pending integer NOT NULL DEFAULT 0, errors jsonb NOT NULL DEFAULT '[]'::jsonb
);
GRANT SELECT ON public.candidate_sync_runs TO authenticated;
GRANT ALL ON public.candidate_sync_runs TO service_role;
ALTER TABLE public.candidate_sync_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY candidate_sync_runs_read ON public.candidate_sync_runs FOR SELECT TO authenticated USING (public.can_access_page('/demandas/contratacoes'));

CREATE TABLE public.candidate_sync_state (id boolean PRIMARY KEY DEFAULT true CHECK(id), lease_until timestamptz, lease_token uuid, paused_reason text);
GRANT ALL ON public.candidate_sync_state TO service_role;
ALTER TABLE public.candidate_sync_state ENABLE ROW LEVEL SECURITY;
INSERT INTO public.candidate_sync_state(id) VALUES (true);

CREATE FUNCTION public.candidate_sync_acquire(p_token uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$ BEGIN UPDATE public.candidate_sync_state SET lease_until=now()+interval '10 minutes',lease_token=p_token WHERE id AND (lease_until IS NULL OR lease_until<now()); RETURN FOUND; END $$;
REVOKE ALL ON FUNCTION public.candidate_sync_acquire(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.candidate_sync_acquire(uuid) TO service_role;
CREATE FUNCTION public.candidate_sync_claim(p_id text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$ BEGIN UPDATE public.candidate_sync_files SET attempts=CASE WHEN attempt_date=(now() AT TIME ZONE 'America/Sao_Paulo')::date THEN attempts+1 ELSE 1 END,attempt_date=(now() AT TIME ZONE 'America/Sao_Paulo')::date,status='processing',updated_at=now() WHERE drive_item_id=p_id AND status NOT IN ('done','skipped') AND (attempt_date IS DISTINCT FROM (now() AT TIME ZONE 'America/Sao_Paulo')::date OR attempts<3); RETURN FOUND; END $$;
REVOKE ALL ON FUNCTION public.candidate_sync_claim(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.candidate_sync_claim(text) TO service_role;