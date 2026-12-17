-- 17/12/2026 (pedido do usuário): campo "Responsável comercial" no cadastro do cliente.
-- As opções da tela são as pessoas escaladas no cliente COMERCIAL na Programação do dia.
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS commercial_responsible_id uuid REFERENCES public.collaborators(id) ON DELETE SET NULL;
