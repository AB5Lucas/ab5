-- Sem VT para a pessoa nos dias escalados em um cliente, a partir de uma data.
-- Primeiro uso: Eliano Tobias de Araujo (300) e Carlos Ferreira dos Santos (1463) na MAHLE, desde o ciclo de 26/11/2026.
CREATE TABLE IF NOT EXISTS public.collaborator_client_no_vt (
  collaborator_id uuid NOT NULL REFERENCES public.collaborators(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  from_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (collaborator_id, client_id)
);
ALTER TABLE public.collaborator_client_no_vt ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ccnv_read ON public.collaborator_client_no_vt;
CREATE POLICY ccnv_read ON public.collaborator_client_no_vt FOR SELECT TO authenticated USING (public.is_active_user());
DROP POLICY IF EXISTS ccnv_write ON public.collaborator_client_no_vt;
CREATE POLICY ccnv_write ON public.collaborator_client_no_vt FOR ALL TO authenticated USING (public.can_write()) WITH CHECK (public.can_write());

-- Escala nova (ou trocada de serviço) nesse cliente entra sem VT, se ninguém marcou o VT à mão.
CREATE OR REPLACE FUNCTION public.allocation_client_no_vt()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.work_id IS NULL OR NEW.vt_override IS NOT NULL AND TG_OP = 'UPDATE' AND NEW.vt_override IS DISTINCT FROM OLD.vt_override THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM collaborator_client_no_vt n
               JOIN works w ON w.id = NEW.work_id AND w.client_id = n.client_id
               JOIN daily_schedules ds ON ds.id = NEW.schedule_id
              WHERE n.collaborator_id = NEW.collaborator_id AND ds.schedule_date >= n.from_date) THEN
    NEW.vt_override := false;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_allocation_client_no_vt ON public.daily_allocations;
CREATE TRIGGER trg_allocation_client_no_vt BEFORE INSERT OR UPDATE OF work_id ON public.daily_allocations
  FOR EACH ROW EXECUTE FUNCTION public.allocation_client_no_vt();

INSERT INTO public.collaborator_client_no_vt (collaborator_id, client_id, from_date)
SELECT c.id, cl.id, DATE '2026-11-26'
  FROM public.collaborators c JOIN public.clients cl ON cl.name = 'MAHLE'
 WHERE c.registration_number IN ('300', '1463')
ON CONFLICT (collaborator_id, client_id) DO UPDATE SET from_date = EXCLUDED.from_date;

-- Dias já escalados desde 26/11/2026.
UPDATE public.daily_allocations a SET vt_override = false
  FROM public.collaborator_client_no_vt n, public.works w, public.daily_schedules ds
 WHERE n.collaborator_id = a.collaborator_id AND w.id = a.work_id AND w.client_id = n.client_id
   AND ds.id = a.schedule_id AND ds.schedule_date >= n.from_date
   AND a.vt_override IS DISTINCT FROM false;

-- COMERCIAL: toda a equipe sem VT desde 26/11/2026 (mesmo jeito da SP ENGENHARIA, 0266/0267).
UPDATE public.clients SET needs_transport_voucher = false WHERE name = 'COMERCIAL';

UPDATE public.schedule_work_vt v
   SET pays_vt = false
  FROM public.works w, public.clients cl, public.daily_schedules s
 WHERE w.id = v.work_id AND cl.id = w.client_id AND s.id = v.schedule_id
   AND cl.name = 'COMERCIAL' AND s.schedule_date >= DATE '2026-11-26' AND v.pays_vt;

UPDATE public.daily_allocations a SET vt_override = false
  FROM public.works w, public.clients cl, public.daily_schedules s
 WHERE w.id = a.work_id AND cl.id = w.client_id AND s.id = a.schedule_id
   AND cl.name = 'COMERCIAL' AND s.schedule_date >= DATE '2026-11-26'
   AND a.vt_override IS DISTINCT FROM false;
