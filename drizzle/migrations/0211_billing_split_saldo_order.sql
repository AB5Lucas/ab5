-- Faturamento (Serviços): nota de um pedido de SALDO é repartida entre os serviços que consumiram o saldo.
-- Pedido de saldo = pedido que aparece em mais de um serviço e tem pelo menos uma linha de abatimento
-- (orders[].ref começando por "saldo:", gravada pela leitura da MARS, lib/mars-saldo.ts). Nesse caso o rateio
-- (método split: cada serviço recebe o valor da sua linha do pedido) vale antes do Nº Orç. escrito na nota;
-- antes a nota ia inteira para o serviço do orçamento (ex.: NF 1892, pedido 4500778915, ficava toda no 26/553).
-- Nada muda para pedido sem linha de abatimento (mesmo pedido em vários orçamentos continua indo pelo Nº Orç.)
-- nem para nota lançada à mão (method manual).
-- Ajuste pontual sobre a definição atual (idempotente), como na 0210. Para desfazer: tirar o ELSIF acrescentado.
DO $do$
DECLARE
  def text;
  anchor text := E'  ELSIF cardinality(pc)=1 AND cardinality(qc)=1 AND pc[1]<>qc[1]';
BEGIN
  def := pg_get_functiondef('public.billing_sync_process(uuid, jsonb)'::regprocedure);
  IF position('LIKE ''saldo:%''' IN def) > 0 THEN RETURN; END IF;
  IF position(anchor IN def) = 0 THEN
    RAISE EXCEPTION 'billing_sync_process: trecho esperado não encontrado';
  END IF;
  def := replace(def, anchor,
    E'  ELSIF coalesce(cardinality(pc),0)>1 AND coalesce(oldnote.method,'''')<>''manual'''
    || E' AND NOT EXISTS(SELECT 1 FROM unnest(pc) x WHERE NOT EXISTS(SELECT 1 FROM works w WHERE w.id=x AND w.client_id=ANY(cc)))'
    || E' AND EXISTS(SELECT 1 FROM works w, jsonb_array_elements(CASE WHEN jsonb_typeof(w.orders)=''array'' THEN w.orders ELSE ''[]'' END) o'
    || E' WHERE w.id=ANY(pc) AND billing_doc_key(o->>''number'')=billing_doc_key(n->>''order'') AND coalesce(o->>''ref'','''') LIKE ''saldo:%'')'
    || E' THEN meth:=''split'';\n'
    || anchor);
  EXECUTE def;
END $do$;
