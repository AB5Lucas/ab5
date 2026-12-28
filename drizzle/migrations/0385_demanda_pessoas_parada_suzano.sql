-- 28/12/2026 (pedido do usuário): demanda de pessoas da parada da Suzano (PG Engenharia Klaus) já programada no HUB,
-- com o quantitativo por dia, turno e função, para a Programação e para a skill de programação (fora do HUB) enxergarem
-- a demanda mesmo sem nomes escalados.
-- Fonte: planilha "Klauss Essem - Parada Suzano 2027 Custos para Lucas.xlsx", aba "Klauss Essem", linhas 21–28
-- (Dia: Coordenador, TST, Líder, Montador; Noite: TST, Líder, Montador), de 28/12/2026 em diante (dias passados fora).
--
-- work_staffing_demands: uma linha por serviço × dia × turno × função, com a quantidade pedida.
--   position_pattern = expressão regular (sem diferenciar maiúsculas) sobre o nome do cargo, para contar quem já está
--   escalado naquela função; role_order decide a ordem de exibição e a 1ª função que casa com o cargo.
-- v_work_staffing_demand: demanda × escalados por serviço, dia e função (escalados = daily_allocations do dia no serviço,
--   pelo cargo da escala ou do cadastro). O turno noturno é do serviço inteiro (schedule_work_night), então os escalados
--   são comparados com a soma dia + noite.
CREATE TABLE IF NOT EXISTS public.work_staffing_demands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id uuid NOT NULL REFERENCES public.works(id) ON DELETE CASCADE,
  demand_date date NOT NULL,
  shift text NOT NULL DEFAULT 'dia' CHECK (shift IN ('dia', 'noite')),
  role text NOT NULL,
  role_order int NOT NULL DEFAULT 9,
  position_pattern text NOT NULL,
  quantity int NOT NULL CHECK (quantity >= 0),
  source text,
  notes text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (work_id, demand_date, shift, role)
);
CREATE INDEX IF NOT EXISTS work_staffing_demands_date_idx ON public.work_staffing_demands (demand_date);
ALTER TABLE public.work_staffing_demands ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wsd_read ON public.work_staffing_demands;
CREATE POLICY wsd_read ON public.work_staffing_demands FOR SELECT TO authenticated USING (public.is_active_user());
DROP POLICY IF EXISTS wsd_write ON public.work_staffing_demands;
CREATE POLICY wsd_write ON public.work_staffing_demands FOR ALL TO authenticated USING (public.can_write()) WITH CHECK (public.can_write());

CREATE OR REPLACE VIEW public.v_work_staffing_demand WITH (security_invoker = true) AS
WITH d AS (
  SELECT work_id, demand_date, role, min(role_order) AS role_order, min(position_pattern) AS position_pattern,
         sum(quantity) FILTER (WHERE shift = 'dia')::int AS qty_day,
         sum(quantity) FILTER (WHERE shift = 'noite')::int AS qty_night,
         sum(quantity)::int AS qty_total
    FROM public.work_staffing_demands
   GROUP BY work_id, demand_date, role
), a AS (
  -- cada escalado conta na 1ª função (role_order) do serviço/dia cujo padrão casa com o cargo
  SELECT DISTINCT ON (al.id) al.work_id, s.schedule_date, d.role, al.collaborator_id, c.full_name
    FROM public.daily_allocations al
    JOIN public.daily_schedules s ON s.id = al.schedule_id
    JOIN public.collaborators c ON c.id = al.collaborator_id
    LEFT JOIN public.positions p ON p.id = coalesce(al.position_id, c.position_id)
    JOIN d ON d.work_id = al.work_id AND d.demand_date = s.schedule_date AND p.name ~* d.position_pattern
   ORDER BY al.id, d.role_order
)
SELECT d.work_id, w.name AS work_name, w.client_id, cl.name AS client_name,
       d.demand_date, d.role, d.role_order,
       coalesce(d.qty_day, 0) AS qty_day, coalesce(d.qty_night, 0) AS qty_night, d.qty_total,
       count(a.collaborator_id)::int AS allocated,
       greatest(d.qty_total - count(a.collaborator_id), 0)::int AS missing,
       coalesce(array_agg(a.full_name ORDER BY a.full_name) FILTER (WHERE a.full_name IS NOT NULL), '{}') AS allocated_names
  FROM d
  JOIN public.works w ON w.id = d.work_id
  LEFT JOIN public.clients cl ON cl.id = w.client_id
  LEFT JOIN a ON a.work_id = d.work_id AND a.schedule_date = d.demand_date AND a.role = d.role
 GROUP BY d.work_id, w.name, w.client_id, cl.name, d.demand_date, d.role, d.role_order, d.qty_day, d.qty_night, d.qty_total;
GRANT SELECT ON public.v_work_staffing_demand TO authenticated;

-- Parada da Suzano, PG Engenharia Klaus (4946fe20-681d-4c09-bd25-bd53a2b292cd), por períodos da planilha
-- (weekdays_only = só de segunda a sexta; sábados/domingos fora quando a planilha deixa vazio).
INSERT INTO public.work_staffing_demands (work_id, demand_date, shift, role, role_order, position_pattern, quantity, source)
SELECT '4946fe20-681d-4c09-bd25-bd53a2b292cd'::uuid, g.d::date, v.s, v.r,
       CASE v.r WHEN 'Coordenador' THEN 1 WHEN 'Líder' THEN 2 WHEN 'TST' THEN 3 WHEN 'Montador' THEN 4 END,
       CASE v.r WHEN 'Coordenador' THEN '^(coordenador|supervisor|encarregado)' WHEN 'Líder' THEN '^l[ií]der'
                WHEN 'TST' THEN 'seguran' WHEN 'Montador' THEN '^montador' END,
       v.q, 'Planilha Klauss Essem - Parada Suzano 2027'
  FROM (VALUES
    (DATE '2026-12-28', DATE '2026-12-30', true, 'dia', 'Coordenador', 1),
    (DATE '2026-12-28', DATE '2026-12-30', true, 'dia', 'TST', 1),
    (DATE '2026-12-28', DATE '2026-12-30', true, 'dia', 'Líder', 1),
    (DATE '2026-12-28', DATE '2026-12-30', true, 'dia', 'Montador', 9),
    (DATE '2027-01-04', DATE '2027-02-05', true, 'dia', 'Coordenador', 1),
    (DATE '2027-01-04', DATE '2027-02-05', true, 'dia', 'TST', 1),
    (DATE '2027-01-04', DATE '2027-02-05', true, 'dia', 'Líder', 1),
    (DATE '2027-01-04', DATE '2027-02-05', true, 'dia', 'Montador', 9),
    (DATE '2027-02-09', DATE '2027-02-09', false, 'dia', 'Coordenador', 1),
    (DATE '2027-02-09', DATE '2027-02-09', false, 'dia', 'TST', 2),
    (DATE '2027-02-09', DATE '2027-02-09', false, 'dia', 'Líder', 1),
    (DATE '2027-02-09', DATE '2027-02-09', false, 'dia', 'Montador', 10),
    (DATE '2027-02-09', DATE '2027-02-09', false, 'noite', 'TST', 2),
    (DATE '2027-02-09', DATE '2027-02-09', false, 'noite', 'Líder', 1),
    (DATE '2027-02-09', DATE '2027-02-09', false, 'noite', 'Montador', 10),
    (DATE '2027-02-10', DATE '2027-02-14', false, 'dia', 'Coordenador', 1),
    (DATE '2027-02-10', DATE '2027-02-14', false, 'dia', 'TST', 1),
    (DATE '2027-02-10', DATE '2027-02-14', false, 'dia', 'Líder', 1),
    (DATE '2027-02-10', DATE '2027-02-14', false, 'dia', 'Montador', 6),
    (DATE '2027-02-10', DATE '2027-02-14', false, 'noite', 'TST', 1),
    (DATE '2027-02-10', DATE '2027-02-14', false, 'noite', 'Líder', 1),
    (DATE '2027-02-10', DATE '2027-02-14', false, 'noite', 'Montador', 6),
    (DATE '2027-02-15', DATE '2027-02-15', false, 'dia', 'Coordenador', 1),
    (DATE '2027-02-15', DATE '2027-02-15', false, 'dia', 'TST', 2),
    (DATE '2027-02-15', DATE '2027-02-15', false, 'dia', 'Líder', 1),
    (DATE '2027-02-15', DATE '2027-02-15', false, 'dia', 'Montador', 15),
    (DATE '2027-02-15', DATE '2027-02-15', false, 'noite', 'TST', 2),
    (DATE '2027-02-15', DATE '2027-02-15', false, 'noite', 'Líder', 1),
    (DATE '2027-02-15', DATE '2027-02-15', false, 'noite', 'Montador', 15),
    (DATE '2027-02-16', DATE '2027-02-23', false, 'dia', 'Coordenador', 1),
    (DATE '2027-02-16', DATE '2027-02-23', false, 'dia', 'TST', 1),
    (DATE '2027-02-16', DATE '2027-02-23', false, 'dia', 'Líder', 1),
    (DATE '2027-02-16', DATE '2027-02-23', false, 'dia', 'Montador', 12),
    (DATE '2027-02-16', DATE '2027-02-23', false, 'noite', 'TST', 1),
    (DATE '2027-02-16', DATE '2027-02-23', false, 'noite', 'Líder', 1),
    (DATE '2027-02-16', DATE '2027-02-23', false, 'noite', 'Montador', 12),
    (DATE '2027-02-24', DATE '2027-02-24', false, 'dia', 'Coordenador', 1),
    (DATE '2027-02-24', DATE '2027-02-24', false, 'dia', 'TST', 2),
    (DATE '2027-02-24', DATE '2027-02-24', false, 'dia', 'Líder', 1),
    (DATE '2027-02-24', DATE '2027-02-24', false, 'dia', 'Montador', 15),
    (DATE '2027-02-24', DATE '2027-02-24', false, 'noite', 'TST', 2),
    (DATE '2027-02-24', DATE '2027-02-24', false, 'noite', 'Líder', 1),
    (DATE '2027-02-24', DATE '2027-02-24', false, 'noite', 'Montador', 15),
    (DATE '2027-02-25', DATE '2027-03-01', false, 'dia', 'Coordenador', 1),
    (DATE '2027-02-25', DATE '2027-03-01', false, 'dia', 'TST', 2),
    (DATE '2027-02-25', DATE '2027-03-01', false, 'dia', 'Líder', 1),
    (DATE '2027-02-25', DATE '2027-03-01', false, 'dia', 'Montador', 18),
    (DATE '2027-02-25', DATE '2027-03-01', false, 'noite', 'TST', 2),
    (DATE '2027-02-25', DATE '2027-03-01', false, 'noite', 'Líder', 1),
    (DATE '2027-02-25', DATE '2027-03-01', false, 'noite', 'Montador', 6),
    (DATE '2027-03-02', DATE '2027-03-02', false, 'dia', 'Coordenador', 1),
    (DATE '2027-03-02', DATE '2027-03-02', false, 'dia', 'TST', 2),
    (DATE '2027-03-02', DATE '2027-03-02', false, 'dia', 'Líder', 1),
    (DATE '2027-03-02', DATE '2027-03-02', false, 'dia', 'Montador', 18),
    (DATE '2027-03-02', DATE '2027-03-02', false, 'noite', 'TST', 2),
    (DATE '2027-03-02', DATE '2027-03-02', false, 'noite', 'Líder', 1),
    (DATE '2027-03-02', DATE '2027-03-02', false, 'noite', 'Montador', 18),
    (DATE '2027-03-03', DATE '2027-03-10', true, 'dia', 'Coordenador', 1),
    (DATE '2027-03-03', DATE '2027-03-10', true, 'dia', 'TST', 1),
    (DATE '2027-03-03', DATE '2027-03-10', true, 'dia', 'Líder', 1),
    (DATE '2027-03-03', DATE '2027-03-10', true, 'dia', 'Montador', 18),
    (DATE '2027-03-11', DATE '2027-03-17', true, 'dia', 'Coordenador', 1),
    (DATE '2027-03-11', DATE '2027-03-17', true, 'dia', 'TST', 1),
    (DATE '2027-03-11', DATE '2027-03-17', true, 'dia', 'Líder', 1),
    (DATE '2027-03-11', DATE '2027-03-17', true, 'dia', 'Montador', 4)
  ) AS v(a, b, wd, s, r, q)
  CROSS JOIN LATERAL generate_series(v.a, v.b, interval '1 day') AS g(d)
 WHERE NOT v.wd OR extract(isodow FROM g.d) < 6
ON CONFLICT (work_id, demand_date, shift, role) DO UPDATE SET quantity = EXCLUDED.quantity, updated_at = now();
