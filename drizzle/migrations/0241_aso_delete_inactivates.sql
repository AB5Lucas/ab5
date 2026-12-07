-- Excluir o ASO inativa o colaborador (demissão na data de hoje) quando ele fica sem nenhum ASO.
-- trg_collaborators_termination tira a pessoa das escalações a partir dessa data.
-- E quem estava ativo sem ASO cadastrado em 07/12/2026 (Leonilson de Abreu 2048 e Luciano Batista Novaes Junior 1937)
-- é inativado agora, com demissão em 07/12/2026. Pedido do usuário em 07/12/2026.
CREATE OR REPLACE FUNCTION public.asos_delete_inactivate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM asos WHERE collaborator_id = OLD.collaborator_id) THEN
    UPDATE collaborators
       SET status = 'inactive',
           termination_date = coalesce(termination_date, (now() AT TIME ZONE 'America/Sao_Paulo')::date),
           updated_at = now()
     WHERE id = OLD.collaborator_id AND status <> 'inactive';
  END IF;
  RETURN OLD;
END $$;

DROP TRIGGER IF EXISTS trg_asos_delete_inactivate ON public.asos;
CREATE TRIGGER trg_asos_delete_inactivate AFTER DELETE ON public.asos
  FOR EACH ROW EXECUTE FUNCTION public.asos_delete_inactivate();

UPDATE public.collaborators c
   SET status = 'inactive', termination_date = DATE '2026-12-07', updated_at = now()
 WHERE c.registration_number IN ('2048', '1937')
   AND c.status <> 'inactive'
   AND NOT EXISTS (SELECT 1 FROM public.asos a WHERE a.collaborator_id = c.id);
