-- Exclui a requisição de teste REQ-LUCAS GARCIA-001 a pedido da Vitória (29/12/2026). Era um item "aaa" (1 UN, verba 11.111), justificativa "z",
-- cliente AMCOR, almoxarifado CD, enviada em 18/12/2026; sem SC gerada e sem movimento de estoque (as condições abaixo garantem isso).
DO $$
DECLARE _r uuid := '8a873e1c-a251-4a46-9aa1-7bc1bd8c070f';
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.alm_requests WHERE id = _r AND number = 'REQ-LUCAS GARCIA-001') THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public.alm_request_items WHERE request_id = _r AND (purchase_item_id IS NOT NULL OR status <> 'REQUISIÇÃO ENVIADA'))
    OR EXISTS (SELECT 1 FROM public.alm_movements m JOIN public.alm_request_items i ON i.id = m.request_item_id WHERE i.request_id = _r) THEN
    RAISE EXCEPTION 'REQ-LUCAS GARCIA-001 já foi atendida ou gerou SC';
  END IF;
  DELETE FROM public.notifications WHERE entity_type = 'alm_request' AND entity_id::text = _r::text;
  DELETE FROM public.alm_events WHERE request_id = _r;
  DELETE FROM public.alm_request_items WHERE request_id = _r;
  DELETE FROM public.alm_requests WHERE id = _r;
END $$;
