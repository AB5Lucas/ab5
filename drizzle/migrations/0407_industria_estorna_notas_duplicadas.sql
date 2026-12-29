-- Indústria: estorna quatro notas que contavam em dobro (conferido pelo usuário em 29/12/2026).
-- NF 1821 (Joanin, pedido 27720): substituída pela 1902. NF 29101 (Condutec, 28117): substituída pela 29159.
-- NF 2051 (lançada como Sylvamo, 28155): a nota da Sylvamo é a 2129. NF 1856 (Hairam, 27865): duplicada com a 1864.
-- Mesmo efeito do estorno da tela (industry_invoice_reverse): sai o lançamento e a nota não volta na próxima leitura.
-- app.industry_manual libera a trava dos lançamentos sincronizados (billing_protect_sync_entry) só nesta transação.
DO $$
DECLARE ids uuid[] := ARRAY[
  'e31c814c-0947-4fee-aea4-219c432de045', 'c541fd1b-cdc9-4382-bbbd-32f498a343de',
  '1a31c0af-0eef-4976-8493-f27755a600a8', '89d35e10-0434-424e-80d2-5114a4f50b16']::uuid[];
BEGIN
  PERFORM set_config('app.industry_manual', 'on', true);
  DELETE FROM work_entries WHERE industry_invoice_id = ANY(ids);
  UPDATE industry_invoices SET status = 'reversed', reversed_at = now(), updated_at = now(),
    issue = CASE id
      WHEN 'e31c814c-0947-4fee-aea4-219c432de045' THEN 'Estornada: substituída pela NF 1902'
      WHEN 'c541fd1b-cdc9-4382-bbbd-32f498a343de' THEN 'Estornada: substituída pela NF 29159'
      WHEN '1a31c0af-0eef-4976-8493-f27755a600a8' THEN 'Estornada: não é da Sylvamo (a nota do pedido 28155 é a 2129)'
      ELSE 'Estornada: duplicada com a NF 1864' END
  WHERE id = ANY(ids);
END $$;
