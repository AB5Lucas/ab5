-- Compras › Comprador › Cronograma, eventos (pedido do usuário, 22/12/2026): cada evento do calendário vira uma linha, para
-- mudar a data, escrever a orientação, escolher os participantes (obrigatório/opcional) e quando o lembrete é enviado,
-- como no Calendário do Outlook; também há eventos incluídos à mão (auto = false), que não somem ao programar de novo.
-- O lembrete vai pelas notificações do HUB (sino + e-mail/WhatsApp conforme a preferência de cada um), uma vez por evento:
-- remind_days dias antes da 1ª data, às remind_time (horário de Brasília). Mudou data ou lembrete, reminded_at zera.
CREATE TABLE IF NOT EXISTS public.purchase_schedule_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  kind text NOT NULL,
  label text NOT NULL CHECK (btrim(label) <> ''),
  dates date[] NOT NULL CHECK (cardinality(dates) > 0),
  due date,
  note text,
  guidance text,
  participants jsonb NOT NULL DEFAULT '[]'::jsonb,
  remind_days int CHECK (remind_days BETWEEN 0 AND 30),
  remind_time time NOT NULL DEFAULT '08:00',
  reminded_at timestamptz,
  auto boolean NOT NULL DEFAULT true,
  moved_from date[],
  created_by uuid DEFAULT auth.uid(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS purchase_schedule_events_month_idx ON public.purchase_schedule_events (month);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS purchase_schedule_events_pending_idx ON public.purchase_schedule_events ((dates[1])) WHERE reminded_at IS NULL AND remind_days IS NOT NULL;
--> statement-breakpoint
ALTER TABLE public.purchase_schedule_events ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY purchase_schedule_events_read ON public.purchase_schedule_events FOR SELECT TO authenticated USING (public.is_active_user());
--> statement-breakpoint
CREATE POLICY purchase_schedule_events_insert ON public.purchase_schedule_events FOR INSERT TO authenticated WITH CHECK (public.purchase_is_buyer());
--> statement-breakpoint
CREATE POLICY purchase_schedule_events_update ON public.purchase_schedule_events FOR UPDATE TO authenticated USING (public.purchase_is_buyer()) WITH CHECK (public.purchase_is_buyer());
--> statement-breakpoint
CREATE POLICY purchase_schedule_events_delete ON public.purchase_schedule_events FOR DELETE TO authenticated USING (public.purchase_is_buyer());
--> statement-breakpoint
REVOKE ALL ON public.purchase_schedule_events FROM anon;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_schedule_events TO authenticated;
--> statement-breakpoint
-- Lembrete enviado volta a valer quando a data ou o lembrete mudam.
CREATE OR REPLACE FUNCTION public.purchase_schedule_events_touch() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  IF TG_OP = 'UPDATE' AND (NEW.dates IS DISTINCT FROM OLD.dates OR NEW.remind_days IS DISTINCT FROM OLD.remind_days
      OR NEW.remind_time IS DISTINCT FROM OLD.remind_time) THEN
    NEW.reminded_at := NULL;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_purchase_schedule_events_touch ON public.purchase_schedule_events;
--> statement-breakpoint
CREATE TRIGGER trg_purchase_schedule_events_touch BEFORE INSERT OR UPDATE ON public.purchase_schedule_events
  FOR EACH ROW EXECUTE FUNCTION public.purchase_schedule_events_touch();
--> statement-breakpoint
-- Envia os lembretes vencidos (job a cada 15 min). Evento já passado não manda mais nada.
CREATE OR REPLACE FUNCTION public.purchase_schedule_remind() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e purchase_schedule_events; p jsonb; _n int := 0; _when text;
BEGIN
  FOR e IN SELECT * FROM purchase_schedule_events
    WHERE reminded_at IS NULL AND remind_days IS NOT NULL AND jsonb_array_length(participants) > 0
      AND (dates[1] - remind_days + remind_time) AT TIME ZONE 'America/Sao_Paulo' <= now()
      AND (SELECT max(d) FROM unnest(dates) d) >= (now() AT TIME ZONE 'America/Sao_Paulo')::date
    FOR UPDATE SKIP LOCKED
  LOOP
    SELECT string_agg(to_char(d, 'DD/MM'), ', ' ORDER BY d) INTO _when FROM unnest(e.dates) d;
    FOR p IN SELECT * FROM jsonb_array_elements(e.participants) LOOP
      IF public.notify_user(nullif(p->>'user_id', '')::uuid, 'compras', 'cronograma', 'Cronograma de compras: ' || e.label,
          concat_ws(E'\n\n', 'Data: ' || _when, nullif(btrim(coalesce(e.guidance, '')), '')),
          '/compras/comprador#cronograma', e.label, 'purchase_schedule_event', e.id,
          'pse:' || e.id || ':' || e.dates::text || ':' || e.remind_days || ':' || e.remind_time || ':' || (p->>'user_id')) IS NOT NULL THEN
        _n := _n + 1;
      END IF;
    END LOOP;
    UPDATE purchase_schedule_events SET reminded_at = now() WHERE id = e.id;
  END LOOP;
  RETURN _n;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.purchase_schedule_remind() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
-- Os eventos já programados (janeiro/2027) passam para a tabela nova; as solicitações ganham a orientação padrão.
INSERT INTO public.purchase_schedule_events (month, kind, label, dates, due, note, guidance, created_by)
SELECT s.month, ev->>'kind', ev->>'label', ARRAY(SELECT jsonb_array_elements_text(ev->'dates'))::date[], nullif(ev->>'due', '')::date, ev->>'note',
  CASE WHEN ev->>'kind' IN ('ferramentas', 'consumo', 'papelaria') THEN E'Este é um lembrete para o envio da Solicitação de Compras, conforme o cronograma estabelecido.\n\nPor gentileza, verifique se todas as informações estão completas e envie dentro do prazo.' END,
  s.updated_by
FROM public.purchase_schedules s CROSS JOIN LATERAL jsonb_array_elements(s.events) ev
WHERE NOT EXISTS (SELECT 1 FROM public.purchase_schedule_events x WHERE x.month = s.month);
--> statement-breakpoint
SELECT cron.schedule('purchase-schedule-reminders', '*/15 * * * *', 'SELECT public.purchase_schedule_remind()');
