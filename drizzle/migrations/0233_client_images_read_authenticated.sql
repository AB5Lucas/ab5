DROP POLICY IF EXISTS "client images read" ON storage.objects;
CREATE POLICY "client images read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'client-images' AND public.is_active_user());