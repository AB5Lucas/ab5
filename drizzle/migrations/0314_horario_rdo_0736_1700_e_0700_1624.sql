-- Horário dos RDOs a partir de 16/12/2026 (pedido do usuário), igual de segunda a domingo (escala 5x2):
--   INDUSTRIA, PATIO e CRISTÁLIA ITA: 07:00 às 16:24
--   demais clientes (serviços, ADM, COMERCIAL): 07:36 às 17:00
-- O turno da noite do RDO (21:30 às 05:30) não muda.
UPDATE public.works w
   SET entry_time = '07:00', exit_time = '16:24', exit_time_weekend = '16:24'
  FROM public.clients c
 WHERE c.id = w.client_id AND upper(c.name) IN ('INDUSTRIA', 'PATIO', 'CRISTÁLIA ITA');

UPDATE public.works w
   SET entry_time = '07:36', exit_time = '17:00', exit_time_weekend = '17:00'
 WHERE NOT EXISTS (SELECT 1 FROM public.clients c
                    WHERE c.id = w.client_id AND upper(c.name) IN ('INDUSTRIA', 'PATIO', 'CRISTÁLIA ITA'));

ALTER TABLE public.works ALTER COLUMN entry_time SET DEFAULT '07:36';
ALTER TABLE public.works ALTER COLUMN exit_time SET DEFAULT '17:00';
ALTER TABLE public.works ALTER COLUMN exit_time_weekend SET DEFAULT '17:00';

-- Serviço novo de INDUSTRIA, PATIO ou CRISTÁLIA ITA criado com o horário padrão recebe 07:00 às 16:24.
CREATE OR REPLACE FUNCTION public.works_default_hours_by_client()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.client_id IS NOT NULL
     AND coalesce(NEW.entry_time, '07:36') = '07:36' AND coalesce(NEW.exit_time, '17:00') = '17:00'
     AND coalesce(NEW.exit_time_weekend, '17:00') = '17:00'
     AND EXISTS (SELECT 1 FROM clients c WHERE c.id = NEW.client_id AND upper(c.name) IN ('INDUSTRIA', 'PATIO', 'CRISTÁLIA ITA')) THEN
    NEW.entry_time := '07:00'; NEW.exit_time := '16:24'; NEW.exit_time_weekend := '16:24';
  END IF;
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS trg_works_default_hours_by_client ON public.works;
CREATE TRIGGER trg_works_default_hours_by_client BEFORE INSERT ON public.works
  FOR EACH ROW EXECUTE FUNCTION public.works_default_hours_by_client();

-- RDOs de hoje em diante ainda em rascunho, turno do dia e com o horário antigo sem edição: horário novo do serviço.
UPDATE public.rdo_workforce rw
   SET entry_time = w.entry_time,
       exit_time = CASE WHEN extract(dow FROM r.report_date) IN (0, 5, 6) THEN w.exit_time_weekend ELSE w.exit_time END,
       created_at = now()
  FROM public.rdos r JOIN public.works w ON w.id = r.work_id
 WHERE r.id = rw.rdo_id AND r.report_date >= DATE '2026-12-16' AND r.status = 'draft' AND coalesce(r.shift, 'day') = 'day'
   AND rw.entry_time = '07:00' AND rw.exit_time IN ('17:00', '16:00')
   AND rw.updated_at <= rw.created_at + interval '5 seconds';
