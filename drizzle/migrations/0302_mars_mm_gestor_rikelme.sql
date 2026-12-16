-- 16/12/2026: Felipe Hideki Oki está indisponível. A MARS MM passa a ter Rikelme Augusto da Silva Calixto como gestor
-- (a Validação das SCs novas vai para ele) e Felipe como substituto. Temporário: desfazer quando o Felipe voltar.
UPDATE clients
   SET manager_id = '892c342e-0136-4e90-9f75-1b63b5dcbdf6',           -- Rikelme (colaborador)
       substitute_manager_id = '8ff8135e-a34d-43d9-8077-9e24a6f40973' -- Felipe (colaborador)
 WHERE id = '2bdaa336-23f9-473c-93bb-c3188c134545'
   AND manager_id = '8ff8135e-a34d-43d9-8077-9e24a6f40973';
