-- Notificações (pedido do usuário, 22/12/2026): o canal E-mail não será usado. Fica desligado para todos, deixa de entrar
-- na fila e sai das preferências. O aviso no aplicativo continua sempre; Push e WhatsApp seguem opcionais, então
-- a regra "pelo menos um canal além do app" deixa de existir.
ALTER TABLE public.notification_prefs DROP CONSTRAINT IF EXISTS notification_prefs_one_channel;
--> statement-breakpoint
ALTER TABLE public.notification_prefs ALTER COLUMN email_enabled SET DEFAULT false;
--> statement-breakpoint
UPDATE public.notification_prefs SET email_enabled = false, updated_at = now() WHERE email_enabled;
--> statement-breakpoint
UPDATE public.notification_deliveries SET status = 'skipped_no_config', error = 'Canal de e-mail desativado' WHERE channel = 'email' AND status = 'pending';
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.notifications_enqueue() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE p notification_prefs;
BEGIN
  SELECT * INTO p FROM notification_prefs WHERE user_id = NEW.user_id;
  IF p.user_id IS NULL THEN p.push_enabled := false; p.whatsapp_enabled := false; END IF;
  INSERT INTO notification_deliveries (notification_id, channel)
  SELECT NEW.id, ch FROM unnest(ARRAY[
    CASE WHEN p.push_enabled THEN 'push' END,
    CASE WHEN p.whatsapp_enabled THEN 'whatsapp' END]) ch
  WHERE ch IS NOT NULL
  ON CONFLICT (notification_id, channel) DO NOTHING;
  RETURN NEW;
END $function$;
