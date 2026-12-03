-- Editar cabeçalho: trocar PLANILHA/TOTVS e o número da SC do TOTVS (quem pode editar a SC: purchase_can_edit).
-- TOTVS → número TOTVS-<nº> (único); volta para PLANILHA → ganha o próximo SC-NOME-nnn do solicitante.
CREATE OR REPLACE FUNCTION public.purchase_request_set_system(_id uuid, _system text, _totvs_number text DEFAULT NULL)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r purchase_requests; _n text := upper(trim(coalesce(_totvs_number, ''))); _key text; _seq int; _new text;
BEGIN
  SELECT * INTO r FROM purchase_requests WHERE id = _id FOR UPDATE;
  IF r.id IS NULL OR NOT public.purchase_can_edit(r) THEN RAISE EXCEPTION 'Você não pode editar esta solicitação'; END IF;
  IF _system NOT IN ('PLANILHA', 'TOTVS') THEN RAISE EXCEPTION 'Escolha Planilha ou TOTVS'; END IF;
  IF _system = 'TOTVS' THEN
    _n := regexp_replace(_n, '^TOTVS-', '');
    IF _n = '' THEN RAISE EXCEPTION 'Informe o número da SC do TOTVS'; END IF;
    _new := 'TOTVS-' || _n;
    IF r.system = 'TOTVS' AND r.number = _new THEN RETURN r.number; END IF;
    IF EXISTS (SELECT 1 FROM purchase_requests WHERE number = _new AND id <> _id) THEN RAISE EXCEPTION 'A SC % do TOTVS já foi lançada', _n; END IF;
    _seq := 0;
  ELSE
    IF r.system = 'PLANILHA' THEN RETURN r.number; END IF;
    _key := coalesce(nullif(r.requester_name, ''), public.purchase_requester_key((SELECT full_name FROM users_profiles WHERE id = r.requester_id)));
    IF coalesce(_key, '') = '' THEN RAISE EXCEPTION 'O solicitante não tem nome cadastrado para numerar a SC'; END IF;
    PERFORM pg_advisory_xact_lock(hashtext('purchase_sc:' || _key));
    INSERT INTO purchase_sc_seq (requester_key, last_number) VALUES (_key, 0) ON CONFLICT (requester_key) DO NOTHING;
    UPDATE purchase_sc_seq SET last_number = greatest(last_number,
        coalesce((SELECT max(seq) FROM purchase_requests WHERE number LIKE 'SC-' || _key || '-%'), 0)) + 1
      WHERE requester_key = _key RETURNING last_number INTO _seq;
    _new := 'SC-' || _key || '-' || lpad(_seq::text, 3, '0');
  END IF;
  PERFORM set_config('purchase.rpc', '1', true);
  UPDATE purchase_requests SET system = _system, number = _new, seq = _seq WHERE id = _id;
  RETURN _new;
END $function$;
REVOKE EXECUTE ON FUNCTION public.purchase_request_set_system(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purchase_request_set_system(uuid, text, text) TO authenticated;
