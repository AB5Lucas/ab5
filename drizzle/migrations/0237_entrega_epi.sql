-- Entrega de EPI (aba Almoxarifado › Entrega de EPI): catálogo de itens (alm_items, base do estoque da fase 2),
-- vinculadas a colaborador, cliente e serviço (obra); termo de adesão com cadastro facial (epi_consents), entregas/devoluções assinadas (epi_deliveries + itens) e histórico (epi_events).
-- Leitura pela RLS para quem opera a aba; gravação de termo/entrega só pelo servidor (service_role), que confere a biometria,
-- calcula o SHA-256 do documento e pede o carimbo de tempo. Registro assinado não se altera nem se apaga (gatilhos).

CREATE TABLE public.alm_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE,
  name text NOT NULL,
  unit text NOT NULL DEFAULT 'UN',
  category text,
  is_epi boolean NOT NULL DEFAULT false,
  ca_number text,
  ca_valid_until date,
  replace_days int CHECK (replace_days IS NULL OR replace_days > 0),
  active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.epi_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  collaborator_id uuid NOT NULL REFERENCES public.collaborators(id),
  version text NOT NULL,
  term_text text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('presencial','link')),
  operator_id uuid,
  signed_at timestamptz NOT NULL DEFAULT now(),
  face_descriptor float8[] NOT NULL,
  face_ref_distance numeric,
  evidence jsonb NOT NULL,
  liveness jsonb,
  geo jsonb,
  ip text,
  user_agent text,
  doc_canonical text NOT NULL,
  doc_hash text NOT NULL,
  tsa jsonb,
  verify_code text NOT NULL UNIQUE,
  revoked_at timestamptz,
  revoked_by uuid,
  revoked_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX epi_consents_one_active ON public.epi_consents(collaborator_id) WHERE revoked_at IS NULL;

CREATE SEQUENCE public.epi_delivery_seq;
CREATE TABLE public.epi_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number text NOT NULL UNIQUE DEFAULT 'EPI-' || lpad(nextval('public.epi_delivery_seq')::text, 6, '0'),
  collaborator_id uuid NOT NULL REFERENCES public.collaborators(id),
  warehouse_id uuid REFERENCES public.alm_warehouses(id),
  client_id uuid NOT NULL REFERENCES public.clients(id),
  work_id uuid REFERENCES public.works(id),
  kind text NOT NULL DEFAULT 'entrega' CHECK (kind IN ('entrega','devolucao')),
  reason text NOT NULL,
  notes text,
  operator_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','assinada','cancelada')),
  mode text NOT NULL CHECK (mode IN ('presencial','link')),
  sign_token_hash text UNIQUE,
  token_expires_at timestamptz,
  consent_id uuid REFERENCES public.epi_consents(id),
  signed_at timestamptz,
  face_distance numeric,
  evidence jsonb,
  liveness jsonb,
  geo jsonb,
  ip text,
  user_agent text,
  doc_canonical text,
  doc_hash text,
  tsa jsonb,
  verify_code text UNIQUE,
  cancel_reason text,
  cancelled_at timestamptz,
  cancelled_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.epi_deliveries(collaborator_id);
CREATE INDEX ON public.epi_deliveries(client_id);
CREATE INDEX ON public.epi_deliveries(work_id);

CREATE TABLE public.epi_delivery_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id uuid NOT NULL REFERENCES public.epi_deliveries(id),
  item_id uuid REFERENCES public.alm_items(id),
  name text NOT NULL,
  unit text NOT NULL,
  quantity numeric NOT NULL CHECK (quantity > 0),
  ca_number text,
  ca_valid_until date,
  replace_days int,
  next_replacement date
);
CREATE INDEX ON public.epi_delivery_items(delivery_id);

CREATE TABLE public.epi_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id uuid REFERENCES public.epi_deliveries(id),
  consent_id uuid REFERENCES public.epi_consents(id),
  actor_id uuid,
  action text NOT NULL,
  data jsonb,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.epi_events(delivery_id);

-- Quem opera a aba: gestão/acesso geral de edição do Almoxarifado, responsáveis de almoxarifado
-- ou liberação explícita da página em Acessos (pessoa ou perfil).
CREATE FUNCTION public.epi_can_operate() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  select public.is_active_user() and (
    public.alm_general(true)
    or exists(select 1 from alm_warehouses w where w.active and auth.uid() in (w.titular_id, w.substitute_id))
    or coalesce(
      (select u.allowed from user_page_access u where u.user_id=auth.uid() and u.path='/almoxarifado/entrega-epi'),
      (select bool_or(a.allowed) from role_page_access a join user_roles r on r.role=a.role where r.user_id=auth.uid() and a.path='/almoxarifado/entrega-epi'),
      false)) $$;
REVOKE EXECUTE ON FUNCTION public.epi_can_operate() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.epi_can_operate() TO authenticated;

ALTER TABLE public.alm_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.epi_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.epi_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.epi_delivery_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.epi_events ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.alm_items, public.epi_consents, public.epi_deliveries, public.epi_delivery_items, public.epi_events TO authenticated;
GRANT ALL ON public.alm_items, public.epi_consents, public.epi_deliveries, public.epi_delivery_items, public.epi_events TO service_role;
GRANT USAGE ON SEQUENCE public.epi_delivery_seq TO service_role;

CREATE POLICY alm_items_read ON public.alm_items FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY epi_consents_read ON public.epi_consents FOR SELECT TO authenticated USING (public.epi_can_operate());
CREATE POLICY epi_deliveries_read ON public.epi_deliveries FOR SELECT TO authenticated USING (public.epi_can_operate());
CREATE POLICY epi_delivery_items_read ON public.epi_delivery_items FOR SELECT TO authenticated USING (public.epi_can_operate());
CREATE POLICY epi_events_read ON public.epi_events FOR SELECT TO authenticated USING (public.epi_can_operate());

-- Registro assinado é definitivo: só se completa o carimbo de tempo (quando ainda não havia) ou se revoga o termo.
CREATE FUNCTION public.epi_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Registros de EPI não podem ser apagados'; END IF;
  IF TG_TABLE_NAME = 'epi_events' THEN RAISE EXCEPTION 'Histórico de EPI não pode ser alterado'; END IF;
  IF TG_TABLE_NAME = 'epi_consents' THEN
    IF (to_jsonb(NEW) - 'tsa' - 'revoked_at' - 'revoked_by' - 'revoked_reason') <> (to_jsonb(OLD) - 'tsa' - 'revoked_at' - 'revoked_by' - 'revoked_reason')
       OR (OLD.tsa IS NOT NULL AND NEW.tsa IS DISTINCT FROM OLD.tsa)
       OR (OLD.revoked_at IS NOT NULL AND (NEW.revoked_at, NEW.revoked_by, NEW.revoked_reason) IS DISTINCT FROM (OLD.revoked_at, OLD.revoked_by, OLD.revoked_reason)) THEN
      RAISE EXCEPTION 'Termo assinado não pode ser alterado';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'epi_delivery_items' THEN
    IF (SELECT status FROM epi_deliveries WHERE id = OLD.delivery_id) <> 'pendente' THEN RAISE EXCEPTION 'Itens de entrega assinada não podem ser alterados'; END IF;
    RETURN NEW;
  END IF;
  -- epi_deliveries
  IF OLD.status = 'cancelada' THEN RAISE EXCEPTION 'Entrega cancelada não pode ser alterada'; END IF;
  IF OLD.status = 'assinada' THEN
    IF (to_jsonb(NEW) - 'tsa') <> (to_jsonb(OLD) - 'tsa') OR OLD.tsa IS NOT NULL THEN
      RAISE EXCEPTION 'Entrega assinada não pode ser alterada; registre uma devolução';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER epi_consents_guard BEFORE UPDATE OR DELETE ON public.epi_consents FOR EACH ROW EXECUTE FUNCTION public.epi_guard();
CREATE TRIGGER epi_deliveries_guard BEFORE UPDATE OR DELETE ON public.epi_deliveries FOR EACH ROW EXECUTE FUNCTION public.epi_guard();
CREATE TRIGGER epi_delivery_items_guard BEFORE UPDATE OR DELETE ON public.epi_delivery_items FOR EACH ROW EXECUTE FUNCTION public.epi_guard();
CREATE TRIGGER epi_events_guard BEFORE UPDATE OR DELETE ON public.epi_events FOR EACH ROW EXECUTE FUNCTION public.epi_guard();

-- Catálogo: incluir/editar um item e importar planilha (código = chave; sem código, nome + unidade).
CREATE FUNCTION public.alm_item_save(_p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _id uuid := nullif(_p->>'id','')::uuid;
BEGIN
  IF NOT public.epi_can_operate() THEN RAISE EXCEPTION 'Sem permissão para editar o catálogo'; END IF;
  IF coalesce(trim(_p->>'name'),'') = '' THEN RAISE EXCEPTION 'Informe o nome do item'; END IF;
  IF coalesce((_p->>'is_epi')::boolean,false) AND coalesce(trim(_p->>'ca_number'),'') = '' THEN RAISE EXCEPTION 'EPI precisa do número do CA'; END IF;
  IF _id IS NULL THEN
    INSERT INTO alm_items(code,name,unit,category,is_epi,ca_number,ca_valid_until,replace_days,active,created_by)
    VALUES (nullif(trim(_p->>'code'),''),trim(_p->>'name'),coalesce(nullif(upper(trim(_p->>'unit')),''),'UN'),nullif(trim(_p->>'category'),''),
      coalesce((_p->>'is_epi')::boolean,false),nullif(trim(_p->>'ca_number'),''),nullif(_p->>'ca_valid_until','')::date,nullif(_p->>'replace_days','')::int,
      coalesce((_p->>'active')::boolean,true),auth.uid()) RETURNING id INTO _id;
  ELSE
    UPDATE alm_items SET code=nullif(trim(_p->>'code'),''),name=trim(_p->>'name'),unit=coalesce(nullif(upper(trim(_p->>'unit')),''),'UN'),category=nullif(trim(_p->>'category'),''),
      is_epi=coalesce((_p->>'is_epi')::boolean,false),ca_number=nullif(trim(_p->>'ca_number'),''),ca_valid_until=nullif(_p->>'ca_valid_until','')::date,
      replace_days=nullif(_p->>'replace_days','')::int,active=coalesce((_p->>'active')::boolean,true),updated_at=now() WHERE id=_id;
  END IF;
  RETURN _id;
END $$;

CREATE FUNCTION public.alm_items_import(_rows jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _r jsonb; _id uuid; _ins int := 0; _upd int := 0;
BEGIN
  IF NOT public.epi_can_operate() THEN RAISE EXCEPTION 'Sem permissão para importar o catálogo'; END IF;
  FOR _r IN SELECT * FROM jsonb_array_elements(coalesce(_rows,'[]')) LOOP
    IF coalesce(trim(_r->>'name'),'') = '' THEN CONTINUE; END IF;
    _id := NULL;
    IF coalesce(trim(_r->>'code'),'') <> '' THEN SELECT id INTO _id FROM alm_items WHERE code = trim(_r->>'code');
    ELSE SELECT id INTO _id FROM alm_items WHERE code IS NULL AND lower(name) = lower(trim(_r->>'name')) AND unit = coalesce(nullif(upper(trim(_r->>'unit')),''),'UN') LIMIT 1; END IF;
    IF _id IS NULL THEN _ins := _ins + 1; ELSE _upd := _upd + 1; END IF;
    PERFORM public.alm_item_save(_r || jsonb_build_object('id', coalesce(_id::text,'')));
  END LOOP;
  RETURN jsonb_build_object('inserted', _ins, 'updated', _upd);
END $$;
REVOKE EXECUTE ON FUNCTION public.alm_item_save(jsonb), public.alm_items_import(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.alm_item_save(jsonb), public.alm_items_import(jsonb) TO authenticated;

-- Evidências (selfies da prova de vida e assinatura desenhada): bucket privado, gravado só pelo servidor.
INSERT INTO storage.buckets (id, name, public) VALUES ('epi-evidence', 'epi-evidence', false) ON CONFLICT (id) DO NOTHING;
CREATE POLICY "epi evidence read" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'epi-evidence' AND public.epi_can_operate());
