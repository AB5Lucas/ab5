-- Compras › Cronograma (pedido do usuário, 22/12/2026): cada resposta à faixa do evento avisa quem criou o evento
-- (a compradora que montou o cronograma), pelo canal dela e sempre também pelo WhatsApp.
CREATE OR REPLACE FUNCTION public.purchase_schedule_response_notify() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e purchase_schedule_events; _who text; _sc text; _id uuid; _ans text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.answer IS NOT DISTINCT FROM OLD.answer AND NEW.sc_id IS NOT DISTINCT FROM OLD.sc_id THEN RETURN NEW; END IF;
  SELECT * INTO e FROM purchase_schedule_events WHERE id = NEW.event_id;
  IF e.created_by IS NULL THEN RETURN NEW; END IF;
  SELECT coalesce(nullif(full_name, ''), email, 'Participante') INTO _who FROM users_profiles WHERE id = NEW.user_id;
  SELECT number INTO _sc FROM purchase_requests WHERE id = NEW.sc_id;
  _ans := CASE NEW.answer WHEN 'sim' THEN 'Sim ✅' WHEN 'nao' THEN 'Não ❌' WHEN 'concluido' THEN 'Concluído ✅'
    WHEN 'andamento' THEN 'Em andamento ⏳' WHEN 'nao_iniciado' THEN 'Não iniciado ❌' ELSE 'Ciente ✅' END;
  _id := public.notify_user(e.created_by, 'compras', 'cronograma_resposta', 'Resposta no cronograma: ' || e.label,
    _who || ' respondeu ' || _ans || CASE WHEN cardinality(e.dates) > 1 THEN ' (dia ' || to_char(NEW.day, 'DD/MM') || ')' ELSE '' END
      || CASE WHEN _sc IS NOT NULL THEN ' e abriu a ' || _sc ELSE '' END || '.',
    '/compras/comprador#cronograma', e.label, 'purchase_schedule_event', e.id,
    'psr:' || NEW.id || ':' || NEW.answer || ':' || coalesce(NEW.sc_id::text, ''));
  IF _id IS NOT NULL THEN
    INSERT INTO notification_deliveries (notification_id, channel) VALUES (_id, 'whatsapp')
    ON CONFLICT (notification_id, channel) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.purchase_schedule_response_notify() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
DROP TRIGGER IF EXISTS purchase_schedule_response_notify ON public.purchase_schedule_responses;
--> statement-breakpoint
CREATE TRIGGER purchase_schedule_response_notify AFTER INSERT OR UPDATE ON public.purchase_schedule_responses
  FOR EACH ROW EXECUTE FUNCTION public.purchase_schedule_response_notify();
