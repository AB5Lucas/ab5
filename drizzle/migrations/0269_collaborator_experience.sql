-- Contrato de experiência (09/12/2026, pedido do usuário): todo colaborador novo (efetivo; PJ e intermitente ficam fora)
-- entra em experiência: 1º período de 45 dias a partir da admissão e, se renovado, 2º período de mais 45 (até o 90º dia).
-- experience_status: first (1º período), second (renovado), dismissed (dispensado na experiência). Nulo = sem experiência.
-- Depois do 90º dia no 2º período a tela trata como efetivado. Cada mudança vai para o Histórico (collaborator_changes, kind experiencia).

ALTER TABLE public.collaborators ADD COLUMN IF NOT EXISTS experience_status text;
ALTER TABLE public.collaborators ADD COLUMN IF NOT EXISTS experience_start date;
ALTER TABLE public.collaborators DROP CONSTRAINT IF EXISTS collaborators_experience_status_check;
ALTER TABLE public.collaborators ADD CONSTRAINT collaborators_experience_status_check
  CHECK (experience_status IS NULL OR experience_status IN ('first','second','dismissed'));

ALTER TABLE public.collaborator_changes DROP CONSTRAINT IF EXISTS collaborator_changes_kind_check;
ALTER TABLE public.collaborator_changes ADD CONSTRAINT collaborator_changes_kind_check CHECK (kind IN ('funcao','salario','experiencia'));

-- Quem já está dentro dos 90 dias da admissão (efetivos ativos): até o 45º dia no 1º período; do 46º ao 90º, no 2º.
UPDATE public.collaborators SET
  experience_start = hire_date,
  experience_status = CASE WHEN (now() AT TIME ZONE 'America/Sao_Paulo')::date <= hire_date + 44 THEN 'first' ELSE 'second' END
WHERE status = 'active' AND experience_status IS NULL AND hire_date IS NOT NULL
  AND COALESCE(contract_type::text, 'efetivo') = 'efetivo'
  AND hire_date > (now() AT TIME ZONE 'America/Sao_Paulo')::date - 90;

-- Novo colaborador entra em experiência; mudar a admissão durante a experiência move o início junto.
CREATE OR REPLACE FUNCTION public.collaborators_experience_defaults()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.experience_status IS NULL AND NEW.status = 'active' AND COALESCE(NEW.contract_type::text, 'efetivo') = 'efetivo' THEN
      NEW.experience_status := 'first';
    END IF;
    IF NEW.experience_status IS NOT NULL AND NEW.experience_start IS NULL THEN
      NEW.experience_start := COALESCE(NEW.hire_date, (now() AT TIME ZONE 'America/Sao_Paulo')::date);
    END IF;
  ELSIF NEW.hire_date IS DISTINCT FROM OLD.hire_date AND NEW.hire_date IS NOT NULL
        AND NEW.experience_status IN ('first','second') AND NEW.experience_start IS NOT DISTINCT FROM OLD.experience_start THEN
    NEW.experience_start := NEW.hire_date;
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS trg_collaborators_experience_defaults ON public.collaborators;
CREATE TRIGGER trg_collaborators_experience_defaults BEFORE INSERT OR UPDATE OF hire_date ON public.collaborators
  FOR EACH ROW EXECUTE FUNCTION public.collaborators_experience_defaults();

-- Histórico: início, renovação e dispensa.
CREATE OR REPLACE FUNCTION public.collaborators_log_experience()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  s date := NEW.experience_start;
  today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  IF NEW.experience_status IS NOT DISTINCT FROM (CASE WHEN TG_OP = 'UPDATE' THEN OLD.experience_status END) OR s IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.experience_status = 'first' THEN
    INSERT INTO public.collaborator_changes (collaborator_id, kind, effective_date, note)
    VALUES (NEW.id, 'experiencia', s, '1º período de experiência: ' || to_char(s, 'DD/MM/YYYY') || ' a ' || to_char(s + 44, 'DD/MM/YYYY'));
  ELSIF NEW.experience_status = 'second' THEN
    INSERT INTO public.collaborator_changes (collaborator_id, kind, effective_date, note)
    VALUES (NEW.id, 'experiencia', s + 45, 'Experiência renovada — 2º período: ' || to_char(s + 45, 'DD/MM/YYYY') || ' a ' || to_char(s + 89, 'DD/MM/YYYY'));
  ELSIF NEW.experience_status = 'dismissed' THEN
    INSERT INTO public.collaborator_changes (collaborator_id, kind, effective_date, note)
    VALUES (NEW.id, 'experiencia', COALESCE(NEW.termination_date, today), 'Dispensado na experiência');
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS trg_collaborators_log_experience ON public.collaborators;
CREATE TRIGGER trg_collaborators_log_experience AFTER INSERT OR UPDATE OF experience_status ON public.collaborators
  FOR EACH ROW EXECUTE FUNCTION public.collaborators_log_experience();
