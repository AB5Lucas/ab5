-- Faturamento de pedido de saldo (MARS, aba SALDO CLIENTE) entra inteiro no mês da nota.
-- Antes, a nota do pedido de saldo era repartida só pelas linhas de abatimento dos serviços e o resto ficava fora de
-- qualquer serviço ("saldo aguardando cadastro do pedido em outro serviço"), então o Fechamento do mês ficava menor que
-- o faturado (dez/2026: NF 1991 R$ 2.096,97 e NF 2065 R$ 4.813,61). Agora esse resto vai para o serviço oculto
-- "Faturamento em saldo (a alocar)" do cliente (works.is_billing_saldo, inativo, fora da aba Serviços e da escala);
-- a cada sincronização a nota é repartida de novo, então quando um abatimento novo chega o valor sai do saldo e vai
-- para o serviço. Pedido de saldo sem nenhum abatimento ainda (entrada SC: na leitura da MARS) vai inteiro para o saldo.

ALTER TABLE public.works ADD COLUMN IF NOT EXISTS is_billing_saldo boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.billing_saldo_work(p_client uuid)
RETURNS uuid LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE w uuid;
BEGIN
  SELECT id INTO w FROM works WHERE client_id=p_client AND is_billing_saldo ORDER BY created_at LIMIT 1;
  IF w IS NULL THEN
    INSERT INTO works(name, client_id, active, status, is_billing_saldo, monthly_enabled, notes)
    VALUES ('Faturamento em saldo (a alocar)', p_client, false, 'active', true, false,
      'Criado pela sincronização do faturamento: parte faturada de pedidos de saldo ainda não abatida por nenhum serviço.')
    RETURNING id INTO w;
  END IF;
  RETURN w;
END $$;

DO $mig$
DECLARE d text; o text;
  r text[][] := ARRAY[
    ['nparts int;
BEGIN', 'nparts int; saldo_ok boolean; sw uuid; saldo_part bigint := 0;
BEGIN'],
    ['ELSIF coalesce(cardinality(pc),0)>1 AND coalesce(oldnote.method,'''')<>''manual'' AND NOT EXISTS', 'ELSIF coalesce(cardinality(pc),0)>=1 AND coalesce(oldnote.method,'''')<>''manual'' AND NOT EXISTS'],
    ['  ELSIF cardinality(pc)=1 AND cardinality(qc)=1', '  ELSIF coalesce(cardinality(pc),0)=0 AND cardinality(cc)=1 AND billing_doc_key(n->>''order'')<>'''' AND coalesce(oldnote.method,'''')<>''manual'' AND EXISTS(SELECT 1 FROM mars_sync_items m WHERE m.key LIKE ''SC:%'' AND billing_doc_key(split_part(m.key,'':'',2))=billing_doc_key(n->>''order'')) THEN meth:=''split'';
  ELSIF cardinality(pc)=1 AND cardinality(qc)=1'],
    ['rest:=cents; keep:=''{}''; first_w:=NULL; nparts:=0;', 'rest:=cents; keep:=''{}''; first_w:=NULL; nparts:=0; saldo_part:=0;'],
    ['   UPDATE work_entries SET sync_cancelled=true,updated_at=now() WHERE sync_split_note_id=nid AND NOT sync_cancelled AND NOT (id=ANY(keep));
   IF first_w IS NULL THEN', '   -- Pedido de saldo: o que nenhum abatimento cobriu vai para o "Faturamento em saldo (a alocar)" do cliente
   saldo_ok := EXISTS(SELECT 1 FROM works w, jsonb_array_elements(CASE WHEN jsonb_typeof(w.orders)=''array'' THEN w.orders ELSE ''[]'' END) o WHERE w.id=ANY(coalesce(pc,''{}'')) AND billing_doc_key(o->>''number'')=billing_doc_key(n->>''order'') AND coalesce(o->>''ref'','''') LIKE ''saldo:%'')
     OR EXISTS(SELECT 1 FROM mars_sync_items m WHERE m.key LIKE ''SC:%'' AND billing_doc_key(split_part(m.key,'':'',2))=billing_doc_key(n->>''order''));
   IF rest>tol AND saldo_ok AND coalesce((SELECT w.client_id FROM works w WHERE w.id=ANY(coalesce(pc,''{}'')) ORDER BY w.created_at LIMIT 1), cc[1]) IS NOT NULL THEN
    sw := billing_saldo_work(coalesce((SELECT w.client_id FROM works w WHERE w.id=ANY(coalesce(pc,''{}'')) ORDER BY w.created_at LIMIT 1), cc[1]));
    descr := billing_entry_desc(n,sw); nparts := nparts+1;
    IF first_w IS NULL THEN
     first_w := sw;
     IF eid IS NULL THEN
      INSERT INTO work_entries(work_id,entry_date,category,description,amount,sync_note_id) VALUES(sw,(n->>''issuedAt'')::date,''faturamento'',descr,rest/100.0,nid) RETURNING id INTO eid;
     ELSE
      UPDATE work_entries SET work_id=sw,entry_date=(n->>''issuedAt'')::date,amount=rest/100.0,description=descr,sync_cancelled=false,updated_at=now() WHERE id=eid;
     END IF;
    ELSE
     pid := NULL;
     SELECT id INTO pid FROM work_entries WHERE sync_split_note_id=nid AND work_id=sw ORDER BY sync_cancelled, created_at LIMIT 1;
     IF pid IS NULL THEN
      INSERT INTO work_entries(work_id,entry_date,category,description,amount,sync_split_note_id) VALUES(sw,(n->>''issuedAt'')::date,''faturamento'',descr,rest/100.0,nid) RETURNING id INTO pid;
     ELSE
      UPDATE work_entries SET entry_date=(n->>''issuedAt'')::date,amount=rest/100.0,description=descr,sync_cancelled=false,updated_at=now() WHERE id=pid;
     END IF;
     keep := keep||pid;
    END IF;
    saldo_part := rest; rest := 0;
   END IF;
   UPDATE work_entries SET sync_cancelled=true,updated_at=now() WHERE sync_split_note_id=nid AND NOT sync_cancelled AND NOT (id=ANY(keep));
   IF first_w IS NULL THEN'],
    ['why:=CASE WHEN rest>tol THEN format(', 'why:=CASE WHEN saldo_part>0 THEN format(''Rateado em %s serviço(s) pelo valor de cada pedido; R$ %s ainda não abatido lançado em "Faturamento em saldo (a alocar)"'', nparts-1, to_char(saldo_part/100.0,''FM999G999G990D00'')) WHEN rest>tol THEN format(']
  ];
  i int;
BEGIN
  d := pg_get_functiondef('public.billing_sync_process(uuid, jsonb)'::regprocedure);
  IF position('saldo_part' in d) > 0 THEN RETURN; END IF; -- já aplicada
  FOR i IN 1..array_length(r,1) LOOP
    o := r[i][1];
    IF (length(d) - length(replace(d, o, ''))) / length(o) <> 1 THEN
      RAISE EXCEPTION 'billing_sync_process: trecho % não encontrado exatamente 1 vez', i;
    END IF;
    d := replace(d, o, r[i][2]);
  END LOOP;
  EXECUTE d;
END $mig$;
