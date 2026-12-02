-- Validação aberta ao Marcelo e aos Compradores: validam/devolvem qualquer SC em Validação.
-- Comprador que não é gestor da obra (gestor/substituto do cliente ou validador da SC) precisa escrever uma observação ao validar.

-- Quem valida qualquer SC além do validador da própria SC: Marcelo (Diretoria) e Compradores (purchase_is_buyer já inclui admin).
CREATE OR REPLACE FUNCTION public.purchase_validation_any()
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$ SELECT auth.uid() IS NOT NULL AND (auth.uid() = public.purchase_fa_director() OR public.purchase_is_buyer()) $function$;

-- Gestor da obra para a validação: validador/substituto da SC, validador efetivo ou gestor/substituto do cadastro do cliente.
CREATE OR REPLACE FUNCTION public.purchase_validation_is_gestor(_r purchase_requests)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (_r.approver_id = auth.uid() OR _r.substitute_id = auth.uid()
    OR public.purchase_effective_approver(_r) = auth.uid()
    OR auth.uid() IN (SELECT public.purchase_client_gestor_users(_r.client_id)))
$function$;

GRANT EXECUTE ON FUNCTION public.purchase_validation_any(), public.purchase_validation_is_gestor(purchase_requests) TO authenticated;

CREATE OR REPLACE FUNCTION public.purchase_request_decide(_id uuid, _approve boolean, _notes text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r purchase_requests;
BEGIN
  SELECT * INTO r FROM purchase_requests WHERE id = _id FOR UPDATE;
  IF r.id IS NULL OR NOT (public.purchase_effective_approver(r) = auth.uid() OR r.approver_id = auth.uid() OR public.has_role(auth.uid(), 'admin')
      OR public.purchase_validation_any()) THEN
    RAISE EXCEPTION 'Você não é o validador desta solicitação';
  END IF;
  IF r.stage <> 'aprovacao' THEN RAISE EXCEPTION 'Esta solicitação não está aguardando validação'; END IF;
  IF NOT _approve AND coalesce(trim(_notes), '') = '' THEN RAISE EXCEPTION 'Escreva o motivo da devolução'; END IF;
  -- Comprador fora da obra: observação obrigatória ao validar (Diretoria/Marcelo e administrador ficam livres, como antes).
  IF _approve AND coalesce(trim(_notes), '') = '' AND NOT public.purchase_validation_is_gestor(r)
      AND NOT public.has_role(auth.uid(), 'admin') AND auth.uid() IS DISTINCT FROM public.purchase_fa_director() THEN
    RAISE EXCEPTION 'Você não é gestor desta obra: escreva uma observação para validar';
  END IF;
  PERFORM set_config('purchase.rpc', '1', true);
  IF _approve THEN
    UPDATE purchase_requests SET stage = 'compras', approved_at = now(), decided_by = auth.uid(), approver_notes = nullif(trim(_notes), '') WHERE id = _id;
  ELSE
    UPDATE purchase_requests SET stage = 'rascunho', sent_at = NULL, approved_at = NULL, decided_by = auth.uid(), approver_notes = trim(_notes),
      return_notes = 'Validador: ' || trim(_notes), returned_by = auth.uid(),
      status = 'EM PREPARAÇÃO', status_at = (now() AT TIME ZONE 'America/Sao_Paulo')::date WHERE id = _id;
  END IF;
END $$;

-- Acesso à tela Validação: Marcelo e quem está no bloco Comprador (agora e quando entrar no bloco).
INSERT INTO user_page_access (user_id, path, allowed)
  SELECT DISTINCT u, '/compras/aprovacao', true FROM (
    SELECT public.purchase_fa_director() u UNION SELECT public.purchase_alcada_members('comprador')) s WHERE u IS NOT NULL
  ON CONFLICT (user_id, path) DO UPDATE SET allowed = true;

CREATE OR REPLACE FUNCTION public.purchase_alcada_set(_user uuid, _alcada text, _on boolean)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.purchase_alcada_editor() THEN RAISE EXCEPTION 'Só a Diretoria e a Vitória alteram as alçadas'; END IF;
  IF _alcada NOT IN ('comprador', 'exec_industria', 'exec_servicos', 'operacional', 'compartilhada') THEN RAISE EXCEPTION 'Alçada inválida'; END IF;
  IF _on THEN
    INSERT INTO purchase_alcadas (user_id, alcada) VALUES (_user, _alcada) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM purchase_alcadas WHERE user_id = _user AND alcada = _alcada;
  END IF;
  -- Comprador = acesso à tela do Comprador (e à Validação ao entrar); quem entra num bloco de aprovação ganha acesso ao Aprovador.
  IF _alcada = 'comprador' THEN
    INSERT INTO user_page_access (user_id, path, allowed) VALUES (_user, '/compras/comprador', _on)
      ON CONFLICT (user_id, path) DO UPDATE SET allowed = EXCLUDED.allowed;
    IF _on THEN
      INSERT INTO user_page_access (user_id, path, allowed) VALUES (_user, '/compras/aprovacao', true)
        ON CONFLICT (user_id, path) DO UPDATE SET allowed = true;
    END IF;
  ELSIF _on THEN
    INSERT INTO user_page_access (user_id, path, allowed) VALUES (_user, '/compras/aprovacao-compra', true)
      ON CONFLICT (user_id, path) DO UPDATE SET allowed = true;
  END IF;
END $function$;
