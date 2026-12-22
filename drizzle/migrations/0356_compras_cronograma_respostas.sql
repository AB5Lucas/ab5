-- Compras › Cronograma (pedido do usuário, 22/12/2026): faixa de aviso na aba Solicitações no dia do evento, para cada
-- participante, e a resposta dele fica registrada no evento (os compradores veem todas; cada um vê as suas).
-- Envio de SC: sim / nao (uma resposta por evento; no Sim abre uma SC nova, gravada em sc_id).
-- Inventário e Comprar: concluido / andamento / nao_iniciado (uma por dia do evento). Sem categoria: ciente.
CREATE TABLE IF NOT EXISTS public.purchase_schedule_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.purchase_schedule_events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day date NOT NULL,
  answer text NOT NULL CHECK (answer IN ('sim', 'nao', 'concluido', 'andamento', 'nao_iniciado', 'ciente')),
  sc_id uuid REFERENCES public.purchase_requests(id) ON DELETE SET NULL,
  answered_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, user_id, day)
);
--> statement-breakpoint
ALTER TABLE public.purchase_schedule_responses ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS purchase_schedule_responses_select ON public.purchase_schedule_responses;
--> statement-breakpoint
CREATE POLICY purchase_schedule_responses_select ON public.purchase_schedule_responses FOR SELECT TO authenticated
  USING (public.is_active_user() AND (user_id = auth.uid() OR public.purchase_schedule_can_edit()));
--> statement-breakpoint
GRANT SELECT ON public.purchase_schedule_responses TO authenticated;
--> statement-breakpoint
-- Grava (ou troca) a resposta do participante para o dia; só quem está como participante do evento naquele dia.
CREATE OR REPLACE FUNCTION public.purchase_schedule_answer(_event uuid, _day date, _answer text, _sc uuid DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid;
BEGIN
  IF NOT public.is_active_user() THEN RAISE EXCEPTION 'Usuário inativo'; END IF;
  IF NOT EXISTS (SELECT 1 FROM purchase_schedule_events e WHERE e.id = _event AND _day = ANY (e.dates)
      AND e.participants @> jsonb_build_array(jsonb_build_object('user_id', auth.uid()::text))) THEN
    RAISE EXCEPTION 'Você não está como participante deste evento nesse dia';
  END IF;
  INSERT INTO purchase_schedule_responses (event_id, user_id, day, answer, sc_id)
  VALUES (_event, auth.uid(), _day, _answer, _sc)
  ON CONFLICT (event_id, user_id, day) DO UPDATE SET answer = EXCLUDED.answer, sc_id = coalesce(EXCLUDED.sc_id, purchase_schedule_responses.sc_id), answered_at = now()
  RETURNING id INTO _id;
  RETURN _id;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.purchase_schedule_answer(uuid, date, text, uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.purchase_schedule_answer(uuid, date, text, uuid) TO authenticated;
