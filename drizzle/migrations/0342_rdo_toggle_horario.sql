-- 21/12/2026 (pedido do usuário): toggle de horário em cada RDO.
--   Segunda a sexta, turno do dia: 07:36 às 17:00 (day_hours = '0736') ou 07:00 às 16:24 (day_hours = '0700').
--   Sábado e domingo, turno do dia: 07:00 às 16:00, sempre.
--   Sem escolha no RDO (day_hours nulo) vale o horário do serviço (07:00 → '0700', senão '0736').
-- Mudar o toggle muda o horário de todo o efetivo do RDO (menos o dia dividido com outro serviço, que tem faixa própria);
-- quem entra no RDO depois (Programação, Adicionar, integração, troca de serviço) já entra no horário do RDO.
ALTER TABLE public.rdos ADD COLUMN IF NOT EXISTS day_hours text;
ALTER TABLE public.rdos DROP CONSTRAINT IF EXISTS rdos_day_hours_check;
ALTER TABLE public.rdos ADD CONSTRAINT rdos_day_hours_check CHECK (day_hours IS NULL OR day_hours IN ('0736', '0700'));

-- Horário padrão do RDO no dia (nulo no turno da noite).
CREATE OR REPLACE FUNCTION public.rdo_day_times(_rdo_id uuid, OUT entry_time time, OUT exit_time time)
 LANGUAGE sql STABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN coalesce(r.shift, 'day') <> 'day' THEN NULL
              WHEN extract(dow FROM r.report_date) IN (0, 6) THEN time '07:00'
              WHEN coalesce(r.day_hours, CASE WHEN w.entry_time = time '07:00' THEN '0700' ELSE '0736' END) = '0700' THEN time '07:00'
              ELSE time '07:36' END,
         CASE WHEN coalesce(r.shift, 'day') <> 'day' THEN NULL
              WHEN extract(dow FROM r.report_date) IN (0, 6) THEN time '16:00'
              WHEN coalesce(r.day_hours, CASE WHEN w.entry_time = time '07:00' THEN '0700' ELSE '0736' END) = '0700' THEN time '16:24'
              ELSE time '17:00' END
    FROM rdos r JOIN works w ON w.id = r.work_id
   WHERE r.id = _rdo_id
$function$;

-- Quem entra no RDO com um horário padrão (ou sem horário) recebe o horário do RDO. Horário diferente digitado/escolhido
-- e a parte de dia dividido (split_from_id) ficam como vieram.
CREATE OR REPLACE FUNCTION public.rdo_workforce_default_hours()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE t record;
BEGIN
  IF NEW.split_from_id IS NOT NULL THEN RETURN NEW; END IF;
  IF NOT ((NEW.entry_time IS NULL AND NEW.exit_time IS NULL)
          OR (NEW.entry_time, NEW.exit_time) IN ((time '07:36', time '17:00'), (time '07:00', time '16:24'),
                                                 (time '07:00', time '16:00'), (time '07:00', time '17:00'))) THEN
    RETURN NEW;
  END IF;
  SELECT * INTO t FROM public.rdo_day_times(NEW.rdo_id);
  IF t.entry_time IS NOT NULL THEN NEW.entry_time := t.entry_time; NEW.exit_time := t.exit_time; END IF;
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS trg_rdo_workforce_default_hours ON public.rdo_workforce;
CREATE TRIGGER trg_rdo_workforce_default_hours BEFORE INSERT ON public.rdo_workforce
  FOR EACH ROW EXECUTE FUNCTION public.rdo_workforce_default_hours();

-- Toggle do RDO: grava a escolha e aplica o horário a todo o efetivo do turno do dia (menos dia dividido).
CREATE OR REPLACE FUNCTION public.rdo_set_day_hours(_rdo_id uuid, _mode text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t record;
BEGIN
  IF _mode NOT IN ('0736', '0700') THEN RAISE EXCEPTION 'Horário inválido'; END IF;
  IF NOT public.can_edit_rdo(_rdo_id) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  UPDATE rdos SET day_hours = _mode WHERE id = _rdo_id;
  SELECT * INTO t FROM public.rdo_day_times(_rdo_id);
  IF t.entry_time IS NULL THEN RETURN; END IF;
  UPDATE rdo_workforce rw
     SET entry_time = t.entry_time, exit_time = t.exit_time
   WHERE rw.rdo_id = _rdo_id AND rw.split_from_id IS NULL
     AND NOT EXISTS (SELECT 1 FROM rdo_workforce k WHERE k.split_from_id = rw.id);
END $function$;

REVOKE ALL ON FUNCTION public.rdo_set_day_hours(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.rdo_set_day_hours(uuid, text) TO authenticated;
