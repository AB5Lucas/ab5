CREATE OR REPLACE FUNCTION public.block_base_calderaria_alloc() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE d date;
BEGIN
  IF NEW.work_id IS NULL THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT 1 FROM works w WHERE w.id=NEW.work_id AND w.name ILIKE 'base calde%') THEN RETURN NEW; END IF;
  SELECT schedule_date INTO d FROM daily_schedules WHERE id=NEW.schedule_id;
  IF d >= DATE '2026-12-01' THEN
    IF TG_OP = 'INSERT' THEN RETURN NULL; END IF;
    RAISE EXCEPTION 'A Base Calderaria foi encerrada em 30/11/2026: escale no serviço próprio do pedido.';
  END IF;
  RETURN NEW;
END $$;