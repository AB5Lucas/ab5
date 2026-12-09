-- Histórico do colaborador (09/12/2026, pedido do usuário): mudança de função e alteração salarial.
-- collaborators.position_since = data da função atual (obrigatória na tela ao mudar a função).
-- collaborator_changes recebe uma linha por mudança, gravada só pelo gatilho (sem INSERT/UPDATE/DELETE pela API).
-- Linhas de salário só são lidas por quem vê salário (administrador ou marcação @salario em Acessos).

ALTER TABLE public.collaborators ADD COLUMN IF NOT EXISTS position_since date;

CREATE TABLE IF NOT EXISTS public.collaborator_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  collaborator_id uuid NOT NULL REFERENCES public.collaborators(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('funcao','salario')),
  effective_date date NOT NULL,
  old_position_id uuid REFERENCES public.positions(id) ON DELETE SET NULL,
  new_position_id uuid REFERENCES public.positions(id) ON DELETE SET NULL,
  old_salary numeric,
  new_salary numeric,
  changed_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS collaborator_changes_collaborator_idx ON public.collaborator_changes (collaborator_id, effective_date);

CREATE OR REPLACE FUNCTION public.can_see_salary()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.is_admin() OR EXISTS (
    SELECT 1 FROM public.user_page_access WHERE user_id = auth.uid() AND path = '@salario' AND allowed
  );
$function$;

ALTER TABLE public.collaborator_changes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS collaborator_changes_select ON public.collaborator_changes;
CREATE POLICY collaborator_changes_select ON public.collaborator_changes FOR SELECT TO authenticated
  USING ((SELECT public.is_active_user()) AND (kind = 'funcao' OR (SELECT public.can_see_salary())));

CREATE OR REPLACE FUNCTION public.collaborators_log_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  IF NEW.position_id IS DISTINCT FROM OLD.position_id THEN
    INSERT INTO public.collaborator_changes (collaborator_id, kind, effective_date, old_position_id, new_position_id)
    VALUES (NEW.id, 'funcao',
      CASE WHEN NEW.position_since IS DISTINCT FROM OLD.position_since AND NEW.position_since IS NOT NULL THEN NEW.position_since ELSE today END,
      OLD.position_id, NEW.position_id);
  END IF;
  IF NEW.salary IS DISTINCT FROM OLD.salary THEN
    INSERT INTO public.collaborator_changes (collaborator_id, kind, effective_date, old_salary, new_salary)
    VALUES (NEW.id, 'salario', today, OLD.salary, NEW.salary);
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_collaborators_log_changes ON public.collaborators;
CREATE TRIGGER trg_collaborators_log_changes AFTER UPDATE OF position_id, salary ON public.collaborators
  FOR EACH ROW EXECUTE FUNCTION public.collaborators_log_changes();
