-- Avisos (notify_user, mesmos canais do HUB/WhatsApp) para:
-- 1) nova solicitação de contratação → Larissa (RH), com link para a aba Contratações já com a solicitação aberta;
-- 2) solicitação de andaime aberta, atualizada ou mudando de etapa → quem precisa agir na etapa (coordenador, pátio ou solicitante),
--    com link para a visualização da solicitação.
CREATE OR REPLACE FUNCTION public.hiring_request_notify_rh() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _u uuid; _c text; _w text;
BEGIN
  SELECT id INTO _u FROM users_profiles WHERE active AND lower(email) = 'rh2@ab5.com.br' LIMIT 1;
  IF _u IS NULL THEN SELECT id INTO _u FROM users_profiles WHERE active AND full_name ILIKE 'larissa fischer%' LIMIT 1; END IF;
  IF _u IS NULL THEN RETURN NEW; END IF;
  SELECT name INTO _c FROM clients WHERE id = NEW.client_id;
  SELECT name INTO _w FROM works WHERE id = NEW.work_id;
  PERFORM public.notify_user(_u, 'contratacoes', 'contratacao_nova',
    'Nova solicitação de contratação #' || lpad(NEW.number::text, 6, '0'),
    coalesce(NEW.requester_name, 'Solicitante') || ' · ' || NEW.position_name || ' × ' || NEW.quantity || ' · ' || coalesce(_c, '') ||
      CASE WHEN _w IS NOT NULL THEN ' / ' || _w ELSE '' END || ' · prioridade ' || NEW.priority,
    '/demandas/contratacoes?n=' || NEW.number, '#' || lpad(NEW.number::text, 6, '0'), 'hiring_request', NEW.id,
    'hiring_nova:' || NEW.id || ':' || _u);
  RETURN NEW;
END $$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_hiring_request_notify_rh ON public.hiring_requests;
--> statement-breakpoint
CREATE TRIGGER trg_hiring_request_notify_rh AFTER INSERT ON public.hiring_requests
  FOR EACH ROW EXECUTE FUNCTION public.hiring_request_notify_rh();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.andam_request_notify() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _role text; _label text; _title text; _c text; _w text; _who text; _u uuid; _n int := 0;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.flow_stage = OLD.flow_stage AND NEW.notes IS NOT DISTINCT FROM OLD.notes
     AND NEW.needed_date IS NOT DISTINCT FROM OLD.needed_date AND NEW.priority = OLD.priority
     AND NEW.work_id IS NOT DISTINCT FROM OLD.work_id AND NEW.client_id = OLD.client_id THEN RETURN NEW; END IF;
  _role := CASE NEW.flow_stage
    WHEN 'aguardando_aprovacao' THEN 'coordenador' WHEN 'aguardando_aprovacao_saida' THEN 'coordenador' WHEN 'aguardando_encerramento' THEN 'coordenador'
    WHEN 'em_separacao' THEN 'patio' WHEN 'aguardando_recebimento_patio' THEN 'patio'
    WHEN 'aguardando_recebimento_obra' THEN 'solicitante' WHEN 'em_obra' THEN 'solicitante' END;
  IF _role IS NULL THEN RETURN NEW; END IF;
  _label := CASE NEW.flow_stage
    WHEN 'aguardando_aprovacao' THEN 'aguarda aprovação da solicitação' WHEN 'em_separacao' THEN 'aguarda separação no pátio'
    WHEN 'aguardando_aprovacao_saida' THEN 'aguarda aprovação da saída' WHEN 'aguardando_recebimento_obra' THEN 'aguarda recebimento na obra'
    WHEN 'em_obra' THEN 'material em obra: gerar o retorno' WHEN 'aguardando_recebimento_patio' THEN 'aguarda recebimento no pátio'
    WHEN 'aguardando_encerramento' THEN 'aguarda encerramento' END;
  _title := CASE WHEN TG_OP = 'INSERT' THEN 'Nova solicitação de andaime nº ' || NEW.number || ': ' || _label
                 WHEN NEW.flow_stage <> OLD.flow_stage THEN 'Solicitação de andaime nº ' || NEW.number || ' ' || _label
                 ELSE 'Solicitação de andaime nº ' || NEW.number || ' atualizada: ' || _label END;
  SELECT name INTO _c FROM clients WHERE id = NEW.client_id;
  SELECT name INTO _w FROM works WHERE id = NEW.work_id;
  SELECT full_name INTO _who FROM users_profiles WHERE id = NEW.user_id;
  FOR _u IN SELECT DISTINCT x FROM (
      SELECT user_id x FROM andam_flow_roles WHERE key = _role AND _role <> 'solicitante'
      UNION ALL SELECT NEW.user_id WHERE _role = 'solicitante') t WHERE x IS NOT NULL
  LOOP
    PERFORM public.notify_user(_u, 'andaimes', 'andaime_' || CASE WHEN TG_OP = 'INSERT' THEN 'nova' ELSE 'etapa' END, _title,
      coalesce(_c, '') || ' · ' || coalesce(_w, 'Canteiro') || ' · solicitante ' || coalesce(_who, '—') || ' · prioridade ' || NEW.priority ||
        CASE WHEN NEW.needed_date IS NOT NULL THEN ' · necessária em ' || to_char(NEW.needed_date, 'DD/MM') ELSE '' END,
      '/andaimes/solicitacoes?open=' || NEW.id, 'Andaime nº ' || NEW.number, 'andam_request', NEW.id,
      'andam:' || NEW.id || ':' || NEW.flow_stage || ':' || _u || ':' || extract(epoch FROM clock_timestamp())::bigint);
    _n := _n + 1;
  END LOOP;
  RETURN NEW;
END $$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_andam_request_notify ON public.andam_requests;
--> statement-breakpoint
CREATE TRIGGER trg_andam_request_notify AFTER INSERT OR UPDATE OF flow_stage, notes, needed_date, priority, work_id, client_id ON public.andam_requests
  FOR EACH ROW EXECUTE FUNCTION public.andam_request_notify();
