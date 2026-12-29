-- Entrega de EPI retirada do Almoxarifado (a entrega é feita no Valida): apaga as quatro tabelas, vazias, e o que só existia para elas.
-- Ficam: epi_can_operate() (Estoque e Itens), epi_sheets (Controles › Fichas de EPI) e a coluna alm_movements.epi_delivery_id (sempre nula, usada por alm_stock_apply).
DO $do$
DECLARE _d text := pg_get_functiondef('public.alm_item_delete(uuid)'::regprocedure);
  _x text := ' OR EXISTS (SELECT 1 FROM epi_delivery_items WHERE item_id=_id)';
BEGIN
  IF EXISTS (SELECT 1 FROM public.epi_consents) OR EXISTS (SELECT 1 FROM public.epi_deliveries) OR EXISTS (SELECT 1 FROM public.epi_delivery_items)
     OR EXISTS (SELECT 1 FROM public.epi_events) THEN RAISE EXCEPTION 'Há registros nas tabelas da Entrega de EPI: nada foi apagado'; END IF;
  IF position(_x IN _d) = 0 THEN RAISE EXCEPTION 'alm_item_delete mudou'; END IF;
  EXECUTE replace(_d, _x, '');
  ALTER TABLE public.alm_movements DROP CONSTRAINT alm_movements_epi_delivery_id_fkey;
  DROP FUNCTION public.epi_stock_out(uuid);
  DROP TABLE public.epi_events;
  DROP TABLE public.epi_delivery_items;
  DROP TABLE public.epi_deliveries;
  DROP TABLE public.epi_consents;
  DROP FUNCTION public.epi_guard();
  DROP SEQUENCE IF EXISTS public.epi_delivery_seq;
END $do$;
