-- Chave do script do PC que atualiza a planilha SC TOTVS (pedido do usuário em 09/12/2026: "pegue você a chave e monte
-- o arquivo"). Aqui fica só o hash (sha256) da chave; a chave está no config.json da pasta
-- Geral/06 SOLICITAÇÕES DE COMPRAS/TOTVS/Script Hub no OneDrive. Gerar outra chave no Hub invalida esta.
INSERT INTO public.totvs_agent_keys (id, token_hash, created_at, created_by)
VALUES (1, '47005b60a1d1444a7f4b51157f676af1de8d385706632fe4e0a941a9f667ab01', now(), NULL)
ON CONFLICT (id) DO UPDATE SET token_hash = EXCLUDED.token_hash, created_at = now(), created_by = NULL;
