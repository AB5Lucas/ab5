-- 19/12/2026 (pedido do usuário): o serviço "LIMPEZA DO CICLONE DE SECADOR L2", criado à mão, é o Nº Orç. 26/713 da
-- planilha MARS ("LIMPEZA DO SECADOR L2 E CICLONE DO SECADOR L2", hoje só na aba SALDO). Com o Nº Orç. gravado, a saída
-- de saldo e a linha das ordens ligam a este serviço.
UPDATE public.works
   SET quote_number = '26/713'
 WHERE id = '3d4eccbe-7dff-47a2-b5d6-bd4b38d0e483'
   AND coalesce(trim(quote_number), '') = '';
