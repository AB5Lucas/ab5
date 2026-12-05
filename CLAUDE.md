# Como trabalhar no AB5 HUB (todas as sessões do Claude)

Leia também o AGENTS.md: ele traz as regras de cada módulo.

## Regra principal: nunca gastar créditos do Lovable
- **Não use** `mcp__Lovable__send_message` (o chat do agente do Lovable), `create_draft` ou qualquer outra ferramenta que faça o agente do Lovable trabalhar. Elas consomem créditos do workspace.
- O Lovable só sincroniza o código: tudo que for para o `main` aparece no editor sozinho.

## Alterações de código
1. Trabalhe no clone de `AB5Lucas/ab5`. Antes de editar, rode `git pull --rebase origin main`.
2. Edite, faça commit e **push direto no `main`**. Não abra PR, a menos que o usuário peça.
3. Nunca use force push, e nunca faça rebase, amend ou squash de commits que já subiram. Isso apaga o histórico no Lovable.
4. Para publicar o site, use `mcp__Lovable__deploy_project`. Ele não usa crédito. Publique só quando o usuário pedir ou concordar.

## Alterações no banco (schema ou dados)
1. Crie a migração em `drizzle/migrations/NNNN_descricao.sql`, com o próximo número da sequência.
   - Registre a migração em `meta/_journal.json`, com `idx`, `tag` e `when` em milissegundos.
   - Crie `meta/NNNN_snapshot.json`: copie o anterior, coloque o `id` antigo em `prevId` e gere um `id` novo (uuid).
2. Faça commit e push no `main`.
3. Aplique o SQL **do mesmo arquivo** direto no banco com `mcp__Lovable__query_database`, no projeto `0516d122-8bf6-45e1-98e5-768bcd4f3b69`. Essa ferramenta acessa o banco direto e não usa crédito.
4. Registre a migração como aplicada:
   `INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('<sha256sum do arquivo .sql>', <when do journal>);`
5. Confira o resultado com um SELECT antes de dizer ao usuário que está pronto.

Para consultas só de leitura, use `query_database` à vontade. Para escrever no banco, siga sempre os passos acima: o banco nunca é alterado sem a migração no repositório.
