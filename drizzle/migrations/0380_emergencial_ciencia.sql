-- Compras › Emergencial, aba Autorização (pedido do usuário, 23/12/2026): quem autorizou a compra dá ciência; cada um vê só as que citam o seu nome.
-- Nome do formulário → usuário do HUB. Viviane Abejon Martin não tem usuário (fica sem ciência).
CREATE OR REPLACE FUNCTION public.emergency_authorizer_id(_name text) RETURNS uuid
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE _name
    WHEN 'CAROLINA RONDINI PEREIRA' THEN '025e6327-8b5c-4082-978b-7776786f55f1'
    WHEN 'FÁBIO TEIXEIRA' THEN '080037dd-220e-46ed-b672-6acbb9e89bf9'
    WHEN 'FELIPE HIDEKI OKI' THEN '6ad20e14-ead3-4184-9f05-54de44946882'
    WHEN 'JÉSSICA LETICIA GELAIN' THEN 'd5eec126-7c64-49b1-ab57-3099274104ba'
    WHEN 'MARCELO BARRELLA MARTIN' THEN 'cfd87887-421e-48f6-871c-a229e8634700'
    WHEN 'MARCELO HENRIQUE NERY DE CARVALHO' THEN '64ef9fbc-5110-4306-bf48-19df5aafeaee'
    WHEN 'RICARDO CENEDESI' THEN 'a14e98ec-b146-4b37-a1de-c8ae6aafc782'
    WHEN 'SUZIELMO DE SOUZA SANTOS' THEN 'e9465f28-e1ef-4d2c-bca2-2f304fe10b1a'
    WHEN 'THIAGO BRUNO QUARESMA' THEN '7ad517a5-5734-4f3f-939f-0dda7a79ed03'
    WHEN 'VITÓRIA DE MELO BRASILINO' THEN '01d11e92-6fa0-4a73-acd8-9561d98de54e'
  END::uuid
$$;
--> statement-breakpoint
ALTER TABLE public.emergency_purchases ADD COLUMN IF NOT EXISTS authorized_user_id uuid;
--> statement-breakpoint
ALTER TABLE public.emergency_purchases ADD COLUMN IF NOT EXISTS ack_at timestamptz;
--> statement-breakpoint
UPDATE public.emergency_purchases SET authorized_user_id = public.emergency_authorizer_id(authorized_by);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS emergency_purchases_authorizer ON public.emergency_purchases (authorized_user_id) WHERE ack_at IS NULL;
--> statement-breakpoint
-- O autorizador vem sempre do nome escolhido e a compra nasce sem ciência, o que quer que a tela mande.
CREATE OR REPLACE FUNCTION public.emergency_purchase_authorizer() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.authorized_user_id := public.emergency_authorizer_id(NEW.authorized_by);
  NEW.ack_at := NULL;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER emergency_purchase_authorizer BEFORE INSERT ON public.emergency_purchases FOR EACH ROW EXECUTE FUNCTION public.emergency_purchase_authorizer();
--> statement-breakpoint
ALTER POLICY emergency_purchases_select ON public.emergency_purchases
  USING ((SELECT public.is_active_user()) AND (user_id = (SELECT auth.uid()) OR authorized_user_id = (SELECT auth.uid()) OR (SELECT public.emergency_can_report())));
--> statement-breakpoint
-- Ciência: só de quem autorizou, uma vez (a data não muda depois). Devolve quantas foram marcadas.
CREATE OR REPLACE FUNCTION public.emergency_purchase_ack(_ids uuid[]) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _n integer;
BEGIN
  IF NOT public.is_active_user() THEN RAISE EXCEPTION 'Sem acesso'; END IF;
  UPDATE emergency_purchases SET ack_at = now() WHERE id = ANY(_ids) AND authorized_user_id = auth.uid() AND ack_at IS NULL;
  GET DIAGNOSTICS _n = ROW_COUNT;
  IF _n = 0 THEN RAISE EXCEPTION 'Nenhuma compra aguardando a sua ciência'; END IF;
  RETURN _n;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.emergency_purchase_ack(uuid[]) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.emergency_purchase_ack(uuid[]) TO authenticated;
--> statement-breakpoint
-- Quem autorizou abre a nota fiscal da compra (a consulta passa pela RLS da tabela).
CREATE POLICY "emergency nf read authorizer" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'emergency-nf' AND EXISTS (SELECT 1 FROM public.emergency_purchases e WHERE e.authorized_user_id = (SELECT auth.uid()) AND (objects.name = ANY(e.nf_paths) OR objects.name = e.nf_path)));
--> statement-breakpoint
-- Fábio Teixeira autoriza compras e ainda não tinha a página.
INSERT INTO public.user_page_access (user_id, path, allowed) VALUES ('080037dd-220e-46ed-b672-6acbb9e89bf9', '/compras/emergencial', true)
ON CONFLICT (user_id, path) DO UPDATE SET allowed = true;
