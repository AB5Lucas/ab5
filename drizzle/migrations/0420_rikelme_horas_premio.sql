-- 30/12: libera para o Rikelme (rikelme@ab5.com.br) a aba Horas Prêmio em Premiações (marcação @horas-premio). Pedido do usuário.
INSERT INTO public.user_page_access (user_id, path, allowed)
VALUES ('b44ced6c-ba3a-4d25-804a-cdf2b0b91bf0', '@horas-premio', true)
ON CONFLICT (user_id, path) DO UPDATE SET allowed = true, updated_at = now();
