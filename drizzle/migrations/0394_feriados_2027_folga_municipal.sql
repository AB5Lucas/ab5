-- 28/12/2026 (pedido do usuário): feriados de 2027 e folga do feriado municipal por semestre.
--
-- 1) Lista geral (holidays): entram Corpus Christi (27/05), Véspera de Natal (24/12) e Véspera de Ano-Novo (31/12),
--    que faltavam no calendário de 2027 enviado pelo usuário (os demais já estavam; 26/03 = Sexta-feira Santa).
INSERT INTO public.holidays (date, name, kind)
SELECT v.d, v.n, 'manual'
  FROM (VALUES (DATE '2027-05-27', 'Corpus Christi'),
               (DATE '2027-12-24', 'Véspera de Natal'),
               (DATE '2027-12-31', 'Véspera de Ano-Novo')) AS v(d, n)
 WHERE NOT EXISTS (SELECT 1 FROM public.holidays h WHERE h.date = v.d);

-- 2) Mogi Mirim: valem só São José (19/03) e o aniversário da cidade (22/10). Saem do catálogo o Dia do Evangélico
--    (escolha do usuário) e o Corpus Christi de Mogi Mirim (agora é feriado geral). Americana: sem feriado municipal.
DELETE FROM public.city_holiday_catalog
 WHERE city = 'Mogi Mirim' AND (name ILIKE 'Dia do Evang%' OR name ILIKE 'Corpus Christi%');

-- 3) Feriados municipais com folga: cada colaborador tem direito a UM por semestre, o da cidade onde atuou na semana
--    do feriado (Mogi Mirim) — quem não está em Mogi Mirim acompanha a sede, Mogi Guaçu. Não conseguindo o da sua
--    cidade, pode folgar no da outra; sem folga no semestre, recebe 100%.
--    A folga conta quando a pessoa está no quadro "Folga" da Programação (daily_status_entries.box_key = 'folga')
--    numa das datas do semestre. Estes dias NÃO entram na lista geral (holidays) por causa de Mogi Mirim; os de
--    Mogi Guaçu continuam também na lista geral, como já estavam.
CREATE TABLE IF NOT EXISTS public.municipal_folga_holidays (
  date date PRIMARY KEY,
  city text NOT NULL,
  name text NOT NULL,
  is_hq boolean NOT NULL DEFAULT false,
  semester int GENERATED ALWAYS AS (CASE WHEN extract(month FROM date) <= 6 THEN 1 ELSE 2 END) STORED,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.municipal_folga_holidays ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS mfh_read ON public.municipal_folga_holidays;
CREATE POLICY mfh_read ON public.municipal_folga_holidays FOR SELECT TO authenticated USING (public.is_active_user());
DROP POLICY IF EXISTS mfh_write ON public.municipal_folga_holidays;
CREATE POLICY mfh_write ON public.municipal_folga_holidays FOR ALL TO authenticated USING (public.can_write()) WITH CHECK (public.can_write());

INSERT INTO public.municipal_folga_holidays (date, city, name, is_hq) VALUES
  ('2027-03-19', 'Mogi Mirim', 'São José (padroeiro de Mogi Mirim)', false),
  ('2027-04-09', 'Mogi Guaçu', 'Aniversário de Mogi Guaçu', true),
  ('2027-10-22', 'Mogi Mirim', 'Aniversário de Mogi Mirim', false),
  ('2027-12-08', 'Mogi Guaçu', 'Padroeira de Mogi Guaçu (Imaculada Conceição)', true)
ON CONFLICT (date) DO UPDATE SET city = EXCLUDED.city, name = EXCLUDED.name, is_hq = EXCLUDED.is_hq;

-- Controle por colaborador ativo × ano × semestre: folgou (1ª data em que esteve no quadro Folga num feriado municipal
-- do semestre), pendente (ainda há feriado do semestre por vir) ou pago_100 (passaram os feriados do semestre sem folga).
CREATE OR REPLACE VIEW public.v_municipal_folga_status WITH (security_invoker = true) AS
WITH sem AS (
  SELECT extract(year FROM date)::int AS year, semester, max(date) AS last_date
    FROM public.municipal_folga_holidays GROUP BY 1, 2
), took AS (
  SELECT DISTINCT ON (e.collaborator_id, extract(year FROM h.date), h.semester)
         e.collaborator_id, extract(year FROM h.date)::int AS year, h.semester, h.date, h.city
    FROM public.daily_status_entries e
    JOIN public.daily_schedules s ON s.id = e.schedule_id
    JOIN public.municipal_folga_holidays h ON h.date = s.schedule_date
   WHERE e.box_key = 'folga'
   ORDER BY e.collaborator_id, extract(year FROM h.date), h.semester, h.date
)
SELECT c.id AS collaborator_id, c.full_name, sem.year, sem.semester,
       t.date AS folga_date, t.city AS folga_city,
       CASE WHEN t.date IS NOT NULL THEN 'folgou'
            WHEN sem.last_date < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 'pago_100'
            ELSE 'pendente' END AS status
  FROM public.collaborators c
  CROSS JOIN sem
  LEFT JOIN took t ON t.collaborator_id = c.id AND t.year = sem.year AND t.semester = sem.semester
 WHERE c.status = 'active';
GRANT SELECT ON public.v_municipal_folga_status TO authenticated;
