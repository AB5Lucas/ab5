-- 29/12: libera para o Rikelme (rikelme@ab5.com.br) ver o valor hora dos colaboradores, só até o fim de hoje.
-- Pedido do usuário. A retirada sai numa migração própria no fim do dia.
INSERT INTO public.user_page_access (user_id, path, allowed)
VALUES ('b44ced6c-ba3a-4d25-804a-cdf2b0b91bf0', '@salario', true)
ON CONFLICT (user_id, path) DO UPDATE SET allowed = true, updated_at = now();
