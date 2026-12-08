-- Excluir item do catálogo (lixeira na lista de Itens). Só sem histórico: com movimentação, entrega, requisição, caixa de
-- ferramentas, manutenção, perda ou saldo, o item fica e a pessoa deve desmarcar "Ativo" (o histórico continua valendo).
CREATE OR REPLACE FUNCTION public.alm_item_delete(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT (public.epi_can_operate() OR public.alm_general(true)) THEN RAISE EXCEPTION 'Sem permissão para editar o catálogo'; END IF;
  IF EXISTS (SELECT 1 FROM alm_movements WHERE item_id=_id) OR EXISTS (SELECT 1 FROM epi_delivery_items WHERE item_id=_id)
     OR EXISTS (SELECT 1 FROM alm_request_items WHERE item_id=_id) OR EXISTS (SELECT 1 FROM alm_toolbox_items WHERE item_id=_id)
     OR EXISTS (SELECT 1 FROM alm_maintenance WHERE item_id=_id) OR EXISTS (SELECT 1 FROM alm_losses WHERE item_id=_id)
     OR EXISTS (SELECT 1 FROM alm_stock WHERE item_id=_id AND qty <> 0) THEN
    RAISE EXCEPTION 'Este item já tem histórico (movimentação, entrega, requisição ou saldo). Para tirá-lo do catálogo, edite e desmarque Ativo.';
  END IF;
  DELETE FROM alm_stock WHERE item_id=_id;
  DELETE FROM alm_items WHERE id=_id;
END $$;
REVOKE ALL ON FUNCTION public.alm_item_delete(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.alm_item_delete(uuid) TO authenticated;
