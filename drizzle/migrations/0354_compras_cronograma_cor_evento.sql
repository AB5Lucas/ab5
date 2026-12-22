-- Compras › Cronograma (pedido do usuário, 22/12/2026): cor escolhida para cada evento do calendário.
-- color = chave da paleta do HUB (azul, verde, amarelo, laranja, vermelho, rosa, roxo, cinza); vazio = cor padrão do tipo.
ALTER TABLE public.purchase_schedule_events ADD COLUMN IF NOT EXISTS color text
  CHECK (color IS NULL OR color IN ('azul', 'verde', 'amarelo', 'laranja', 'vermelho', 'rosa', 'roxo', 'cinza'));
