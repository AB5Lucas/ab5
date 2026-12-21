-- Funções conforme as Fichas de Registro (FR) e a folha (planilha Valor Hora 210h), conferidas em 21/12/2026 a pedido do usuário.
-- Cria as funções que faltavam e acerta o cargo de 14 colaboradores, com a data da FR em position_since
-- (o gatilho grava a alteração no histórico com essa data). Onde a FR já tinha a alteração importada (source 'ficha'),
-- mantém só a linha da ficha e completa a função nova nela.
INSERT INTO public.positions (name)
SELECT v.name FROM (VALUES ('Recebedor N1'), ('Operador de Banho N1'), ('Assistente Administrativo N1')) v(name)
WHERE NOT EXISTS (SELECT 1 FROM public.positions p WHERE p.name = v.name);

CREATE TEMP TABLE _fx (id uuid, pos text, since date, note text) ON COMMIT DROP;
INSERT INTO _fx VALUES
  ('6d357212-2641-43e9-93d5-29f9384de346', 'Recebedor N1', '2026-10-01', 'Conforme FR ATUALIZADA.pdf'),
  ('8107f934-9f18-48b3-ab10-ec20e82216d0', 'Oficial de Manutenção Civil N1', '2026-09-01', 'Conforme FR ATUALIZADA (cargo sem nível na ficha; N1 pelo valor)'),
  ('64dc5d26-c344-4e5c-a6ba-766572a7ac54', 'Oficial de Manutenção Civil N1', '2026-10-01', 'Conforme FR ATUALIZADA (cargo sem nível na ficha; N1 pelo valor)'),
  ('9fadd3bc-39d5-4901-bba3-e758d3cdc61a', 'Operador de Banho N1', '2026-10-01', 'Conforme FR ATUALIZADA.pdf'),
  ('00ad902e-c73b-4096-86c5-53ddc5282b5c', 'Ajudante N2', '2026-10-01', 'Conforme FR ATUALIZADA.pdf'),
  ('a8b46c0d-24f5-4e6d-8015-0dd47aba13c6', 'Assistente Administrativo N1', '2026-12-01', 'Conforme FR - ATUALIZADA.pdf'),
  ('924579d0-b047-427e-828c-d7d17b5b084c', 'Pedreiro N4', '2026-09-01', 'Conforme FR ATUALIZADA'),
  ('be674ddd-1558-4a5f-970d-b39617f2dc90', 'Lider de Montagem de Andaime N1', '2026-09-01', 'Conforme FR ATUALIZADA (cargo sem nível na ficha; N1 pelo valor)'),
  ('74ef45dc-f69d-4816-adba-57a111b3e6e1', 'Lider de Montagem de Andaime N1', '2026-09-01', 'Conforme FR ATUALIZADA (cargo sem nível na ficha; N1 pelo valor)'),
  ('a8711ebb-bb78-4142-94fd-449a7419ae32', 'Montador de Andaime N3', '2026-06-01', 'Conforme FR ATUALIZADA'),
  ('6eecf27e-558b-4933-9e9a-9bc101fe127b', 'Oficial de Manutenção Civil N4', '2026-11-01', 'FR: alteração salarial para o valor de N4 em 01/11/2026 (cargo sem nível na ficha)'),
  ('1eba4e0b-fa9e-4046-bed4-0de56f58260c', 'Caldeireiro N2', '2026-12-21', 'Pelo valor da folha (21,25 = N2); FR desatualizada, data a confirmar'),
  ('22d67da4-269a-4143-b994-9b2281a0ec1f', 'Montador de Andaime N3', '2026-12-21', 'Pelo valor da folha (14,70 = N3); FR desatualizada, data a confirmar'),
  ('5f7c83c9-a0ed-411f-8114-7465cd4c9924', 'Oficial de Manutenção Civil N4', '2026-12-21', 'Pelo valor da folha (16,53 = N4); CTPS de 03/11 ainda N3, data a confirmar');

UPDATE public.collaborators c SET position_id = p.id, position_since = f.since, updated_at = now()
  FROM _fx f JOIN public.positions p ON p.name = f.pos
  WHERE c.id = f.id AND c.position_id IS DISTINCT FROM p.id;

-- Alteração já importada da ficha na mesma data: completa a função nova nela e tira a duplicada do gatilho.
UPDATE public.collaborator_changes fi SET new_position_id = s.new_position_id
  FROM public.collaborator_changes s, _fx f
  WHERE s.collaborator_id = f.id AND s.kind = 'funcao' AND s.source = 'sistema' AND s.created_at = now()
    AND fi.collaborator_id = f.id AND fi.kind = 'funcao' AND fi.source = 'ficha' AND fi.effective_date = s.effective_date
    AND fi.new_position_id IS NULL;
DELETE FROM public.collaborator_changes s USING _fx f
  WHERE s.collaborator_id = f.id AND s.kind = 'funcao' AND s.source = 'sistema' AND s.created_at = now()
    AND EXISTS (SELECT 1 FROM public.collaborator_changes fi WHERE fi.collaborator_id = f.id AND fi.kind = 'funcao'
                AND fi.source = 'ficha' AND fi.effective_date = s.effective_date);
UPDATE public.collaborator_changes s SET note = f.note
  FROM _fx f WHERE s.collaborator_id = f.id AND s.kind = 'funcao' AND s.source = 'sistema' AND s.created_at = now();
