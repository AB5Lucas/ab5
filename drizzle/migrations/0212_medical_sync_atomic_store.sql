CREATE FUNCTION public.medical_sync_store(p jsonb) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE existing public.medical_leaves; made boolean := false;
BEGIN
PERFORM pg_advisory_xact_lock(hashtextextended((p->>'collaborator_id')||':'||(p->>'start_date'),0));
SELECT * INTO existing FROM public.medical_leaves WHERE drive_item_id=p->>'drive_item_id' OR (collaborator_id=(p->>'collaborator_id')::uuid AND start_date=(p->>'start_date')::date) ORDER BY (drive_item_id=p->>'drive_item_id') DESC NULLS LAST,id LIMIT 1 FOR UPDATE;
IF FOUND THEN
UPDATE public.medical_leaves SET drive_item_id=p->>'drive_item_id',file_path=p->>'file_path',document_url=p->>'document_url',ai_raw=p->'ai_raw',cid=CASE WHEN source='pasta' THEN p->>'cid' ELSE coalesce(nullif(cid,''),p->>'cid') END,cid_description=CASE WHEN source='pasta' THEN p->>'cid_description' ELSE coalesce(nullif(cid_description,''),p->>'cid_description') END WHERE id=existing.id;
ELSE
INSERT INTO public.medical_leaves(collaborator_id,start_date,end_date,cid,cid_description,source,drive_item_id,file_path,document_url,ai_raw,notes) VALUES ((p->>'collaborator_id')::uuid,(p->>'start_date')::date,(p->>'end_date')::date,p->>'cid',p->>'cid_description','pasta',p->>'drive_item_id',p->>'file_path',p->>'document_url',p->'ai_raw',p->>'notes');
made:=true;
END IF;
UPDATE public.medical_leave_sync_files SET status='done',last_error=p->>'warning',suggested_name=p->>'suggested_name',updated_at=now() WHERE drive_item_id=p->>'drive_item_id';
RETURN made;
END $$;
REVOKE ALL ON FUNCTION public.medical_sync_store(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.medical_sync_store(jsonb) TO service_role;