-- 30/12: no popup "Adicionar HP" o usuário escolhe o adicional (Normal × 1, 60% × 1,6 ou 100% × 2).
-- O padrão segue o dia: domingo/feriado 100%, sábado 100% a partir de 16/12/2026 (antes 60%), dia de semana normal.
-- A coluna multiplier deixa de ter padrão: sem valor, o gatilho aplica o padrão do dia; com valor, aceita só 1, 1,6 ou 2.
ALTER TABLE public.prize_hours ALTER COLUMN multiplier DROP DEFAULT;

CREATE OR REPLACE FUNCTION public.prize_hours_validate() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE rate numeric; dow integer; holiday boolean;
BEGIN
 dow := extract(isodow FROM NEW.entry_date);
 SELECT EXISTS(SELECT 1 FROM public.holidays WHERE date = NEW.entry_date) INTO holiday;
 rate := public.collaborator_rate_on(NEW.collaborator_id, NEW.entry_date);
 IF rate IS NULL OR rate <= 0 THEN RAISE EXCEPTION 'Colaborador sem valor hora cadastrado'; END IF;
 NEW.hourly_rate := rate;
 IF NEW.multiplier IS NULL THEN
  NEW.multiplier := CASE WHEN dow=7 OR holiday THEN 2
                         WHEN dow=6 THEN CASE WHEN NEW.entry_date >= DATE '2026-12-16' THEN 2 ELSE 1.6 END
                         ELSE 1 END;
 ELSIF NEW.multiplier NOT IN (1, 1.6, 2) THEN
  RAISE EXCEPTION 'Adicional inválido: use hora normal, 60%% ou 100%%';
 END IF;
 NEW.updated_at := now();
 RETURN NEW;
END $$;
