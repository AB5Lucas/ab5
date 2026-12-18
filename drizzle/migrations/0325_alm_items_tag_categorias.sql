-- Itens do almoxarifado: campo TAG no cadastro e categorias cadastráveis (pedido do usuário, 18/12/2026).
-- alm_item_save grava a TAG; na edição só altera se a chave vier no payload (a importação por planilha não apaga).
ALTER TABLE public.alm_items ADD COLUMN IF NOT EXISTS tag text;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.alm_item_save(_p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _id uuid := nullif(_p->>'id','')::uuid; _kind text := coalesce(nullif(_p->>'kind',''), CASE WHEN coalesce((_p->>'is_epi')::boolean,false) THEN 'epi' ELSE 'consumo' END);
  _spot jsonb := CASE WHEN jsonb_typeof(_p->'cd_spot') = 'object' THEN _p->'cd_spot' END;
BEGIN
  IF NOT (public.epi_can_operate() OR public.alm_general(true)) THEN RAISE EXCEPTION 'Sem permissão para editar o catálogo'; END IF;
  IF coalesce(trim(_p->>'name'),'') = '' THEN RAISE EXCEPTION 'Informe o nome do item'; END IF;
  IF _kind NOT IN ('consumo','ferramenta','equipamento','epi') THEN RAISE EXCEPTION 'Tipo inválido'; END IF;
  IF _kind = 'epi' AND coalesce(trim(_p->>'ca_number'),'') = '' THEN RAISE EXCEPTION 'EPI precisa do número do CA'; END IF;
  IF _id IS NULL THEN
    INSERT INTO alm_items(code,name,unit,category,kind,is_epi,ca_number,ca_valid_until,replace_days,min_qty,active,created_by,cd_spot,tag)
    VALUES (nullif(trim(_p->>'code'),''),trim(_p->>'name'),coalesce(nullif(upper(trim(_p->>'unit')),''),'UN'),nullif(trim(_p->>'category'),''),_kind,_kind='epi',
      nullif(trim(_p->>'ca_number'),''),nullif(_p->>'ca_valid_until','')::date,nullif(_p->>'replace_days','')::int,nullif(_p->>'min_qty','')::numeric,
      coalesce((_p->>'active')::boolean,true),auth.uid(),_spot,nullif(trim(_p->>'tag'),'')) RETURNING id INTO _id;
  ELSE
    UPDATE alm_items SET code=nullif(trim(_p->>'code'),''),name=trim(_p->>'name'),unit=coalesce(nullif(upper(trim(_p->>'unit')),''),'UN'),category=nullif(trim(_p->>'category'),''),
      kind=_kind,is_epi=_kind='epi',ca_number=nullif(trim(_p->>'ca_number'),''),ca_valid_until=nullif(_p->>'ca_valid_until','')::date,
      replace_days=nullif(_p->>'replace_days','')::int,min_qty=nullif(_p->>'min_qty','')::numeric,active=coalesce((_p->>'active')::boolean,true),
      cd_spot=CASE WHEN _p ? 'cd_spot' THEN _spot ELSE cd_spot END,
      tag=CASE WHEN _p ? 'tag' THEN nullif(trim(_p->>'tag'),'') ELSE tag END,updated_at=now() WHERE id=_id;
  END IF;
  RETURN _id;
END $$;
--> statement-breakpoint
-- Categorias dos itens cadastradas em Almoxarifado › Cadastros (pedido do usuário): todos leem; só quem edita o
-- almoxarifado (alm_general(true): gestão ou acesso geral de edição) inclui, renomeia ou desativa.
CREATE TABLE IF NOT EXISTS public.alm_item_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS alm_item_categories_name_key ON public.alm_item_categories (lower(name));
--> statement-breakpoint
ALTER TABLE public.alm_item_categories ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS alm_item_categories_read ON public.alm_item_categories;
--> statement-breakpoint
CREATE POLICY alm_item_categories_read ON public.alm_item_categories FOR SELECT TO authenticated USING (public.is_active_user());
--> statement-breakpoint
GRANT SELECT ON public.alm_item_categories TO authenticated;
--> statement-breakpoint
GRANT ALL ON public.alm_item_categories TO service_role;
--> statement-breakpoint
INSERT INTO public.alm_item_categories (name) VALUES ('Acessórios'), ('Consumo'), ('EPI'), ('Ferramenta'), ('Fixação'), ('Tinta'), ('Uniforme')
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Salvar categoria: _id nulo inclui; com _id renomeia (e troca o nome nos itens que usavam o antigo) ou ativa/desativa.
CREATE OR REPLACE FUNCTION public.alm_category_save(_id uuid, _name text, _active boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _old text; _n text := trim(coalesce(_name,''));
BEGIN
  IF NOT public.alm_general(true) THEN RAISE EXCEPTION 'Sem permissão para editar as categorias'; END IF;
  IF _n = '' THEN RAISE EXCEPTION 'Informe o nome da categoria'; END IF;
  IF EXISTS (SELECT 1 FROM alm_item_categories WHERE lower(name) = lower(_n) AND id IS DISTINCT FROM _id) THEN RAISE EXCEPTION 'Já existe a categoria %', _n; END IF;
  IF _id IS NULL THEN
    INSERT INTO alm_item_categories (name, active, created_by) VALUES (_n, coalesce(_active, true), auth.uid()) RETURNING id INTO _id;
  ELSE
    SELECT name INTO _old FROM alm_item_categories WHERE id = _id FOR UPDATE;
    IF _old IS NULL THEN RAISE EXCEPTION 'Categoria não encontrada'; END IF;
    UPDATE alm_item_categories SET name = _n, active = coalesce(_active, active) WHERE id = _id;
    IF _old <> _n THEN UPDATE alm_items SET category = _n, updated_at = now() WHERE category = _old; END IF;
  END IF;
  RETURN _id;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.alm_category_save(uuid, text, boolean) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.alm_category_save(uuid, text, boolean) TO authenticated;
