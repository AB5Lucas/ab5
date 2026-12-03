-- SC em aprovação com parte dos itens já APROVADO (ex.: aprovados pelo nível Operacional por estarem dentro da verba)
-- e outros ainda pendentes ou recusados: o status geral passa sozinho para APROVADA PARCIALMENTE (e volta para
-- EM APROVAÇÃO se os aprovados forem desfeitos). Mantém a regra de COMPRA PARCIAL / COMPRA EFETIVADA.
CREATE OR REPLACE FUNCTION public.purchase_request_status_from_items() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r purchase_requests; _total int; _bought int; _last date; _new text; _appr int; _open int;
BEGIN
  SELECT * INTO r FROM purchase_requests WHERE id = NEW.request_id;
  IF r.id IS NULL OR r.stage <> 'compras' OR r.status IN ('CANCELADA', 'RECUSADA', 'ALMOXARIFADO') THEN RETURN NEW; END IF;
  SELECT count(*) FILTER (WHERE status NOT IN ('RECUSADO', 'CANCELADO')), count(*) FILTER (WHERE status IN ('COMPRADO', 'ALMOXARIFADO')),
    max(status_at) FILTER (WHERE status IN ('COMPRADO', 'ALMOXARIFADO')),
    count(*) FILTER (WHERE status = 'APROVADO'), count(*) FILTER (WHERE status IN ('APROVAÇÃO PENDENTE', 'RECUSADO'))
    INTO _total, _bought, _last, _appr, _open FROM purchase_request_items WHERE request_id = NEW.request_id;
  IF _bought = 0 THEN
    IF r.fa_state = 'em_aprovacao' THEN
      _new := CASE WHEN _appr > 0 AND _open > 0 THEN 'APROVADA PARCIALMENTE' ELSE 'EM APROVAÇÃO' END;
      IF r.status IS DISTINCT FROM _new AND r.status IN ('EM APROVAÇÃO', 'APROVADA PARCIALMENTE') THEN
        PERFORM set_config('purchase.rpc', '1', true);
        UPDATE purchase_requests SET status = _new, status_at = (now() AT TIME ZONE 'America/Sao_Paulo')::date WHERE id = r.id;
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  _new := CASE WHEN _bought >= _total THEN 'COMPRA EFETIVADA' ELSE 'COMPRA PARCIAL' END;
  IF r.status IS DISTINCT FROM _new OR r.status_at IS DISTINCT FROM coalesce(_last, r.status_at) THEN
    PERFORM set_config('purchase.rpc', '1', true);
    UPDATE purchase_requests SET status = _new, status_at = coalesce(_last, (now() AT TIME ZONE 'America/Sao_Paulo')::date) WHERE id = r.id;
  END IF;
  RETURN NEW;
END $$;

-- SCs que já estão assim hoje.
DO $$
BEGIN
  PERFORM set_config('purchase.rpc', '1', true);
  UPDATE purchase_requests r SET status = 'APROVADA PARCIALMENTE', status_at = (now() AT TIME ZONE 'America/Sao_Paulo')::date
    WHERE r.fa_state = 'em_aprovacao' AND r.stage = 'compras' AND r.status = 'EM APROVAÇÃO'
      AND EXISTS (SELECT 1 FROM purchase_request_items i WHERE i.request_id = r.id AND i.status = 'APROVADO')
      AND EXISTS (SELECT 1 FROM purchase_request_items i WHERE i.request_id = r.id AND i.status IN ('APROVAÇÃO PENDENTE', 'RECUSADO'))
      AND NOT EXISTS (SELECT 1 FROM purchase_request_items i WHERE i.request_id = r.id AND i.status IN ('COMPRADO', 'ALMOXARIFADO'));
END $$;
