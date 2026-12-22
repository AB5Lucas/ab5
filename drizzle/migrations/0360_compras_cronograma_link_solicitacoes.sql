-- Compras › Cronograma (pedido do usuário, 22/12/2026): o cronograma também aparece, só para ver e filtrar, na aba
-- Solicitações. Os lembretes aos participantes passam a abrir /compras/solicitacoes#cronograma (quem não é comprador
-- não acessa a aba Comprador). O aviso de resposta para quem criou o evento continua indo para a aba Comprador.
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
            '/compras/solicitacoes#cronograma', e.label, 'purchase_schedule_event', e.id,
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
