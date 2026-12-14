-- Compras: permissão individual "@compra-direta" (Acessos › Outras permissões). Quem a tem marca o item COMPRADO a
-- partir de qualquer status (sem esperar o APROVADO da aprovação de compras) e lança o pedido de compras. Pedido do
-- usuário (14/12/2026): liberar para a Vitoria Quaresma Amazio (Compras). A regra fica na tela; purchase_item_set já
-- aceita qualquer status vindo de quem tem acesso ao Comprador.
INSERT INTO public.user_page_access (user_id, path, allowed, updated_at)
VALUES ('67320c26-b727-4e5e-ba29-8de8d012338e', '@compra-direta', true, now())
ON CONFLICT (user_id, path) DO UPDATE SET allowed = true, updated_at = now();
