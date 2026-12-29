-- Imposto pelo Lucro Real (pedido do usuário, 29/12/2026): sai a alíquota única de 18,5%. Imposto do serviço =
-- PIS 1,65% + COFINS 7,6% + ISS das notas dele (coluna de ISS da planilha VENDAS SERVIÇOS, original.raw[21]).
-- works.iss_rate = ISS médio das notas do serviço (pelo valor); sem nota, o do cliente; Indústria = 0 (venda de produto).
ALTER TABLE works ADD COLUMN IF NOT EXISTS iss_rate numeric;
--> statement-breakpoint
ALTER TABLE clients ADD COLUMN IF NOT EXISTS iss_rate numeric;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION refresh_iss_rates() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  CREATE TEMP TABLE _iss ON COMMIT DROP AS
  WITH n AS (
    SELECT id, entry_id, (original->'raw'->>21)::numeric AS rate FROM billing_sync_notes
    WHERE NOT cancelled AND original->'raw'->>21 ~ '^[0-9]+(\.[0-9]+)?$' AND (original->'raw'->>21)::numeric <= 0.1
  ), e AS (
    SELECT x.work_id, x.amount, n.rate FROM work_entries x JOIN n ON n.id = x.sync_note_id WHERE x.category = 'faturamento' AND NOT coalesce(x.sync_cancelled, false)
    UNION ALL
    SELECT x.work_id, x.amount, n.rate FROM work_entries x JOIN n ON n.id = x.sync_split_note_id WHERE x.category = 'faturamento' AND NOT coalesce(x.sync_cancelled, false) AND x.sync_note_id IS NULL
    UNION ALL
    SELECT x.work_id, x.amount, n.rate FROM work_entries x JOIN n ON n.entry_id = x.id WHERE x.category = 'faturamento' AND NOT coalesce(x.sync_cancelled, false) AND x.sync_note_id IS NULL AND x.sync_split_note_id IS NULL
  )
  SELECT e.work_id, w.client_id, sum(e.amount) AS amount, sum(e.amount * e.rate) AS iss FROM e JOIN works w ON w.id = e.work_id GROUP BY e.work_id, w.client_id HAVING sum(e.amount) > 0;

  UPDATE clients c SET iss_rate = v.rate
  FROM (SELECT c2.id, (SELECT round(sum(i.iss) / sum(i.amount), 4) FROM _iss i WHERE i.client_id = c2.id) AS rate FROM clients c2) v
  WHERE v.id = c.id AND c.iss_rate IS DISTINCT FROM v.rate;

  UPDATE works w SET iss_rate = v.rate
  FROM (
    SELECT w2.id, CASE WHEN upper(translate(trim(c.name), 'Úú', 'Uu')) = 'INDUSTRIA' THEN 0
      ELSE coalesce((SELECT round(i.iss / i.amount, 4) FROM _iss i WHERE i.work_id = w2.id), c.iss_rate) END AS rate
    FROM works w2 LEFT JOIN clients c ON c.id = w2.client_id
  ) v
  WHERE v.id = w.id AND w.iss_rate IS DISTINCT FROM v.rate;
  DROP TABLE _iss;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION refresh_iss_rates() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION trg_refresh_iss_rates() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM refresh_iss_rates();
  RETURN NULL;
END $$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_billing_runs_iss_rates ON billing_sync_runs;
--> statement-breakpoint
CREATE TRIGGER trg_billing_runs_iss_rates AFTER UPDATE ON billing_sync_runs FOR EACH STATEMENT EXECUTE FUNCTION trg_refresh_iss_rates();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION trg_works_inherit_iss_rate() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.iss_rate IS NULL AND NEW.client_id IS NOT NULL THEN
    SELECT CASE WHEN upper(translate(trim(c.name), 'Úú', 'Uu')) = 'INDUSTRIA' THEN 0 ELSE c.iss_rate END INTO NEW.iss_rate FROM clients c WHERE c.id = NEW.client_id;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_works_inherit_iss_rate ON works;
--> statement-breakpoint
CREATE TRIGGER trg_works_inherit_iss_rate BEFORE INSERT ON works FOR EACH ROW EXECUTE FUNCTION trg_works_inherit_iss_rate();
--> statement-breakpoint
SELECT refresh_iss_rates();
