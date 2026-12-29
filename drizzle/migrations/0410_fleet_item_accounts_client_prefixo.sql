-- Frota › Item Conta: linhas ainda sem "Cliente no sistema" ganham o cliente cujo prefixo de CC começa o centro de custo
-- (só quando um único cliente combina; ex.: PPO 1001001 → INDUSTRIA, ADM MARS 2004221 → MARS MM). Antes a tela só mostrava
-- esse palpite em cinza; agora fica gravado e editável, e a coluna mostra só o que está gravado.
UPDATE public.fleet_item_accounts a SET client_id = m.client_id, updated_at = now()
FROM (
  SELECT a2.id, min(c.id::text)::uuid AS client_id
  FROM public.fleet_item_accounts a2
  JOIN public.clients c ON coalesce(c.cc_prefix, '') <> '' AND a2.cc_code LIKE c.cc_prefix || '%'
  WHERE a2.client_id IS NULL
  GROUP BY a2.id
  HAVING count(*) = 1
) m
WHERE a.id = m.id AND a.client_id IS NULL;
