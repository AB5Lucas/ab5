-- Frota › Abastecimento › Item Conta: o Rateio vira texto livre e o "Cliente no sistema" passa a ser escolhido
-- numa lista (client_id). Linhas existentes ganham o cliente cujo nome é igual ao rateio (sem acento, espaço ou pontuação).
ALTER TABLE public.fleet_item_accounts ADD COLUMN IF NOT EXISTS client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL;
UPDATE public.fleet_item_accounts a SET client_id = c.id
FROM public.clients c
WHERE a.client_id IS NULL AND a.description IS NOT NULL
  AND regexp_replace(upper(translate(c.name, 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç', 'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc')), '[^A-Z0-9]', '', 'g')
    = regexp_replace(upper(translate(a.description, 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç', 'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc')), '[^A-Z0-9]', '', 'g');
