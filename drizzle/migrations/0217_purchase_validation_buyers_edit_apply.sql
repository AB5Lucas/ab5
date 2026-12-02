-- Marcelo e Compradores (purchase_validation_any, migração 0214) também editam a SC em Validação, como o gestor da obra,
-- e marcam a página como aberta (bloqueia o "Puxar de volta" do solicitante enquanto estão nela).
CREATE OR REPLACE FUNCTION public.purchase_can_edit(_r purchase_requests)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT (_r.stage = 'rascunho' AND (_r.requester_id = auth.uid() OR public.has_role(auth.uid(), 'admin')))
  OR (_r.stage = 'aprovacao' AND (_r.approver_id = auth.uid() OR public.purchase_effective_approver(_r) = auth.uid() OR public.has_role(auth.uid(), 'admin')
      OR public.purchase_validation_any())) $$;

CREATE OR REPLACE FUNCTION public.purchase_request_validator_open(_id uuid, _open boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r purchase_requests;
BEGIN
  SELECT * INTO r FROM purchase_requests WHERE id = _id;
  IF r.id IS NULL OR r.stage <> 'aprovacao' OR NOT (public.purchase_effective_approver(r) = auth.uid() OR r.approver_id = auth.uid()
      OR public.purchase_validation_any()) THEN RETURN; END IF;
  PERFORM set_config('purchase.rpc', '1', true);
  IF _open THEN
    UPDATE purchase_requests SET validator_open_by = auth.uid(), validator_open_at = now() WHERE id = _id;
  ELSE
    UPDATE purchase_requests SET validator_open_by = NULL, validator_open_at = NULL WHERE id = _id AND validator_open_by = auth.uid();
  END IF;
END $$;
