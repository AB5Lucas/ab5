-- 18/12/2026: a requisitante também pode excluir item CANCELADO (lixeira nos itens cancelados), pedido do usuário.
-- Continua bloqueado: item atendido pelo almoxarifado, em SC, com baixa no estoque ou com saldo parcial ligado.
-- Item cancelado só exige que reste outro item (qualquer status); item ativo segue exigindo outro item não cancelado.
CREATE OR REPLACE FUNCTION public.alm_request_item_delete(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _it alm_request_items; _r alm_requests;
BEGIN
  SELECT * INTO _it FROM alm_request_items WHERE id = _id FOR UPDATE;
  IF _it.id IS NULL THEN RAISE EXCEPTION 'Item não encontrado'; END IF;
  SELECT * INTO _r FROM alm_requests WHERE id = _it.request_id FOR UPDATE;
  IF _r.requester_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Só o requisitante exclui item'; END IF;
  IF _r.cancelled THEN RAISE EXCEPTION 'Requisição cancelada'; END IF;
  IF _it.purchase_item_id IS NOT NULL OR _it.status IN ('SC GERADA', 'ALMOXARIFADO') THEN
    RAISE EXCEPTION 'Item já atendido ou numa SC: não pode ser excluído';
  END IF;
  IF EXISTS (SELECT 1 FROM alm_movements WHERE request_item_id = _id) THEN RAISE EXCEPTION 'Item com baixa no estoque: não pode ser excluído'; END IF;
  IF EXISTS (SELECT 1 FROM alm_request_items WHERE split_from = _id) THEN RAISE EXCEPTION 'Item com atendimento parcial: não pode ser excluído'; END IF;
  IF NOT EXISTS (SELECT 1 FROM alm_request_items WHERE request_id = _r.id AND id <> _id
                 AND (_it.status = 'CANCELADO' OR status <> 'CANCELADO')) THEN
    RAISE EXCEPTION 'É o único item da requisição: use Cancelar requisição';
  END IF;
  DELETE FROM alm_request_items WHERE id = _id;
  PERFORM public.alm_log(_r.id, _id, 'item excluído', to_jsonb(_it), null);
END $function$;

REVOKE ALL ON FUNCTION public.alm_request_item_delete(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.alm_request_item_delete(uuid) TO authenticated;
