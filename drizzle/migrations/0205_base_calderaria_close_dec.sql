CREATE OR REPLACE FUNCTION public.block_base_calderaria_alloc() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE d date;
BEGIN
  IF NEW.work_id IS NULL THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT 1 FROM works w WHERE w.id=NEW.work_id AND w.name ILIKE 'base calde%') THEN RETURN NEW; END IF;
  SELECT schedule_date INTO d FROM daily_schedules WHERE id=NEW.schedule_id;
  IF d >= DATE '2026-12-01' THEN
    RAISE EXCEPTION 'A Base Calderaria foi encerrada em 30/11/2026: escale no serviço próprio do pedido.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_block_base_calderaria ON public.daily_allocations;
CREATE TRIGGER trg_block_base_calderaria BEFORE INSERT OR UPDATE OF work_id, schedule_id ON public.daily_allocations
FOR EACH ROW EXECUTE FUNCTION public.block_base_calderaria_alloc();
SELECT cron.schedule('inativar-base-calderaria', '0 3 1 12 *', $c$UPDATE public.works SET active=false WHERE name ILIKE 'base calde%' AND active$c$);