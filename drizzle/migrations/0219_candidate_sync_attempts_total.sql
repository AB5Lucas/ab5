CREATE OR REPLACE FUNCTION public.candidate_sync_claim(p_id text)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ BEGIN
  UPDATE public.candidate_sync_files SET attempts = attempts + 1, attempt_date = (now() AT TIME ZONE 'America/Sao_Paulo')::date, status = 'processing', updated_at = now()
  WHERE drive_item_id = p_id AND status NOT IN ('done','skipped') AND attempts < 3;
  RETURN FOUND;
END $function$;
UPDATE public.candidate_sync_files SET status = 'error' WHERE status = 'processing' AND attempts >= 3;