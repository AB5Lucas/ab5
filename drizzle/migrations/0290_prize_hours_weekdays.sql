-- Horas Prêmio: dia de semana (sem feriado) também pode ser lançado, como hora normal (× 1).
-- Sábado continua × 1,6 (60%); domingo e feriado × 2 (100%).
CREATE OR REPLACE FUNCTION public.prize_hours_validate() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE rate numeric; dow integer; holiday boolean;
BEGIN
 dow := extract(isodow FROM NEW.entry_date);
 SELECT EXISTS(SELECT 1 FROM public.holidays WHERE date = NEW.entry_date) INTO holiday;
 SELECT salary INTO rate FROM public.collaborators WHERE id=NEW.collaborator_id;
 IF rate IS NULL OR rate <= 0 THEN RAISE EXCEPTION 'Colaborador sem valor hora cadastrado'; END IF;
 NEW.hourly_rate := rate;
 NEW.multiplier := CASE WHEN dow=7 OR holiday THEN 2 WHEN dow=6 THEN 1.6 ELSE 1 END;
 NEW.updated_at := now();
 RETURN NEW;
END $$;
