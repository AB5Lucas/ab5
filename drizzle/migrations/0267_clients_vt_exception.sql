-- VT padrão do cliente (0134) passa a aceitar exceção (pedido do usuário em 09/12/2026: "SP Engenharia não deve receber
-- VT"). Antes o gatilho sempre forçava needs_transport_voucher = NOT needs_company_transport, e a 0266 não conseguiu
-- desligar o VT da SP ENGENHARIA. Agora:
--   com transporte da empresa: sem VT (como antes);
--   sem transporte da empresa: VT ligado ao criar o cliente ou ao desligar o transporte da empresa (como antes), mas
--   pode ser desligado à mão (Clientes › "Quem for escalado recebe VT?").
CREATE OR REPLACE FUNCTION public.clients_vt_from_transport()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF coalesce(NEW.needs_company_transport, false) THEN
    NEW.needs_transport_voucher := false;
  ELSIF TG_OP = 'INSERT' THEN
    NEW.needs_transport_voucher := coalesce(NEW.needs_transport_voucher, true);
  ELSIF coalesce(OLD.needs_company_transport, false) THEN
    -- Acabou de desligar o transporte da empresa: volta o padrão (VT).
    NEW.needs_transport_voucher := true;
  END IF;
  RETURN NEW;
END $function$;

UPDATE public.clients SET needs_transport_voucher = false WHERE name = 'SP ENGENHARIA';
