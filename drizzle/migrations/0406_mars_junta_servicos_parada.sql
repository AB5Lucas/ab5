-- MARS: junta os 15 serviços criados à mão e sem pedido (escala da parada de dez/2026) aos serviços da planilha
-- que têm pedido (pedido do usuário, 29/12/2026). Move a escala e a marcação de VT; os 15 ficam inativos.
-- Os rateios automáticos (work_entries dos 15) não são movidos: o reprocessamento de Compras refaz pelas horas.
-- Volta: backup_mars_parada_20261229_alloc / _vt / _works guardam o estado anterior.
CREATE TABLE IF NOT EXISTS backup_mars_parada_20261229_map (old_id uuid PRIMARY KEY, new_id uuid NOT NULL);
--> statement-breakpoint
ALTER TABLE backup_mars_parada_20261229_map ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
INSERT INTO backup_mars_parada_20261229_map (old_id, new_id) VALUES
  ('ce4c3b35-2516-4275-8b6b-733fdb4631c2', '6861f92c-bf87-4909-97cf-416537aed820'), -- TUBULAÇÃO AUTOCLAVE -> Troca da Tubulação de Água de Reuso das Autoclaves
  ('922accc2-15b9-4cc8-b527-f582b63bb0c1', '2303890c-883a-4c80-8e61-96da5d2b75cd'), -- BOSCH/MCZ -> Reparo de Frestas dos Silos MCZ 5 e 6
  ('a839da21-7833-4671-a0d7-2c2cc81f0590', '3d1520e5-76bb-4326-af69-64d18d4b8f4f'), -- MECÂNICOS NDA AZUL -> Instalação de Curvas Revestidas com Basalto
  ('1a8b18c3-53a6-4749-8a6b-e9c77367b003', '895a510a-819c-4853-8b10-a417a393cb65'), -- ALPISTA PTO/CONTRATO -> Contrato Sanitation
  ('3cb78198-f373-40f7-8fee-6cf8dfd54167', '97668631-cc4c-45ed-9ed8-d448c8b31b7f'), -- LIMPEZA CÂMARA FRIA - WET -> Limpeza Parada de Fábrica Dez-2026
  ('07a5a39c-32bc-4fd4-a983-9c432cc7bcbd', '97668631-cc4c-45ed-9ed8-d448c8b31b7f'), -- ALPINISTAS NDA AZUL
  ('338f8521-b2d2-46ff-aace-57dd6953cea2', '97668631-cc4c-45ed-9ed8-d448c8b31b7f'), -- OFICIAIS NDA AZUL
  ('73e93b80-58db-40ff-b5df-b09557105089', '97668631-cc4c-45ed-9ed8-d448c8b31b7f'), -- ALPINISTAS NDA VERMELHO/MT
  ('95ffd339-b652-42b9-ab83-816b83b5a3c2', '97668631-cc4c-45ed-9ed8-d448c8b31b7f'), -- ALPINISTAS C&T
  ('ad2c6bb3-bd19-4fa2-9d93-aac8d92418de', '97668631-cc4c-45ed-9ed8-d448c8b31b7f'), -- SECADOR L4
  ('e0b769a1-1fc4-4985-9e68-dd452958d16b', '97668631-cc4c-45ed-9ed8-d448c8b31b7f'), -- CICLOFILTRO TOMBADOR
  ('267bc365-b39c-4c1a-8124-803042a3ac34', '97668631-cc4c-45ed-9ed8-d448c8b31b7f'), -- ISOLAMENTO SALA DE LIQUIDOS
  ('90d40682-4f8f-4544-bfb0-ee2ae0cbb801', '97668631-cc4c-45ed-9ed8-d448c8b31b7f'), -- LIMPEZA FORNO DO WET
  ('f98f4290-784c-40c0-a7e1-24ae36396eaf', '97668631-cc4c-45ed-9ed8-d448c8b31b7f'), -- LIMPEZA AÉREA SALA DE LIQUIDOS
  ('c9aaa7fc-bd3b-4042-841d-a3140c7d01c3', '97668631-cc4c-45ed-9ed8-d448c8b31b7f')  -- TUBULAÇÃO DA EXTRUSOURA
ON CONFLICT (old_id) DO NOTHING;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS backup_mars_parada_20261229_alloc AS SELECT * FROM daily_allocations WHERE work_id IN (SELECT old_id FROM backup_mars_parada_20261229_map);
--> statement-breakpoint
ALTER TABLE backup_mars_parada_20261229_alloc ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS backup_mars_parada_20261229_vt AS SELECT * FROM schedule_work_vt WHERE work_id IN (SELECT old_id FROM backup_mars_parada_20261229_map);
--> statement-breakpoint
ALTER TABLE backup_mars_parada_20261229_vt ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS backup_mars_parada_20261229_works AS SELECT * FROM works WHERE id IN (SELECT old_id FROM backup_mars_parada_20261229_map);
--> statement-breakpoint
ALTER TABLE backup_mars_parada_20261229_works ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
UPDATE daily_allocations a SET work_id = m.new_id FROM backup_mars_parada_20261229_map m WHERE a.work_id = m.old_id;
--> statement-breakpoint
INSERT INTO schedule_work_vt (schedule_id, work_id, pays_vt)
SELECT v.schedule_id, m.new_id, bool_or(v.pays_vt) FROM schedule_work_vt v JOIN backup_mars_parada_20261229_map m ON m.old_id = v.work_id
GROUP BY v.schedule_id, m.new_id
ON CONFLICT (schedule_id, work_id) DO NOTHING;
--> statement-breakpoint
DELETE FROM schedule_work_vt WHERE work_id IN (SELECT old_id FROM backup_mars_parada_20261229_map);
--> statement-breakpoint
UPDATE works SET active = false WHERE id IN (SELECT old_id FROM backup_mars_parada_20261229_map);
