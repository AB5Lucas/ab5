-- Histórico do colaborador: alterações importadas das Fichas de Registro (FR) do RH (09/12/2026, pedido do usuário).
-- O cargo da ficha nem sempre existe no cadastro de funções: guarda também o nome como está na ficha.
-- source = 'sistema' (gatilho do cadastro) ou 'ficha' (importado da FR); note = motivo/observação.
ALTER TABLE public.collaborator_changes ADD COLUMN IF NOT EXISTS old_position_label text;
ALTER TABLE public.collaborator_changes ADD COLUMN IF NOT EXISTS new_position_label text;
ALTER TABLE public.collaborator_changes ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'sistema';
ALTER TABLE public.collaborator_changes ADD COLUMN IF NOT EXISTS note text;
ALTER TABLE public.collaborator_changes DROP CONSTRAINT IF EXISTS collaborator_changes_source_check;
ALTER TABLE public.collaborator_changes ADD CONSTRAINT collaborator_changes_source_check CHECK (source IN ('sistema','ficha'));
