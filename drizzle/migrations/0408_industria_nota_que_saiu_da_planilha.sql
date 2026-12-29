-- Indústria: nota que some da planilha "Fat. Por Vendedor" do mês sai do faturamento sozinha (pedido do usuário, 29/12/2026).
-- Antes a leitura só incluía e atualizava: nota cancelada ou substituída continuava contando (ex.: NF 1821 × 1902).
-- Trava: se sumirem de uma vez mais de 10 notas e mais de 25% das notas do mês, nada é retirado (planilha lida pela metade).
-- Nota retirada assim volta sozinha se reaparecer na planilha; estorno feito à mão continua estornado.
CREATE OR REPLACE FUNCTION public.industry_sync_apply(p_run uuid, p_source text, p_month text, p_file text, p_rows jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r jsonb; v_oid uuid; wid uuid; ins int:=0; upd int:=0; pend int:=0; ex boolean; ord record; v_al text[]; v_man uuid;
  v_gone uuid[]; v_total int; v_removed int:=0; v_skipped int:=0;
BEGIN
 IF coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Unauthorized'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('industry_sync'));
 IF p_source='pedidos' THEN
  FOR r IN SELECT * FROM jsonb_array_elements(p_rows) LOOP
   SELECT EXISTS(SELECT 1 FROM industry_orders WHERE order_number=r->>'order') INTO ex;
   v_al := coalesce(ARRAY(SELECT jsonb_array_elements_text(r->'aliases')), '{}');
   v_man := (SELECT manual_work_id FROM industry_orders WHERE order_number=r->>'order');
   wid := coalesce(v_man, (SELECT w.id FROM works w JOIN clients c ON c.id=w.client_id WHERE c.name ILIKE 'INDUSTRIA' AND w.name=r->>'service' LIMIT 1));
   INSERT INTO industry_orders(order_number,client_name,service_code,work_id,amount,raw_material,order_date,ref_month,source_file,status,issue,aliases,splits,lines)
   VALUES(r->>'order',r->>'client',r->>'code',wid,coalesce((r->>'amount')::numeric,0),(r->>'mp')::numeric,(r->>'date')::date,p_month,p_file,
     CASE WHEN wid IS NULL OR (r->>'issue' IS NOT NULL AND v_man IS NULL) THEN 'pending' ELSE 'ok' END, CASE WHEN v_man IS NOT NULL THEN NULL ELSE coalesce(r->>'issue', CASE WHEN wid IS NULL THEN 'Serviço não identificado' END) END, v_al, CASE WHEN jsonb_array_length(coalesce(r->'splits','[]'))>1 THEN r->'splits' END, r->'lines')
   ON CONFLICT(order_number) DO UPDATE SET client_name=EXCLUDED.client_name,service_code=EXCLUDED.service_code,work_id=EXCLUDED.work_id,amount=EXCLUDED.amount,raw_material=EXCLUDED.raw_material,order_date=EXCLUDED.order_date,source_file=EXCLUDED.source_file,status=EXCLUDED.status,issue=EXCLUDED.issue,splits=EXCLUDED.splits,lines=EXCLUDED.lines,
     aliases=CASE WHEN cardinality(EXCLUDED.aliases)>0 THEN EXCLUDED.aliases ELSE industry_orders.aliases END,updated_at=now()
   RETURNING id INTO v_oid;
   IF ex THEN upd:=upd+1; ELSE ins:=ins+1; END IF;
   IF wid IS NULL THEN pend:=pend+1; DELETE FROM work_entries WHERE industry_order_id=v_oid; CONTINUE; END IF;
   -- raw_material is informational; ABCOM003 purchases own these costs.
  END LOOP;
 END IF;
 IF p_source='faturamento' THEN
  FOR r IN SELECT * FROM jsonb_array_elements(p_rows) LOOP
   SELECT EXISTS(SELECT 1 FROM industry_invoices WHERE invoice_number=r->>'invoice' AND issued_at=(r->>'date')::date) INTO ex;
   INSERT INTO industry_invoices(invoice_number,issued_at,order_number,client_name,amount,items,ref_month,source_file)
   VALUES(r->>'invoice',(r->>'date')::date,nullif(r->>'order',''),r->>'client',(r->>'amount')::numeric,coalesce(r->'items','[]'),p_month,p_file)
   ON CONFLICT(invoice_number,issued_at) DO UPDATE SET order_number=coalesce(EXCLUDED.order_number,industry_invoices.order_number),client_name=EXCLUDED.client_name,amount=EXCLUDED.amount,items=EXCLUDED.items,source_file=EXCLUDED.source_file,updated_at=now(),
     -- Voltou para a planilha: desfaz só a retirada automática.
     reversed_at=CASE WHEN industry_invoices.issue LIKE 'Saiu da planilha%' THEN NULL ELSE industry_invoices.reversed_at END,
     issue=CASE WHEN industry_invoices.issue LIKE 'Saiu da planilha%' THEN NULL ELSE industry_invoices.issue END;
   IF ex THEN upd:=upd+1; ELSE ins:=ins+1; END IF;
  END LOOP;
  -- Notas do mês que não vieram nesta leitura: canceladas ou substituídas na planilha.
  IF jsonb_array_length(p_rows) > 0 THEN
   SELECT count(*) INTO v_total FROM industry_invoices WHERE ref_month=p_month AND reversed_at IS NULL;
   SELECT array_agg(i.id) INTO v_gone FROM industry_invoices i
    WHERE i.ref_month=p_month AND i.reversed_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_rows) x WHERE x->>'invoice'=i.invoice_number AND (x->>'date')::date=i.issued_at);
   IF coalesce(cardinality(v_gone),0) > 10 AND cardinality(v_gone) > v_total * 0.25 THEN
    v_skipped := cardinality(v_gone);
   ELSIF v_gone IS NOT NULL THEN
    DELETE FROM work_entries WHERE industry_invoice_id = ANY(v_gone);
    UPDATE industry_invoices SET status='reversed', reversed_at=now(), updated_at=now(), issue='Saiu da planilha de faturamento (nota cancelada ou substituída)' WHERE id = ANY(v_gone);
    v_removed := cardinality(v_gone);
   END IF;
  END IF;
 END IF;
 FOR ord IN SELECT i.id iid, i.invoice_number, i.issued_at, i.amount, i.client_name, i.order_number, o.id ooid, o.work_id FROM industry_invoices i
   LEFT JOIN LATERAL (SELECT o.* FROM industry_orders o WHERE o.order_number=i.order_number OR i.order_number=ANY(o.aliases) ORDER BY (o.order_number=i.order_number) DESC LIMIT 1) o ON true WHERE i.reversed_at IS NULL LOOP
  IF ord.work_id IS NULL THEN
   UPDATE industry_invoices SET order_id=ord.ooid,status='pending',issue=CASE WHEN ord.ooid IS NULL THEN 'Pedido ainda não importado' ELSE 'Pedido sem serviço identificado' END WHERE id=ord.iid;
   DELETE FROM work_entries WHERE industry_invoice_id=ord.iid;
  ELSE
   UPDATE industry_invoices SET order_id=ord.ooid,status='posted',issue=NULL WHERE id=ord.iid;
   INSERT INTO work_entries(work_id,entry_date,category,description,amount,industry_invoice_id)
   VALUES(ord.work_id,ord.issued_at,'faturamento','NF '||ord.invoice_number||' · Pedido '||ord.order_number||' · '||ord.client_name,ord.amount,ord.iid)
   ON CONFLICT(industry_invoice_id) WHERE industry_invoice_id IS NOT NULL DO UPDATE SET work_id=EXCLUDED.work_id,entry_date=EXCLUDED.entry_date,description=EXCLUDED.description,amount=EXCLUDED.amount,updated_at=now();
  END IF;
 END LOOP;
 PERFORM industry_sync_parts(id) FROM industry_orders WHERE coalesce(jsonb_array_length(splits),0)>1 OR id IN (SELECT DISTINCT industry_part_ref FROM work_entries WHERE industry_part_ref IS NOT NULL);
 IF p_source='faturamento' THEN SELECT count(*) INTO pend FROM industry_invoices WHERE ref_month=p_month AND status='pending'; END IF;
 UPDATE billing_sync_runs SET status=CASE WHEN pend>0 THEN 'completed_pending' ELSE 'completed' END, finished_at=now(), inserted=ins, updated=upd, pending=pend, analyzed=jsonb_array_length(p_rows) WHERE id=p_run;
 RETURN jsonb_build_object('inserted',ins,'updated',upd,'pending',pend,'removed',v_removed,'removal_skipped',v_skipped);
END $function$;
