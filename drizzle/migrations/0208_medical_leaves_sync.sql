ALTER TABLE public.medical_leaves
  ADD COLUMN IF NOT EXISTS cid text,
  ADD COLUMN IF NOT EXISTS cid_description text,
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS file_path text,
  ADD COLUMN IF NOT EXISTS drive_item_id text,
  ADD COLUMN IF NOT EXISTS ai_raw jsonb;
ALTER TABLE public.medical_leaves ADD CONSTRAINT medical_leaves_source_check CHECK (source IN ('manual','planilha','pasta'));
ALTER TABLE public.medical_leaves ADD CONSTRAINT medical_leaves_drive_item_id_key UNIQUE (drive_item_id);

CREATE TABLE public.cid_codes (
  code text PRIMARY KEY,
  description text NOT NULL
);
GRANT SELECT ON public.cid_codes TO authenticated;
GRANT ALL ON public.cid_codes TO service_role;
ALTER TABLE public.cid_codes ENABLE ROW LEVEL SECURITY;
CREATE POLICY cid_codes_read ON public.cid_codes FOR SELECT TO authenticated USING (true);

CREATE TABLE public.medical_leave_sync_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  folder text,
  processed int NOT NULL DEFAULT 0,
  created int NOT NULL DEFAULT 0,
  renamed int NOT NULL DEFAULT 0,
  errors jsonb NOT NULL DEFAULT '[]'::jsonb
);
GRANT SELECT ON public.medical_leave_sync_runs TO authenticated;
GRANT ALL ON public.medical_leave_sync_runs TO service_role;
ALTER TABLE public.medical_leave_sync_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY medical_leave_sync_runs_read ON public.medical_leave_sync_runs FOR SELECT TO authenticated USING (public.can_access_page('/ausencias'));