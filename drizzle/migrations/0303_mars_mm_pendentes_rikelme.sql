-- 16/12/2026: SCs da MARS MM pendentes com Felipe Hideki Oki (indisponível) passam para Rikelme Augusto da Silva Calixto
-- (gestor = aprovador da SC; Felipe fica como substituto), como a troca de gestor do cliente da migração 0302.
DO $$
BEGIN
  PERFORM set_config('purchase.rpc', '1', true);
  UPDATE purchase_requests
     SET approver_id = 'b44ced6c-ba3a-4d25-804a-cdf2b0b91bf0',          -- Rikelme (usuário)
         approver_collab_id = '892c342e-0136-4e90-9f75-1b63b5dcbdf6',   -- Rikelme (colaborador)
         substitute_id = '6ad20e14-ead3-4184-9f05-54de44946882'          -- Felipe (usuário)
   WHERE client_id = '2bdaa336-23f9-473c-93bb-c3188c134545'
     AND approver_id = '6ad20e14-ead3-4184-9f05-54de44946882'
     AND (stage IN ('rascunho', 'aprovacao') OR fa_state = 'em_aprovacao');
END $$;
