-- SC do TOTVS com os itens lidos da planilha "Geral/06 SOLICITAÇÕES DE COMPRAS/TOTVS/SC TOTVS.xlsx" (aba
-- exsSolicitacaoCompras, consulta ODBC ao TOTVS atualizada por um script num PC da AB5). Especificação da Vitória
-- (08/12/2026). Pedido do usuário: o solicitante informa o nº da SC do TOTVS e o Hub importa os itens; a cada leitura
-- o Hub preenche o pedido de compras, as alterações, os itens novos e os removidos; o item vira COMPRADO com a data
-- do PDF do pedido (feito pelo servidor, que procura o PDF). Print opcional; só SCs do TOTVS de 2026 em diante.

-- 1. Linhas da planilha (uma por item de SC do TOTVS; chave NUMERO + ITEM).
CREATE TABLE IF NOT EXISTS public.totvs_sc_rows (
  numero text NOT NULL,
  item text NOT NULL,
  issued_on date,
  product text,
  description text NOT NULL DEFAULT '',
  quantity numeric NOT NULL DEFAULT 0,
  unit text,
  notes text,
  cc_code text,
  order_number text,
  order_item text,
  requester_login text,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (numero, item)
);
ALTER TABLE public.totvs_sc_rows ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS totvs_sc_rows_select ON public.totvs_sc_rows;
CREATE POLICY totvs_sc_rows_select ON public.totvs_sc_rows FOR SELECT TO authenticated USING (public.is_active_user());

-- 2. Situação da leitura e do script do PC (uma linha só).
CREATE TABLE IF NOT EXISTS public.totvs_sync_state (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  last_read_at timestamptz,
  file_modified_at timestamptz,
  row_count integer,
  last_result text,
  last_error text,
  last_error_at timestamptz,
  refresh_requested_at timestamptz,
  refresh_requested_by uuid,
  agent_seen_at timestamptz,
  agent_refreshed_at timestamptz,
  agent_error text
);
INSERT INTO public.totvs_sync_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.totvs_sync_state ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS totvs_sync_state_select ON public.totvs_sync_state;
CREATE POLICY totvs_sync_state_select ON public.totvs_sync_state FOR SELECT TO authenticated USING (public.is_active_user());

-- Chave do script do PC (só o hash; nenhuma política: ninguém lê pela API).
CREATE TABLE IF NOT EXISTS public.totvs_agent_keys (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  token_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid
);
ALTER TABLE public.totvs_agent_keys ENABLE ROW LEVEL SECURITY;

-- 3. Campos do TOTVS na SC e nos itens.
ALTER TABLE public.purchase_requests
  ADD COLUMN IF NOT EXISTS totvs_number text,
  ADD COLUMN IF NOT EXISTS totvs_waiting boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS totvs_imported_at timestamptz;
ALTER TABLE public.purchase_request_items
  ADD COLUMN IF NOT EXISTS totvs_item text,
  ADD COLUMN IF NOT EXISTS totvs_product text,
  ADD COLUMN IF NOT EXISTS totvs_order_item text,
  ADD COLUMN IF NOT EXISTS totvs_issued_on date,
  ADD COLUMN IF NOT EXISTS totvs_requester text,
  ADD COLUMN IF NOT EXISTS totvs_flag text,
  ADD COLUMN IF NOT EXISTS totvs_flag_at timestamptz;
ALTER TABLE public.purchase_request_items DROP CONSTRAINT IF EXISTS purchase_request_items_totvs_flag_check;
ALTER TABLE public.purchase_request_items ADD CONSTRAINT purchase_request_items_totvs_flag_check
  CHECK (totvs_flag IS NULL OR totvs_flag IN ('novo', 'alterado', 'removido'));

CREATE OR REPLACE FUNCTION public.totvs_norm_number(_n text)
 RETURNS text LANGUAGE sql IMMUTABLE
AS $$ SELECT CASE WHEN regexp_replace(coalesce(_n, ''), '\D', '', 'g') = '' THEN NULL
  ELSE lpad(ltrim(regexp_replace(_n, '\D', '', 'g'), '0'), 6, '0') END $$;

-- SCs do TOTVS que já existem: o número sai do "TOTVS-<nº>" (continuam com esse número; as novas usam SC-NOME-nnn).
SELECT set_config('purchase.rpc', '1', false);
UPDATE public.purchase_requests SET totvs_number = public.totvs_norm_number(number)
 WHERE system = 'TOTVS' AND totvs_number IS NULL AND number LIKE 'TOTVS-%';
SELECT set_config('purchase.rpc', '', false);

CREATE UNIQUE INDEX IF NOT EXISTS purchase_requests_totvs_number_uq ON public.purchase_requests (totvs_number)
  WHERE totvs_number IS NOT NULL AND stage <> 'cancelada';
CREATE UNIQUE INDEX IF NOT EXISTS purchase_request_items_totvs_item_uq ON public.purchase_request_items (request_id, totvs_item)
  WHERE totvs_item IS NOT NULL;

-- 4. Guardas: campos do TOTVS só mudam pelas funções; item vindo do TOTVS fica travado (qtd, unidade, descrição,
-- observações, CC, pedido) e não se apaga pela tela (a não ser junto com a SC inteira).
CREATE OR REPLACE FUNCTION public.purchase_requests_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF coalesce(current_setting('purchase.rpc', true), '') = '1' THEN RETURN NEW; END IF;
  NEW.number := OLD.number; NEW.seq := OLD.seq; NEW.requester_id := OLD.requester_id; NEW.requester_name := OLD.requester_name;
  NEW.request_date := OLD.request_date; NEW.stage := OLD.stage; NEW.sent_at := OLD.sent_at; NEW.approver_id := OLD.approver_id;
  NEW.approved_at := OLD.approved_at; NEW.approver_notes := OLD.approver_notes; NEW.status := OLD.status;
  NEW.status_at := OLD.status_at; NEW.buyer_notes := OLD.buyer_notes; NEW.approver_collab_id := OLD.approver_collab_id;
  NEW.substitute_id := OLD.substitute_id; NEW.decided_by := OLD.decided_by; NEW.cancelled_at := OLD.cancelled_at;
  NEW.return_notes := OLD.return_notes; NEW.returned_by := OLD.returned_by; NEW.system := OLD.system;
  NEW.validator_open_by := OLD.validator_open_by; NEW.validator_open_at := OLD.validator_open_at;
  NEW.rec_criteria := OLD.rec_criteria; NEW.fa_state := OLD.fa_state; NEW.fa_sent_at := OLD.fa_sent_at; NEW.fa_sent_by := OLD.fa_sent_by;
  NEW.fa_notes := OLD.fa_notes; NEW.fa_total := OLD.fa_total; NEW.fa_budget := OLD.fa_budget; NEW.fa_rule := OLD.fa_rule;
  NEW.fa_snapshot := OLD.fa_snapshot; NEW.fa_decided_by := OLD.fa_decided_by; NEW.fa_decided_at := OLD.fa_decided_at;
  NEW.fa_decision_notes := OLD.fa_decision_notes; NEW.fa_ack_needed := OLD.fa_ack_needed; NEW.fa_ack_at := OLD.fa_ack_at;
  NEW.fa_partial_by := OLD.fa_partial_by; NEW.fa_partial_at := OLD.fa_partial_at; NEW.fa_partial_side := OLD.fa_partial_side;
  NEW.totvs_number := OLD.totvs_number; NEW.totvs_waiting := OLD.totvs_waiting; NEW.totvs_imported_at := OLD.totvs_imported_at;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.purchase_items_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF coalesce(current_setting('purchase.rpc', true), '') = '1' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.totvs_item := NULL; NEW.totvs_product := NULL; NEW.totvs_order_item := NULL; NEW.totvs_issued_on := NULL;
    NEW.totvs_requester := NULL; NEW.totvs_flag := NULL; NEW.totvs_flag_at := NULL;
    RETURN NEW;
  END IF;
  NEW.status := OLD.status; NEW.order_number := OLD.order_number; NEW.request_id := OLD.request_id; NEW.order_file_path := OLD.order_file_path;
  NEW.status_at := OLD.status_at; NEW.rec_quote_item_id := OLD.rec_quote_item_id;
  NEW.totvs_item := OLD.totvs_item; NEW.totvs_product := OLD.totvs_product; NEW.totvs_order_item := OLD.totvs_order_item;
  NEW.totvs_issued_on := OLD.totvs_issued_on; NEW.totvs_requester := OLD.totvs_requester; NEW.totvs_flag := OLD.totvs_flag;
  NEW.totvs_flag_at := OLD.totvs_flag_at;
  IF OLD.totvs_item IS NOT NULL THEN
    NEW.item_no := OLD.item_no; NEW.quantity := OLD.quantity; NEW.unit := OLD.unit; NEW.description := OLD.description;
    NEW.notes := OLD.notes; NEW.cc_code := OLD.cc_code; NEW.work_id := OLD.work_id;
  END IF;
  RETURN NEW;
END $function$;
DROP TRIGGER IF EXISTS trg_purchase_items_guard ON public.purchase_request_items;
CREATE TRIGGER trg_purchase_items_guard BEFORE INSERT OR UPDATE ON public.purchase_request_items
  FOR EACH ROW EXECUTE FUNCTION public.purchase_items_guard();

CREATE OR REPLACE FUNCTION public.purchase_items_totvs_delete_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF OLD.totvs_item IS NULL OR coalesce(current_setting('purchase.rpc', true), '') = '1' THEN RETURN OLD; END IF;
  -- Apagando a SC inteira (rascunho): a SC já saiu, o item vai junto.
  IF NOT EXISTS (SELECT 1 FROM purchase_requests WHERE id = OLD.request_id) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'O item % veio do TOTVS: corrija ou exclua no TOTVS e sincronize', ltrim(OLD.totvs_item, '0');
END $function$;
DROP TRIGGER IF EXISTS trg_purchase_items_totvs_delete ON public.purchase_request_items;
CREATE TRIGGER trg_purchase_items_totvs_delete BEFORE DELETE ON public.purchase_request_items
  FOR EACH ROW EXECUTE FUNCTION public.purchase_items_totvs_delete_guard();

-- 5. Nome do CC (como no cadastro: serviço do cliente pelo prefixo + sufixo; 999 = rateio geral; senão Item Conta).
CREATE OR REPLACE FUNCTION public.totvs_cc_info(_cc text)
 RETURNS TABLE (cc text, label text, client_id uuid, work_id uuid)
 LANGUAGE plpgsql STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _c text := regexp_replace(coalesce(_cc, ''), '\D', '', 'g'); _p text; _s text;
BEGIN
  cc := _cc;
  IF length(_c) <> 7 THEN RETURN NEXT; RETURN; END IF;
  _p := left(_c, 4); _s := right(_c, 3);
  SELECT c.name || ' – ' || w.name, c.id, w.id INTO label, client_id, work_id
    FROM works w JOIN clients c ON c.id = w.client_id
   WHERE w.cc_suffix = _s AND (c.cc_prefix = _p OR _p = ANY (coalesce(c.cc_alt_prefixes, '{}')))
   ORDER BY w.active DESC, (c.cc_prefix = _p) DESC, w.name LIMIT 1;
  IF label IS NOT NULL THEN RETURN NEXT; RETURN; END IF;
  SELECT c.id, CASE WHEN _s = '999' THEN c.name || ' – Rateio geral' END INTO client_id, label
    FROM clients c WHERE c.cc_prefix = _p OR _p = ANY (coalesce(c.cc_alt_prefixes, '{}'))
   ORDER BY (c.cc_prefix = _p) DESC, c.name LIMIT 1;
  IF label IS NULL THEN
    SELECT f.description INTO label FROM fleet_item_accounts f WHERE f.cc_code = _c ORDER BY f.description LIMIT 1;
  END IF;
  RETURN NEXT;
END $function$;

CREATE OR REPLACE FUNCTION public.totvs_cc_names(_ccs text[])
 RETURNS TABLE (cc text, label text, client_id uuid, work_id uuid)
 LANGUAGE sql STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$ SELECT i.* FROM unnest(coalesce(_ccs, '{}')) AS x(cc), LATERAL public.totvs_cc_info(x.cc) i WHERE public.is_active_user() $$;

-- 6. Importação dos itens de uma SC (interna; o chamador já liberou purchase.rpc).
CREATE OR REPLACE FUNCTION public.totvs_import_items(_req uuid, _flag text DEFAULT NULL, _only text DEFAULT NULL)
 RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r purchase_requests; _n integer;
BEGIN
  SELECT * INTO r FROM purchase_requests WHERE id = _req;
  IF r.id IS NULL OR r.totvs_number IS NULL THEN RETURN 0; END IF;
  PERFORM set_config('purchase.rpc', '1', true);
  INSERT INTO purchase_request_items (request_id, item_no, quantity, unit, description, notes, cc_code, work_id, order_number,
    totvs_item, totvs_product, totvs_order_item, totvs_issued_on, totvs_requester, totvs_flag, totvs_flag_at)
  SELECT _req, coalesce(nullif(ltrim(t.item, '0'), '')::int, 0), t.quantity, coalesce(nullif(t.unit, ''), 'UN'), t.description,
    nullif(t.notes, ''), nullif(t.cc_code, ''),
    (SELECT i.work_id FROM public.totvs_cc_info(t.cc_code) i JOIN works w ON w.id = i.work_id WHERE w.client_id = r.client_id),
    nullif(t.order_number, ''), t.item, t.product, nullif(t.order_item, ''), t.issued_on, t.requester_login,
    _flag, CASE WHEN _flag IS NOT NULL THEN now() END
    FROM totvs_sc_rows t
   WHERE t.numero = r.totvs_number AND t.quantity > 0 AND (_only IS NULL OR t.item = _only)
     AND NOT EXISTS (SELECT 1 FROM purchase_request_items x WHERE x.request_id = _req AND x.totvs_item = t.item)
   ORDER BY t.item;
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END $function$;
REVOKE ALL ON FUNCTION public.totvs_import_items(uuid, text, text) FROM PUBLIC, anon, authenticated;

-- 7. Criar a SC do TOTVS: número do Hub (SC-NOME-nnn), nº do TOTVS à parte, itens importados (ou "Aguardando TOTVS").
CREATE OR REPLACE FUNCTION public.purchase_request_create_totvs(_number text, _photo text, _observers uuid[] DEFAULT '{}'::uuid[], _p jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _name text; _key text; _seq int; _id uuid; _n text := public.totvs_norm_number(_number); _first date; _dup text;
BEGIN
  IF NOT public.is_active_user() THEN RAISE EXCEPTION 'Usuário sem acesso'; END IF;
  IF _n IS NULL THEN RAISE EXCEPTION 'Informe o número da SC do TOTVS'; END IF;
  IF coalesce(trim(_p->>'justification'), '') = '' THEN RAISE EXCEPTION 'Preencha a justificativa'; END IF;
  SELECT number INTO _dup FROM purchase_requests WHERE totvs_number = _n AND stage <> 'cancelada' LIMIT 1;
  IF _dup IS NOT NULL THEN RAISE EXCEPTION 'A SC % do TOTVS já está no Hub (%)', _n, _dup; END IF;
  SELECT min(issued_on) INTO _first FROM totvs_sc_rows WHERE numero = _n;
  IF _first IS NOT NULL AND _first < DATE '2026-01-01' THEN
    RAISE EXCEPTION 'A SC % do TOTVS é de %: só entram SCs do TOTVS de 2026 em diante', _n, to_char(_first, 'DD/MM/YYYY');
  END IF;
  SELECT full_name INTO _name FROM users_profiles WHERE id = auth.uid();
  _key := public.purchase_requester_key(_name);
  IF coalesce(_key, '') = '' THEN RAISE EXCEPTION 'Cadastre seu nome no perfil antes de abrir uma SC'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('purchase_sc:' || _key));
  INSERT INTO purchase_sc_seq (requester_key, last_number) VALUES (_key, 0) ON CONFLICT (requester_key) DO NOTHING;
  UPDATE purchase_sc_seq SET last_number = greatest(last_number,
      coalesce((SELECT max(seq) FROM purchase_requests WHERE number LIKE 'SC-' || _key || '-%'), 0)) + 1
    WHERE requester_key = _key RETURNING last_number INTO _seq;
  PERFORM set_config('purchase.rpc', '1', true);
  INSERT INTO purchase_requests (number, seq, requester_id, requester_name, system, delivery_kind, delivery_place, photo_path, observer_ids,
    category, nature, priority, client_id, due_date, notes, justification, work_id, cc_code, stage, status, status_at,
    totvs_number, totvs_waiting, totvs_imported_at)
  VALUES ('SC-' || _key || '-' || lpad(_seq::text, 3, '0'), _seq, auth.uid(), _key, 'TOTVS', coalesce(nullif(_p->>'delivery_kind', ''), 'ab5'),
    nullif(_p->>'delivery_place', ''), nullif(trim(coalesce(_photo, '')), ''), coalesce(_observers, '{}'),
    nullif(_p->>'category', ''), nullif(_p->>'nature', ''), nullif(_p->>'priority', ''), nullif(_p->>'client_id', '')::uuid,
    nullif(_p->>'due_date', '')::date, nullif(_p->>'notes', ''), trim(_p->>'justification'),
    nullif(_p->>'work_id', '')::uuid, nullif(trim(_p->>'cc_code'), ''),
    'rascunho', 'EM PREPARAÇÃO', (now() AT TIME ZONE 'America/Sao_Paulo')::date,
    _n, _first IS NULL, CASE WHEN _first IS NOT NULL THEN now() END)
  RETURNING id INTO _id;
  IF _first IS NOT NULL THEN PERFORM public.totvs_import_items(_id, NULL); END IF;
  RETURN _id;
END $function$;

-- 8. Envio: o print da SC do TOTVS passa a ser opcional (os itens vêm da planilha).
CREATE OR REPLACE FUNCTION public.purchase_request_send_core(_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r purchase_requests; cfg purchase_approvers; _items int; _missing int; _collab uuid; _appr uuid; _sub uuid; _today date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  SELECT * INTO r FROM purchase_requests WHERE id = _id FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Solicitação não encontrada'; END IF;
  IF r.stage <> 'rascunho' THEN RAISE EXCEPTION 'Esta solicitação já foi enviada'; END IF;
  SELECT count(*), count(*) FILTER (WHERE coalesce(budget, 0) <= 0) INTO _items, _missing FROM purchase_request_items WHERE request_id = _id;
  IF _items = 0 AND r.system <> 'TOTVS' THEN RAISE EXCEPTION 'Inclua ao menos um item'; END IF;
  IF r.system <> 'TOTVS' AND upper(coalesce(r.nature, '')) <> 'PROGRAMADA' AND coalesce(r.total_budget, 0) <= 0 AND _missing > 0 THEN
    RAISE EXCEPTION 'Informe a verba de cada item ou a verba total';
  END IF;
  SELECT * INTO cfg FROM purchase_approvers WHERE requester_id = r.requester_id;
  PERFORM set_config('purchase.rpc', '1', true);
  IF cfg.requester_id IS NOT NULL AND NOT cfg.needs_approval THEN
    UPDATE purchase_requests SET stage = 'compras', sent_at = now(), approved_at = now(), approver_id = NULL, approver_collab_id = NULL,
      substitute_id = NULL, decided_by = NULL, return_notes = NULL, returned_by = NULL,
      approver_notes = 'Sem validação (solicitante liberado)', status = 'SOLICITAÇÃO ENVIADA', status_at = _today WHERE id = _id;
    RETURN 'compras';
  END IF;
  _collab := public.purchase_client_manager(r.client_id);
  IF _collab IS NULL THEN RAISE EXCEPTION 'O cliente desta SC não tem gestor cadastrado nos serviços (Clientes › Serviços)'; END IF;
  _sub := public.purchase_user_of_collaborator(public.purchase_client_substitute(r.client_id, _collab));
  _appr := public.purchase_user_of_collaborator(_collab);
  IF _appr IS NULL THEN _appr := _sub; END IF;
  IF _appr IS NULL THEN
    RAISE EXCEPTION 'O gestor % não tem usuário no sistema; cadastre um substituto do gestor no serviço (Clientes › Serviços)',
      (SELECT full_name FROM collaborators WHERE id = _collab);
  END IF;
  INSERT INTO user_page_access (user_id, path, allowed, updated_at)
  SELECT DISTINCT u, '/compras/aprovacao', true, now() FROM unnest(ARRAY[_appr, _sub]) u WHERE u IS NOT NULL
  ON CONFLICT (user_id, path) DO UPDATE SET allowed = true, updated_at = now();
  UPDATE purchase_requests SET stage = 'aprovacao', sent_at = now(), approver_id = _appr, approver_collab_id = _collab,
    substitute_id = CASE WHEN _sub = _appr THEN NULL ELSE _sub END, decided_by = NULL, approver_notes = NULL,
    return_notes = NULL, returned_by = NULL, status = 'SOLICITAÇÃO ENVIADA', status_at = _today WHERE id = _id;
  RETURN 'aprovacao';
END $function$;

-- 9. Planilha ou TOTVS no cabeçalho: depois de importados os itens, a SC fica TOTVS (para mudar, cancela e cria outra).
CREATE OR REPLACE FUNCTION public.purchase_request_set_system(_id uuid, _system text, _totvs_number text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r purchase_requests; _n text := public.totvs_norm_number(_totvs_number); _key text; _seq int; _new text; _dup text; _first date;
BEGIN
  SELECT * INTO r FROM purchase_requests WHERE id = _id FOR UPDATE;
  IF r.id IS NULL OR NOT public.purchase_can_edit(r) THEN RAISE EXCEPTION 'Você não pode editar esta solicitação'; END IF;
  IF _system NOT IN ('PLANILHA', 'TOTVS') THEN RAISE EXCEPTION 'Escolha Planilha ou TOTVS'; END IF;
  IF _system = 'TOTVS' THEN
    IF _n IS NULL THEN RAISE EXCEPTION 'Informe o número da SC do TOTVS'; END IF;
    IF r.system = 'TOTVS' AND r.totvs_number = _n THEN RETURN r.number; END IF;
    IF r.totvs_imported_at IS NOT NULL THEN RAISE EXCEPTION 'Os itens já vieram do TOTVS: para trocar o número, cancele esta SC e crie outra'; END IF;
    SELECT number INTO _dup FROM purchase_requests WHERE totvs_number = _n AND stage <> 'cancelada' AND id <> _id LIMIT 1;
    IF _dup IS NOT NULL THEN RAISE EXCEPTION 'A SC % do TOTVS já está no Hub (%)', _n, _dup; END IF;
    SELECT min(issued_on) INTO _first FROM totvs_sc_rows WHERE numero = _n;
    IF _first IS NOT NULL AND _first < DATE '2026-01-01' THEN
      RAISE EXCEPTION 'A SC % do TOTVS é de %: só entram SCs do TOTVS de 2026 em diante', _n, to_char(_first, 'DD/MM/YYYY');
    END IF;
    PERFORM set_config('purchase.rpc', '1', true);
    UPDATE purchase_requests SET system = 'TOTVS', totvs_number = _n, totvs_waiting = _first IS NULL,
      totvs_imported_at = CASE WHEN _first IS NOT NULL THEN now() END WHERE id = _id;
    IF _first IS NOT NULL THEN PERFORM public.totvs_import_items(_id, NULL); END IF;
    RETURN r.number;
  END IF;
  IF r.system = 'PLANILHA' THEN RETURN r.number; END IF;
  IF r.totvs_imported_at IS NOT NULL THEN RAISE EXCEPTION 'Os itens já vieram do TOTVS: para voltar à planilha, cancele esta SC e crie outra'; END IF;
  _new := r.number;
  IF r.number LIKE 'TOTVS-%' THEN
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
  UPDATE purchase_requests SET system = 'PLANILHA', number = _new, seq = coalesce(_seq, seq), totvs_number = NULL, totvs_waiting = false
   WHERE id = _id;
  RETURN _new;
END $function$;

-- 10. Comprador: o pedido do item do TOTVS vem só da planilha (status e data continuam com o comprador).
CREATE OR REPLACE FUNCTION public.purchase_item_set(_item uuid, _status text, _order text, _date date DEFAULT NULL::date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE i purchase_request_items;
BEGIN
  IF NOT public.purchase_is_buyer() THEN RAISE EXCEPTION 'Sem acesso ao Comprador'; END IF;
  SELECT it.* INTO i FROM purchase_request_items it JOIN purchase_requests r ON r.id = it.request_id WHERE it.id = _item AND r.stage = 'compras';
  IF i.id IS NULL THEN RAISE EXCEPTION 'Item não está em Compras'; END IF;
  PERFORM set_config('purchase.rpc', '1', true);
  UPDATE purchase_request_items SET status = coalesce(nullif(_status, ''), status),
    order_number = CASE WHEN i.totvs_item IS NOT NULL THEN i.order_number ELSE nullif(trim(coalesce(_order, '')), '') END,
    status_at = coalesce(_date, CASE WHEN nullif(_status, '') IS DISTINCT FROM i.status THEN (now() AT TIME ZONE 'America/Sao_Paulo')::date ELSE i.status_at END)
  WHERE id = _item;
END $function$;

-- 11. Sincronização das SCs do TOTVS já no Hub com as linhas lidas (só o servidor chama, depois de gravar as linhas).
CREATE OR REPLACE FUNCTION public.totvs_apply_sync()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r purchase_requests; t totvs_sc_rows; i purchase_request_items;
  _at text := to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'DD/MM, HH24:MI');
  _src text; _n int; _imported int := 0; _new int := 0; _changed int := 0; _orders int := 0; _removed int := 0;
  _old text; _newv text; _label text; _u uuid; _diff text[];
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('totvs_apply_sync'));
  PERFORM set_config('purchase.rpc', '1', true);
  FOR r IN SELECT * FROM purchase_requests WHERE totvs_number IS NOT NULL AND stage <> 'cancelada'
             AND status NOT IN ('CANCELADA', 'RECUSADA') ORDER BY created_at LOOP
    _src := 'Planilha TOTVS';
    -- Primeira leitura com a SC no Hub (criada antes de o número aparecer, ou SC antiga): importa sem marcar "novo".
    IF r.totvs_imported_at IS NULL THEN
      -- SC antiga já encerrada (compra efetivada) fica como está.
      IF r.status IN ('COMPRA EFETIVADA', 'ALMOXARIFADO') THEN CONTINUE; END IF;
      IF NOT EXISTS (SELECT 1 FROM totvs_sc_rows WHERE numero = r.totvs_number) THEN CONTINUE; END IF;
      _n := public.totvs_import_items(r.id, NULL);
      UPDATE purchase_requests SET totvs_imported_at = now(), totvs_waiting = false WHERE id = r.id;
      INSERT INTO purchase_request_edits (request_id, field, old_value, new_value, edited_by)
      VALUES (r.id, _src || ' · itens', NULL, _n || ' item(ns) importado(s) da planilha em ' || _at, NULL);
      IF r.totvs_waiting THEN
        PERFORM public.notify_user(r.requester_id, 'compras', 'sc_totvs', 'Itens da SC do TOTVS importados',
          'SC ' || r.totvs_number || ': ' || _n || ' item(ns) vieram da planilha do TOTVS', '/compras/solicitacoes/' || r.id, r.number,
          'purchase_request', r.id, 'totvs:imp:' || r.id);
      END IF;
      _imported := _imported + 1;
      CONTINUE;
    END IF;
    FOR t IN SELECT * FROM totvs_sc_rows WHERE numero = r.totvs_number ORDER BY item LOOP
      SELECT * INTO i FROM purchase_request_items WHERE request_id = r.id AND totvs_item = t.item;
      _label := _src || ' · Item ' || ltrim(t.item, '0');
      IF i.id IS NULL THEN
        IF t.quantity <= 0 THEN CONTINUE; END IF;
        PERFORM public.totvs_import_items(r.id, 'novo', t.item);
        INSERT INTO purchase_request_edits (request_id, field, old_value, new_value, edited_by)
        VALUES (r.id, _label, NULL, 'Item novo no TOTVS: ' || t.quantity || ' ' || coalesce(t.unit, '') || ' ' || t.description, NULL);
        FOR _u IN SELECT DISTINCT x FROM unnest(ARRAY[r.requester_id]
              || CASE WHEN r.stage = 'compras' THEN ARRAY(SELECT public.notif_buyer_ids()) ELSE '{}'::uuid[] END
              || CASE WHEN r.stage = 'compras' AND r.approver_id IS NOT NULL THEN ARRAY[r.approver_id] ELSE '{}'::uuid[] END) x LOOP
          PERFORM public.notify_user(_u, 'compras', 'sc_totvs', 'Item novo na SC do TOTVS',
            'SC ' || r.totvs_number || ' · item ' || ltrim(t.item, '0') || ': ' || left(t.description, 60),
            '/compras/solicitacoes/' || r.id, r.number, 'purchase_request', r.id, 'totvs:new:' || r.id || ':' || t.item || ':' || _u);
        END LOOP;
        _new := _new + 1;
        CONTINUE;
      END IF;
      -- Campos do TOTVS que mudaram.
      _diff := '{}';
      IF i.quantity IS DISTINCT FROM t.quantity AND t.quantity > 0 THEN _diff := _diff || ('Qtd: ' || i.quantity || ' → ' || t.quantity); END IF;
      IF coalesce(i.unit, '') IS DISTINCT FROM coalesce(nullif(t.unit, ''), 'UN') THEN _diff := _diff || ('Un.: ' || coalesce(i.unit, '—') || ' → ' || coalesce(nullif(t.unit, ''), 'UN')); END IF;
      IF i.description IS DISTINCT FROM t.description THEN _diff := _diff || ('Descrição: ' || i.description || ' → ' || t.description); END IF;
      IF coalesce(i.notes, '') IS DISTINCT FROM coalesce(t.notes, '') THEN _diff := _diff || ('Observações: ' || coalesce(i.notes, '—') || ' → ' || coalesce(nullif(t.notes, ''), '—')); END IF;
      IF coalesce(i.cc_code, '') IS DISTINCT FROM coalesce(t.cc_code, '') THEN _diff := _diff || ('CC: ' || coalesce(i.cc_code, '—') || ' → ' || coalesce(nullif(t.cc_code, ''), '—')); END IF;
      IF i.totvs_flag = 'removido' THEN _diff := _diff || 'voltou para a planilha'::text; END IF;
      IF cardinality(_diff) > 0 THEN
        UPDATE purchase_request_items SET quantity = CASE WHEN t.quantity > 0 THEN t.quantity ELSE quantity END,
          unit = coalesce(nullif(t.unit, ''), 'UN'), description = t.description, notes = nullif(t.notes, ''), cc_code = nullif(t.cc_code, ''),
          work_id = (SELECT x.work_id FROM public.totvs_cc_info(t.cc_code) x JOIN works w ON w.id = x.work_id WHERE w.client_id = r.client_id),
          totvs_product = t.product, totvs_issued_on = t.issued_on, totvs_requester = t.requester_login,
          totvs_flag = CASE WHEN i.totvs_flag = 'novo' THEN 'novo' ELSE 'alterado' END, totvs_flag_at = now()
         WHERE id = i.id;
        INSERT INTO purchase_request_edits (request_id, field, old_value, new_value, edited_by)
        VALUES (r.id, _label, NULL, 'Alterado no TOTVS: ' || array_to_string(_diff, '; '), NULL);
        _changed := _changed + 1;
      END IF;
      -- Pedido de compras (e item do pedido).
      _old := nullif(trim(coalesce(i.order_number, '')), ''); _newv := nullif(trim(coalesce(t.order_number, '')), '');
      IF _old IS DISTINCT FROM _newv THEN
        UPDATE purchase_request_items SET order_number = _newv, totvs_order_item = nullif(t.order_item, ''),
          order_file_path = NULL WHERE id = i.id;
        INSERT INTO purchase_request_edits (request_id, field, old_value, new_value, edited_by)
        VALUES (r.id, _label || ' · Pedido', _old,
          CASE WHEN _newv IS NULL THEN 'Pedido retirado no TOTVS em ' || _at
               WHEN _old IS NULL THEN 'Pedido ' || _newv || ' preenchido pela planilha em ' || _at
               ELSE 'Pedido trocado para ' || _newv || ' pela planilha em ' || _at END, NULL);
        IF _old IS NOT NULL THEN
          FOR _u IN SELECT public.notif_buyer_ids() LOOP
            PERFORM public.notify_user(_u, 'compras', 'sc_totvs', 'Pedido trocado na SC do TOTVS',
              'SC ' || r.totvs_number || ' · item ' || ltrim(t.item, '0') || ': ' || _old || ' → ' || coalesce(_newv, 'sem pedido'),
              '/compras/solicitacoes/' || r.id, r.number, 'purchase_request', r.id,
              'totvs:pc:' || i.id || ':' || md5(coalesce(_newv, '-')) || ':' || _u);
          END LOOP;
        END IF;
        _orders := _orders + 1;
      ELSIF coalesce(i.totvs_order_item, '') IS DISTINCT FROM coalesce(nullif(t.order_item, ''), '') THEN
        UPDATE purchase_request_items SET totvs_order_item = nullif(t.order_item, '') WHERE id = i.id;
      END IF;
    END LOOP;
    -- Itens que sumiram da planilha: não apaga, marca "removido no TOTVS".
    FOR i IN SELECT * FROM purchase_request_items x WHERE x.request_id = r.id AND x.totvs_item IS NOT NULL
               AND coalesce(x.totvs_flag, '') <> 'removido'
               AND NOT EXISTS (SELECT 1 FROM totvs_sc_rows t2 WHERE t2.numero = r.totvs_number AND t2.item = x.totvs_item) LOOP
      UPDATE purchase_request_items SET totvs_flag = 'removido', totvs_flag_at = now() WHERE id = i.id;
      INSERT INTO purchase_request_edits (request_id, field, old_value, new_value, edited_by)
      VALUES (r.id, _src || ' · Item ' || ltrim(i.totvs_item, '0'), NULL, 'Removido no TOTVS (o Comprador decide se cancela)', NULL);
      _removed := _removed + 1;
    END LOOP;
  END LOOP;
  RETURN jsonb_build_object('imported', _imported, 'new', _new, 'changed', _changed, 'orders', _orders, 'removed', _removed);
END $function$;
REVOKE ALL ON FUNCTION public.totvs_apply_sync() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.totvs_apply_sync() TO service_role;

-- 12. Item COMPRADO com a data do PDF do pedido (o servidor acha o PDF na pasta de pedidos de compras).
CREATE OR REPLACE FUNCTION public.totvs_item_bought(_item uuid, _date date, _path text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE i purchase_request_items; r purchase_requests;
BEGIN
  SELECT * INTO i FROM purchase_request_items WHERE id = _item;
  IF i.id IS NULL OR i.totvs_item IS NULL OR i.order_number IS NULL THEN RETURN false; END IF;
  SELECT * INTO r FROM purchase_requests WHERE id = i.request_id;
  IF r.stage <> 'compras' THEN RETURN false; END IF;
  PERFORM set_config('purchase.rpc', '1', true);
  IF i.status IN ('COMPRADO', 'ALMOXARIFADO', 'CANCELADO', 'RECUSADO') THEN
    IF i.order_file_path IS NULL AND _path IS NOT NULL THEN UPDATE purchase_request_items SET order_file_path = _path WHERE id = _item; END IF;
    RETURN false;
  END IF;
  UPDATE purchase_request_items SET status = 'COMPRADO', status_at = _date, order_file_path = coalesce(_path, order_file_path) WHERE id = _item;
  INSERT INTO purchase_request_edits (request_id, field, old_value, new_value, edited_by)
  VALUES (r.id, 'Planilha TOTVS · Item ' || ltrim(i.totvs_item, '0') || ' · Status', i.status,
    'COMPRADO em ' || to_char(_date, 'DD/MM/YYYY') || ' (data do PDF do pedido ' || i.order_number || ')', NULL);
  RETURN true;
END $function$;
REVOKE ALL ON FUNCTION public.totvs_item_bought(uuid, date, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.totvs_item_bought(uuid, date, text) TO service_role;

-- 13. Abrir a SC tira o destaque de "novo"/"alterado no TOTVS" ("removido" fica até o Comprador decidir).
CREATE OR REPLACE FUNCTION public.totvs_seen(_req uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM purchase_requests r WHERE r.id = _req AND public.purchase_can_see(r)) THEN RETURN; END IF;
  PERFORM set_config('purchase.rpc', '1', true);
  UPDATE purchase_request_items SET totvs_flag = NULL, totvs_flag_at = NULL WHERE request_id = _req AND totvs_flag IN ('novo', 'alterado');
END $function$;

-- 14. SCs do TOTVS enviadas há mais de N dias com item ainda sem pedido (filtro do Comprador). RLS do chamador.
CREATE OR REPLACE FUNCTION public.totvs_sc_without_order(_days integer DEFAULT 7)
 RETURNS SETOF uuid
 LANGUAGE sql STABLE
 SET search_path TO 'public'
AS $$
  SELECT r.id FROM purchase_requests r
   WHERE r.totvs_number IS NOT NULL AND r.stage <> 'cancelada' AND r.status NOT IN ('CANCELADA', 'RECUSADA', 'COMPRA EFETIVADA', 'ALMOXARIFADO')
     AND r.sent_at < now() - make_interval(days => greatest(_days, 0))
     AND EXISTS (SELECT 1 FROM purchase_request_items i WHERE i.request_id = r.id AND i.totvs_item IS NOT NULL AND i.order_number IS NULL
                   AND coalesce(i.totvs_flag, '') <> 'removido' AND i.status NOT IN ('CANCELADO', 'RECUSADO'))
$$;

-- 15. Atualizar a planilha: pedido do Hub ao script do PC (pergunta a cada minuto) e a chave do script.
CREATE OR REPLACE FUNCTION public.totvs_request_refresh()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE s totvs_sync_state;
BEGIN
  IF NOT public.is_active_user() THEN RAISE EXCEPTION 'Usuário sem acesso'; END IF;
  UPDATE totvs_sync_state SET refresh_requested_at = now(), refresh_requested_by = auth.uid() WHERE id = 1 RETURNING * INTO s;
  RETURN jsonb_build_object('requested_at', s.refresh_requested_at,
    'agent_online', s.agent_seen_at IS NOT NULL AND s.agent_seen_at > now() - interval '3 minutes');
END $function$;

CREATE OR REPLACE FUNCTION public.totvs_agent_check(_token text)
 RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$ SELECT EXISTS (SELECT 1 FROM totvs_agent_keys WHERE id = 1 AND length(coalesce(_token, '')) >= 32
  AND token_hash = encode(sha256(convert_to(_token, 'UTF8')), 'hex')) $$;
REVOKE ALL ON FUNCTION public.totvs_agent_check(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.totvs_agent_poll(_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE s totvs_sync_state;
BEGIN
  IF NOT public.totvs_agent_check(_token) THEN RAISE EXCEPTION 'Chave do script inválida'; END IF;
  UPDATE totvs_sync_state SET agent_seen_at = now() WHERE id = 1 RETURNING * INTO s;
  RETURN jsonb_build_object('refresh', s.refresh_requested_at IS NOT NULL
    AND s.refresh_requested_at > coalesce(s.agent_refreshed_at, '-infinity'::timestamptz), 'requested_at', s.refresh_requested_at);
END $function$;

CREATE OR REPLACE FUNCTION public.totvs_agent_done(_token text, _ok boolean, _error text DEFAULT NULL)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.totvs_agent_check(_token) THEN RAISE EXCEPTION 'Chave do script inválida'; END IF;
  UPDATE totvs_sync_state SET agent_seen_at = now(),
    agent_refreshed_at = CASE WHEN _ok THEN now() ELSE agent_refreshed_at END,
    agent_error = CASE WHEN _ok THEN NULL ELSE left(coalesce(_error, 'Falha ao atualizar a planilha'), 500) END
   WHERE id = 1;
END $function$;
GRANT EXECUTE ON FUNCTION public.totvs_agent_poll(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.totvs_agent_done(text, boolean, text) TO anon, authenticated;

-- Só o administrador gera a chave; ela aparece uma vez (fica guardado só o hash). Gerar de novo invalida a anterior.
CREATE OR REPLACE FUNCTION public.totvs_agent_new_token()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _t text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Só o administrador gera a chave do script'; END IF;
  INSERT INTO totvs_agent_keys (id, token_hash, created_at, created_by) VALUES (1, encode(sha256(convert_to(_t, 'UTF8')), 'hex'), now(), auth.uid())
  ON CONFLICT (id) DO UPDATE SET token_hash = EXCLUDED.token_hash, created_at = now(), created_by = auth.uid();
  RETURN _t;
END $function$;

-- 16. Nº da SC do TOTVS já usado no Hub (para avisar na criação, mesmo sem ver a SC da outra pessoa).
CREATE OR REPLACE FUNCTION public.totvs_sc_in_hub(_number text)
 RETURNS TABLE (id uuid, number text, requester_name text)
 LANGUAGE sql STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$ SELECT r.id, r.number, r.requester_name FROM purchase_requests r
  WHERE public.is_active_user() AND r.totvs_number = public.totvs_norm_number(_number) AND r.stage <> 'cancelada' LIMIT 1 $$;
