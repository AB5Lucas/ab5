DO $$ DECLARE t text; BEGIN
FOREACH t IN ARRAY ARRAY['alloc','entries','items','notes','works'] LOOP
EXECUTE format('ALTER TABLE public.backup_calderaria_split_20261202_%s ENABLE ROW LEVEL SECURITY', t);
EXECUTE format('REVOKE ALL ON public.backup_calderaria_split_20261202_%s FROM anon, authenticated', t);
END LOOP; END $$;