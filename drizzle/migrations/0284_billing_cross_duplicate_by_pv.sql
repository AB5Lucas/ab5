-- NF trocada no mesmo dia (cancelada e refeita com outro número): a planilha VENDAS SERVIÇOS traz o número novo e o
-- relatório da Indústria (TOTVS, obras externas) ainda o antigo, então a mesma nota aparecia duas vezes (a da
-- Indústria pendente). Ex.: MARS 08/12/2026, NF 2064 na VENDAS e 2060 no TOTVS, PV 28144, R$ 73.330,00.
-- Além do número da NF, a nota da Indústria agora é tida como a mesma da Serviços quando a data, o valor e o PV
-- batem (coluna G "PV" da VENDAS = coluna Q do relatório da Indústria, que o Hub lê como pedido).

CREATE OR REPLACE FUNCTION public.billing_same_as_services(p_invoice text, p_issued date, p_cents bigint, p_order text)
RETURNS boolean LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM billing_sync_notes s WHERE s.source_key NOT LIKE 'INDUSTRIA-OBRAS|%' AND NOT s.cancelled
    AND (billing_doc_key(s.invoice_number) = billing_doc_key(p_invoice)
      OR (billing_doc_key(p_order) <> '' AND s.issued_at = p_issued AND round(s.amount*100) = p_cents
          AND billing_doc_key(s.original->'raw'->>6) = billing_doc_key(p_order))));
$$;

CREATE OR REPLACE FUNCTION public.billing_purge_cross_duplicates()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n_svc int := 0; n_ind int := 0;
BEGIN
  -- Serviços tem prioridade: remove cópias vindas da Indústria (obras) sem lançamento (mesmo nº de NF, ou mesma data, valor e PV)
  CREATE TEMP TABLE IF NOT EXISTS _dup_notes(id uuid) ON COMMIT DROP;
  TRUNCATE _dup_notes;
  INSERT INTO _dup_notes SELECT o.id FROM billing_sync_notes o
   WHERE o.source_key LIKE 'INDUSTRIA-OBRAS|%'
     AND NOT EXISTS (SELECT 1 FROM work_entries w WHERE w.sync_note_id = o.id)
     AND billing_same_as_services(o.invoice_number, o.issued_at, round(o.amount*100)::bigint, o.order_number);
  DELETE FROM billing_sync_history h WHERE h.note_id IN (SELECT id FROM _dup_notes);
  DELETE FROM billing_sync_notes b WHERE b.id IN (SELECT id FROM _dup_notes);
  GET DIAGNOSTICS n_svc = ROW_COUNT;
  -- Indústria: remove NF que já existe na Serviços (sem lançamento)
  DELETE FROM industry_invoices i
   WHERE NOT EXISTS (SELECT 1 FROM work_entries w WHERE w.industry_invoice_id = i.id)
     AND EXISTS (SELECT 1 FROM billing_sync_notes s WHERE NOT s.cancelled
                 AND billing_doc_key(s.invoice_number) = billing_doc_key(i.invoice_number));
  GET DIAGNOSTICS n_ind = ROW_COUNT;
  RETURN jsonb_build_object('servicos', n_svc, 'industria', n_ind);
END;
$function$;

CREATE OR REPLACE FUNCTION public.billing_sync_import_external(p_run uuid, p_notes jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n jsonb; normalized jsonb := '[]'::jsonb; matches text[];
BEGIN
  IF coalesce(auth.role(),'') <> 'service_role' THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('billing_sync_financial'));
  FOR n IN SELECT value FROM jsonb_array_elements(p_notes) LOOP
    -- Indústria (obras) nunca duplica NF que já existe na Serviços: mesmo número, ou mesma data, valor e PV (NF renumerada)
    IF (n->>'key') LIKE 'INDUSTRIA-OBRAS|%' AND coalesce(n->>'invoice','') <> ''
      AND billing_same_as_services(n->>'invoice', (n->>'issuedAt')::date, (n->>'amountCents')::bigint, n->>'order') THEN
      CONTINUE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM billing_sync_notes WHERE source_key = n->>'key') THEN
      SELECT array_agg(s.source_key) INTO matches FROM billing_sync_notes s
      WHERE (s.source_key LIKE 'INDUSTRIA-OBRAS|%') <> ((n->>'key') LIKE 'INDUSTRIA-OBRAS|%')
        AND NOT coalesce((n->>'noInvoice')::boolean,false)
        AND billing_doc_key(s.invoice_number) = billing_doc_key(n->>'invoice')
        AND s.issued_at = (n->>'issuedAt')::date
        AND billing_client_key(s.client_name) = billing_client_key(n->>'client')
        AND round(s.amount*100) = (n->>'amountCents')::bigint
        AND billing_doc_key(coalesce(s.order_number,'')) = billing_doc_key(coalesce(n->>'order',''));
      IF cardinality(matches) = 1 THEN
        n := jsonb_set(n,'{key}',to_jsonb(matches[1]));
      ELSIF cardinality(matches) > 1 THEN
        n := n || jsonb_build_object('error','Mais de um lançamento corresponde à nota nas duas fontes; conferir para evitar duplicidade');
      END IF;
    END IF;
    normalized := normalized || jsonb_build_array(n);
  END LOOP;
  RETURN public.billing_sync_process(p_run, normalized);
END;
$function$;

-- Limpa agora a NF 2060 da MARS (cópia pendente da 2064, sem lançamento).
SELECT public.billing_purge_cross_duplicates();
