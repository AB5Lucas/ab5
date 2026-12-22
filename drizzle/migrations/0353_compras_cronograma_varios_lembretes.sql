-- Compras › Cronograma (pedido do usuário, 22/12/2026): mais de um lembrete por evento, como no Outlook.
-- reminders = [{days, time}] (dias antes da 1ª data, horário de Brasília); reminders_sent guarda a chave de cada lembrete
-- já enviado (dias|hora|datas): mudar a data ou o lembrete gera chave nova e ele volta a valer. Os lembretes atuais
-- (remind_days/remind_time) passam para a lista; as colunas antigas ficam sem uso.
ALTER TABLE public.purchase_schedule_events ADD COLUMN IF NOT EXISTS reminders jsonb NOT NULL DEFAULT '[]'::jsonb;
--> statement-breakpoint
ALTER TABLE public.purchase_schedule_events ADD COLUMN IF NOT EXISTS reminders_sent text[] NOT NULL DEFAULT '{}';
--> statement-breakpoint
UPDATE public.purchase_schedule_events
SET reminders = jsonb_build_array(jsonb_build_object('days', remind_days, 'time', to_char(remind_time, 'HH24:MI')))
WHERE remind_days IS NOT NULL AND reminders = '[]'::jsonb;
--> statement-breakpoint
DROP INDEX IF EXISTS public.purchase_schedule_events_pending_idx;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.purchase_schedule_events_touch() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;
--> statement-breakpoint
-- Envia os lembretes vencidos (job a cada 15 min): cada lembrete da lista uma vez; evento já passado não manda mais nada.
CREATE OR REPLACE FUNCTION public.purchase_schedule_remind() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e purchase_schedule_events; r jsonb; p jsonb; _n int := 0; _when text; _key text; _first date; _days int; _time time;
BEGIN
  FOR e IN SELECT * FROM purchase_schedule_events
    WHERE jsonb_array_length(reminders) > 0 AND jsonb_array_length(participants) > 0
      AND (SELECT max(d) FROM unnest(dates) d) >= (now() AT TIME ZONE 'America/Sao_Paulo')::date
    FOR UPDATE SKIP LOCKED
  LOOP
    SELECT min(d), string_agg(to_char(d, 'DD/MM'), ', ' ORDER BY d) INTO _first, _when FROM unnest(e.dates) d;
    FOR r IN SELECT * FROM jsonb_array_elements(e.reminders) LOOP
      _days := coalesce(nullif(r->>'days', '')::int, 0);
      _time := coalesce(nullif(r->>'time', '')::time, '08:00');
      _key := _days || '|' || to_char(_time, 'HH24:MI') || '|' || e.dates::text;
      CONTINUE WHEN _key = ANY (e.reminders_sent) OR ((_first - _days) + _time) AT TIME ZONE 'America/Sao_Paulo' > now();
      FOR p IN SELECT * FROM jsonb_array_elements(e.participants) LOOP
        IF public.notify_user(nullif(p->>'user_id', '')::uuid, 'compras', 'cronograma', 'Cronograma de compras: ' || e.label,
            concat_ws(E'\n\n', 'Data: ' || _when, nullif(btrim(coalesce(e.guidance, '')), '')),
            '/compras/comprador#cronograma', e.label, 'purchase_schedule_event', e.id,
            'pse:' || e.id || ':' || _key || ':' || (p->>'user_id')) IS NOT NULL THEN
          _n := _n + 1;
        END IF;
      END LOOP;
      UPDATE purchase_schedule_events SET reminders_sent = array_append(reminders_sent, _key), reminded_at = now() WHERE id = e.id;
      e.reminders_sent := array_append(e.reminders_sent, _key);
    END LOOP;
  END LOOP;
  RETURN _n;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.purchase_schedule_remind() FROM PUBLIC, anon, authenticated;
