-- Local do item na maquete 3D do CD: ponto {x,y,z} em metros + setor (zone) e, na área reservada, o palete (slot 0–7).
-- alm_item_save só mexe em cd_spot quando a chave vem no payload (a importação por planilha não apaga o local).
ALTER TABLE public.alm_items ADD COLUMN IF NOT EXISTS cd_spot jsonb;
ALTER TABLE public.alm_items DROP CONSTRAINT IF EXISTS alm_items_cd_spot_chk;
ALTER TABLE public.alm_items ADD CONSTRAINT alm_items_cd_spot_chk CHECK (cd_spot IS NULL OR (
  jsonb_typeof(cd_spot) = 'object' AND jsonb_typeof(cd_spot->'x') = 'number' AND jsonb_typeof(cd_spot->'y') = 'number' AND jsonb_typeof(cd_spot->'z') = 'number'
  AND coalesce(jsonb_typeof(cd_spot->'zone'), 'string') = 'string' AND coalesce(jsonb_typeof(cd_spot->'slot'), 'number') = 'number'));

CREATE OR REPLACE FUNCTION public.alm_item_save(_p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _id uuid := nullif(_p->>'id','')::uuid; _kind text := coalesce(nullif(_p->>'kind',''), CASE WHEN coalesce((_p->>'is_epi')::boolean,false) THEN 'epi' ELSE 'consumo' END);
  _spot jsonb := CASE WHEN jsonb_typeof(_p->'cd_spot') = 'object' THEN _p->'cd_spot' END;
BEGIN
  IF NOT (public.epi_can_operate() OR public.alm_general(true)) THEN RAISE EXCEPTION 'Sem permissão para editar o catálogo'; END IF;
  IF coalesce(trim(_p->>'name'),'') = '' THEN RAISE EXCEPTION 'Informe o nome do item'; END IF;
  IF _kind NOT IN ('consumo','ferramenta','equipamento','epi') THEN RAISE EXCEPTION 'Tipo inválido'; END IF;
  IF _kind = 'epi' AND coalesce(trim(_p->>'ca_number'),'') = '' THEN RAISE EXCEPTION 'EPI precisa do número do CA'; END IF;
  IF _id IS NULL THEN
    INSERT INTO alm_items(code,name,unit,category,kind,is_epi,ca_number,ca_valid_until,replace_days,min_qty,active,created_by,cd_spot)
    VALUES (nullif(trim(_p->>'code'),''),trim(_p->>'name'),coalesce(nullif(upper(trim(_p->>'unit')),''),'UN'),nullif(trim(_p->>'category'),''),_kind,_kind='epi',
      nullif(trim(_p->>'ca_number'),''),nullif(_p->>'ca_valid_until','')::date,nullif(_p->>'replace_days','')::int,nullif(_p->>'min_qty','')::numeric,
      coalesce((_p->>'active')::boolean,true),auth.uid(),_spot) RETURNING id INTO _id;
  ELSE
    UPDATE alm_items SET code=nullif(trim(_p->>'code'),''),name=trim(_p->>'name'),unit=coalesce(nullif(upper(trim(_p->>'unit')),''),'UN'),category=nullif(trim(_p->>'category'),''),
      kind=_kind,is_epi=_kind='epi',ca_number=nullif(trim(_p->>'ca_number'),''),ca_valid_until=nullif(_p->>'ca_valid_until','')::date,
      replace_days=nullif(_p->>'replace_days','')::int,min_qty=nullif(_p->>'min_qty','')::numeric,active=coalesce((_p->>'active')::boolean,true),
      cd_spot=CASE WHEN _p ? 'cd_spot' THEN _spot ELSE cd_spot END,updated_at=now() WHERE id=_id;
  END IF;
  RETURN _id;
END $$;
