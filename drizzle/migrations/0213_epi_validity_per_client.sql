ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS epi_validity_months integer;
UPDATE public.clients SET epi_validity_months = 6 WHERE id = '15e9c95d-ecde-43e8-ba51-fb088246b5f6';
ALTER TABLE public.epi_sheets ALTER COLUMN expires_at DROP EXPRESSION;

CREATE OR REPLACE FUNCTION public.epi_validity_for(_collab uuid) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT min(c.epi_validity_months) FROM client_integrations ci JOIN clients c ON c.id = ci.client_id
    WHERE ci.collaborator_id = _collab AND c.epi_validity_months IS NOT NULL), 12)
$$;

CREATE OR REPLACE FUNCTION public.epi_sheet_expiry(_collab uuid, _delivered date) RETURNS date
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN _delivered IS NULL THEN NULL
    ELSE (_delivered + make_interval(months => public.epi_validity_for(_collab)))::date - 1 END
$$;

CREATE OR REPLACE FUNCTION public.epi_sheets_set_expiry() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN NEW.expires_at := public.epi_sheet_expiry(NEW.collaborator_id, NEW.delivered_at); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS trg_epi_sheets_expiry ON public.epi_sheets;
CREATE TRIGGER trg_epi_sheets_expiry BEFORE INSERT OR UPDATE OF delivered_at, collaborator_id ON public.epi_sheets
FOR EACH ROW EXECUTE FUNCTION public.epi_sheets_set_expiry();

CREATE OR REPLACE FUNCTION public.epi_recalc_for_integration() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE epi_sheets s SET expires_at = public.epi_sheet_expiry(s.collaborator_id, s.delivered_at)
  WHERE s.collaborator_id IN (
    CASE WHEN TG_OP <> 'INSERT' THEN OLD.collaborator_id END,
    CASE WHEN TG_OP <> 'DELETE' THEN NEW.collaborator_id END);
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_client_integrations_epi ON public.client_integrations;
CREATE TRIGGER trg_client_integrations_epi AFTER INSERT OR DELETE OR UPDATE OF client_id, collaborator_id ON public.client_integrations
FOR EACH ROW EXECUTE FUNCTION public.epi_recalc_for_integration();

CREATE OR REPLACE FUNCTION public.epi_recalc_for_client() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE epi_sheets s SET expires_at = public.epi_sheet_expiry(s.collaborator_id, s.delivered_at)
  WHERE s.collaborator_id IN (SELECT collaborator_id FROM client_integrations WHERE client_id = NEW.id);
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_clients_epi_validity ON public.clients;
CREATE TRIGGER trg_clients_epi_validity AFTER UPDATE OF epi_validity_months ON public.clients
FOR EACH ROW WHEN (OLD.epi_validity_months IS DISTINCT FROM NEW.epi_validity_months)
EXECUTE FUNCTION public.epi_recalc_for_client();

REVOKE EXECUTE ON FUNCTION public.epi_sheets_set_expiry(), public.epi_recalc_for_integration(), public.epi_recalc_for_client() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.epi_validity_for(uuid), public.epi_sheet_expiry(uuid, date) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.epi_validity_for(uuid), public.epi_sheet_expiry(uuid, date) FROM anon;

UPDATE public.epi_sheets SET expires_at = public.epi_sheet_expiry(collaborator_id, delivered_at);