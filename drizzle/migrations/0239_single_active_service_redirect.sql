-- Cliente com um único serviço ATIVO (situação Ativo e na escala): toda MO escalada no cliente que ainda não foi
-- distribuída entra direto nesse serviço, para qualquer cliente. Antes (0085) contava works.active, que inclui
-- serviços já concluídos que continuam na escala (ex.: Tenneco tinha 4, só 1 em andamento), e só marcava
-- distribuída se a pessoa já estivesse no próprio serviço. Agora a alocação é levada para o serviço.
-- Pedido do usuário em 05/12/2026 ("Tenneco só tem um serviço ativo... isso serve para todos os clientes").
CREATE OR REPLACE FUNCTION public.auto_assign_single_service() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_client uuid; v_n int; v_only uuid;
BEGIN
  IF NEW.service_assigned OR NEW.work_id IS NULL THEN RETURN NEW; END IF;
  SELECT client_id INTO v_client FROM works WHERE id = NEW.work_id;
  IF v_client IS NULL THEN RETURN NEW; END IF;
  SELECT count(*), min(id::text)::uuid INTO v_n, v_only
    FROM works WHERE client_id = v_client AND active AND status = 'active';
  IF v_n = 1 THEN
    NEW.work_id := v_only;
    NEW.service_assigned := true;
  END IF;
  RETURN NEW;
END $$;

-- Dias já programados (de hoje em diante) que ficaram pendentes nesses clientes.
UPDATE public.daily_allocations a
   SET work_id = o.only_id, service_assigned = true
  FROM public.daily_schedules s, public.works w,
       (SELECT client_id, min(id::text)::uuid AS only_id FROM public.works
         WHERE active AND status = 'active' GROUP BY client_id HAVING count(*) = 1) o
 WHERE s.id = a.schedule_id AND w.id = a.work_id AND o.client_id = w.client_id
   AND NOT a.service_assigned
   AND s.schedule_date >= (now() AT TIME ZONE 'America/Sao_Paulo')::date;
