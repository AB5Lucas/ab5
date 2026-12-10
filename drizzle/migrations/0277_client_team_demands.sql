-- Aviso de equipe pedida pelo cliente, no quadro do cliente na Programação (pedido do usuário em 10/12/2026).
-- Aparece nos dias do período (weekdays_only: só de segunda a sexta) e deixa o quadro do cliente visível no dia.
CREATE TABLE IF NOT EXISTS public.client_team_demands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  work_id uuid REFERENCES public.works(id) ON DELETE SET NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  weekdays_only boolean NOT NULL DEFAULT false,
  message text NOT NULL,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);
CREATE INDEX IF NOT EXISTS client_team_demands_dates_idx ON public.client_team_demands (start_date, end_date);
ALTER TABLE public.client_team_demands ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ctd_read ON public.client_team_demands;
CREATE POLICY ctd_read ON public.client_team_demands FOR SELECT TO authenticated USING (public.is_active_user());
DROP POLICY IF EXISTS ctd_write ON public.client_team_demands;
CREATE POLICY ctd_write ON public.client_team_demands FOR ALL TO authenticated USING (public.can_write()) WITH CHECK (public.can_write());

-- SUZANO - Contrato Andaimes: equipe pedida pelo cliente para jan–mar/2027 (priorizar o pessoal dos alojamentos).
INSERT INTO public.client_team_demands (client_id, work_id, start_date, end_date, weekdays_only, message)
SELECT w.client_id, w.id, v.s, v.e, v.wd, v.msg
  FROM public.works w JOIN public.clients c ON c.id = w.client_id
  CROSS JOIN (VALUES
    (DATE '2027-01-25', DATE '2027-02-05', true,  '12 Montadores + 01 TST + 01 Encarregado'),
    (DATE '2027-02-15', DATE '2027-02-19', true,  '12 Montadores + 01 TST + 01 Encarregado · trabalho noturno com duas HE'),
    (DATE '2027-02-21', DATE '2027-02-21', false, '06 Montadores + 01 Encarregado'),
    (DATE '2027-02-22', DATE '2027-02-26', true,  '09 Montadores + 01 TST + 01 Encarregado'),
    (DATE '2027-02-28', DATE '2027-02-28', false, '06 Montadores + 01 Encarregado'),
    (DATE '2027-03-01', DATE '2027-03-04', true,  '09 Montadores + 01 TST + 01 Encarregado')
  ) AS v(s, e, wd, msg)
 WHERE c.name = 'SUZANO' AND w.name = 'Contrato Andaimes'
   AND NOT EXISTS (SELECT 1 FROM public.client_team_demands x WHERE x.work_id = w.id AND x.start_date = v.s AND x.end_date = v.e);
