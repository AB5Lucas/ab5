-- Almoxarifado: saldo dos EPIs copiado todo dia do Valida EPI (o Valida manda no saldo). Regras em src/lib/valida-epi.ts.
-- valida_cc = nome do centro de custo no Valida (sem departamento). Almoxarifado sem valida_cc fica de fora.
ALTER TABLE public.alm_warehouses ADD COLUMN IF NOT EXISTS valida_cc text;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS alm_warehouses_valida_cc_key ON public.alm_warehouses(valida_cc);
--> statement-breakpoint
UPDATE public.alm_warehouses SET valida_cc = CASE name WHEN 'CD' THEN 'INDUSTRIA' WHEN 'MARS MM' THEN 'MARS' WHEN 'SUZANO' THEN 'SUZANO' WHEN 'TRÊS CORAÇÕES' THEN 'TRÊS CORAÇÕES' END
WHERE name IN ('CD','MARS MM','SUZANO','TRÊS CORAÇÕES');
--> statement-breakpoint
-- Última movimentação do Valida já lançada, por almoxarifado e item. Sem linha = item ainda não ligado (entra pelo saldo).
CREATE TABLE public.alm_valida_state (
  warehouse_id uuid NOT NULL REFERENCES public.alm_warehouses(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.alm_items(id) ON DELETE CASCADE,
  last_id bigint NOT NULL,
  valida_qty numeric NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (warehouse_id, item_id)
);
--> statement-breakpoint
CREATE TABLE public.alm_valida_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  at timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL,
  ok boolean NOT NULL,
  max_id bigint,
  message text,
  details jsonb NOT NULL DEFAULT '{}'
);
--> statement-breakpoint
CREATE INDEX alm_valida_runs_at_idx ON public.alm_valida_runs(at DESC);
--> statement-breakpoint
ALTER TABLE public.alm_valida_state ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.alm_valida_runs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.alm_valida_state, public.alm_valida_runs FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.alm_valida_state, public.alm_valida_runs TO authenticated;
--> statement-breakpoint
GRANT ALL ON public.alm_valida_state, public.alm_valida_runs TO service_role;
--> statement-breakpoint
CREATE POLICY alm_valida_state_read ON public.alm_valida_state FOR SELECT TO authenticated USING (public.alm_stock_reader());
--> statement-breakpoint
CREATE POLICY alm_valida_runs_read ON public.alm_valida_runs FOR SELECT TO authenticated USING (public.alm_stock_reader());
--> statement-breakpoint
-- _movs [{id,cc,code,op,qty,reason,inv,note}] e _bal [{cc,code,name,qty}] lidos no mesmo instante; _max = maior id lido.
-- Item novo na ligação: assume o saldo do Valida. Depois: lança cada movimentação nova (inventário = saldo novo, não soma) e,
-- no fim, confere com o saldo do Valida e lança a diferença. O HUB não guarda negativo: saldo negativo no Valida vira zero.
CREATE FUNCTION public.alm_valida_apply(_movs jsonb, _bal jsonb, _max bigint, _kind text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _b record; _m record; _last bigint; _q numeric; _t numeric; _d numeric; _new int := 0; _mv int := 0; _fix int := 0; _n int := 0;
  _neg jsonb := '[]'; _diff jsonb := '[]'; _missing jsonb; _res jsonb;
BEGIN
  IF _max IS NULL OR _max <= 0 THEN RAISE EXCEPTION 'Sem número de movimentação do Valida'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('alm_valida_apply'));
  IF EXISTS (SELECT 1 FROM alm_valida_runs WHERE ok AND max_id > _max) THEN RAISE EXCEPTION 'Leitura mais antiga que a última já aplicada'; END IF;
  FOR _b IN SELECT w.id wh, w.name wh_name, i.id item, i.code, i.name, x.cc, x.qty
      FROM jsonb_to_recordset(_bal) x(cc text, code text, qty numeric)
      JOIN alm_warehouses w ON w.valida_cc = x.cc AND w.active JOIN alm_items i ON i.code = x.code ORDER BY w.name, i.code LOOP
    _n := _n + 1; _t := greatest(_b.qty, 0);
    IF _b.qty < 0 THEN _neg := _neg || jsonb_build_object('almoxarifado',_b.wh_name,'codigo',_b.code,'item',_b.name,'saldo',_b.qty); END IF;
    SELECT last_id INTO _last FROM alm_valida_state WHERE warehouse_id=_b.wh AND item_id=_b.item;
    IF NOT FOUND THEN
      _last := NULL; _new := _new + 1;
    ELSE
      FOR _m IN SELECT * FROM jsonb_to_recordset(_movs) m(id bigint, cc text, code text, op int, qty numeric, reason text, inv boolean, note text)
          WHERE m.cc=_b.cc AND m.code=_b.code AND m.id > _last ORDER BY m.id LOOP
        SELECT coalesce((SELECT qty FROM alm_stock WHERE warehouse_id=_b.wh AND item_id=_b.item),0) INTO _q;
        _d := CASE WHEN _m.inv THEN _m.qty - _q WHEN _m.op=1 THEN _m.qty ELSE -_m.qty END;
        _d := greatest(_d, -_q);
        CONTINUE WHEN _d = 0;
        PERFORM public.alm_stock_apply(_b.wh,_b.item,_d,null,jsonb_build_object('origin','valida','doc','Valida '||_m.id,'notes',_m.note,'kind',
          CASE WHEN _m.inv OR _m.reason='AJUSTE DE ESTOQUE' THEN 'ajuste'
            WHEN _m.reason='TRANSFERÊNCIA ENTRE ESTOQUE' THEN CASE WHEN _d>0 THEN 'transf_entrada' ELSE 'transf_saida' END
            WHEN _d>0 THEN 'entrada' ELSE 'saida' END));
        _mv := _mv + 1;
      END LOOP;
    END IF;
    SELECT coalesce((SELECT qty FROM alm_stock WHERE warehouse_id=_b.wh AND item_id=_b.item),0) INTO _q;
    IF _q <> _t THEN
      PERFORM public.alm_stock_apply(_b.wh,_b.item,_t-_q,null,jsonb_build_object('kind','ajuste','origin','valida',
        'notes',CASE WHEN _last IS NULL THEN 'Saldo do Valida EPI (início da ligação)' ELSE 'Conferência com o saldo do Valida EPI' END));
      IF _last IS NOT NULL THEN
        _fix := _fix + 1; _diff := _diff || jsonb_build_object('almoxarifado',_b.wh_name,'codigo',_b.code,'item',_b.name,'hub',_q,'valida',_b.qty);
      END IF;
    END IF;
    INSERT INTO alm_valida_state(warehouse_id,item_id,last_id,valida_qty) VALUES (_b.wh,_b.item,_max,_b.qty)
      ON CONFLICT (warehouse_id,item_id) DO UPDATE SET last_id=excluded.last_id, valida_qty=excluded.valida_qty, updated_at=now();
  END LOOP;
  SELECT coalesce(jsonb_agg(jsonb_build_object('codigo',code,'item',name) ORDER BY code),'[]') INTO _missing FROM (
    SELECT x.code, max(x.name) AS name FROM jsonb_to_recordset(_bal) x(cc text, code text, name text, qty numeric)
    WHERE EXISTS (SELECT 1 FROM alm_warehouses w WHERE w.valida_cc=x.cc AND w.active) AND NOT EXISTS (SELECT 1 FROM alm_items i WHERE i.code=x.code) GROUP BY x.code) z;
  _res := jsonb_build_object('conferidos',_n,'ligados',_new,'movimentacoes',_mv,'ajustes',_fix,'negativos',_neg,'diferencas',_diff,'sem_cadastro',_missing);
  INSERT INTO alm_valida_runs(kind,ok,max_id,details) VALUES (_kind,true,_max,_res);
  RETURN _res;
END $function$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.alm_valida_apply(jsonb,jsonb,bigint,text) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.alm_valida_apply(jsonb,jsonb,bigint,text) TO service_role;
--> statement-breakpoint
-- 08:00 de Brasília, com novas tentativas às 08:15, 08:30 e 08:45 (a rotina não repete depois que deu certo no dia).
SELECT cron.schedule('alm-valida-epi', '0,15,30,45 11 * * *', replace(command, '"daily"', '"valida"'))
FROM cron.job WHERE jobname = 'billing-excel-daily' AND command LIKE '%"daily"%';
