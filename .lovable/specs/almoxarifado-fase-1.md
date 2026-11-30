# Almoxarifado — fase 1

Fonte: PDF “Módulo Almoxarifado do Hub — Especificação para o Lovable”, enviado em 30/11/2026.

Verificação dos formulários preparados: sessão de Lucas, computador 1594×997 e celular 390×844, sem erros de execução; criação explicitamente desabilitada. Dois testes de acesso inicial passaram. Helder Oliveira (1e516051-19f2-40f0-8ac7-7dd4c90ead4e) e Alex Aparecido Queiroga (09c31f34-ac4b-4967-8108-f36f66dad2b7) encontrados ativos; Marcelo Carvalho (64ef9fbc-5110-4306-bf48-19df5aafeaee) confirmado pelo usuário como Marcelo Henrique Nery em 30/11/2026. Nenhuma atribuição foi gravada.

## Situação

Menu e formulários preparados, mas sem persistência ou dados simulados. `lov_database.migration` recusou a criação da estrutura antes de executar SQL: colisão entre `0197_snapshot.json` e `0208_snapshot.json`. Não alterar snapshots nem contornar o mecanismo oficial de migrações. Ativar a estrutura antes de ligar os controles.

## Entrega pendente

- Responsáveis: nome único, Central/Obra, cliente vinculado, CC padrão, titular/substituto e ativo. Só Marcelo Barrella e Vitória Brasilino editam. IDs verificados: cfd87887-421e-48f6-871c-a229e8634700 / 01d11e92-6fa0-4a73-acd8-9561d98de54e. Acesso geral por pessoa com Visualizar ou Visualizar e editar. Sem autorização por nome.
- RLS: responsáveis apenas seus almoxarifados; requisitantes suas REQs; observadores apenas REQs em cópia. Acesso geral somente conforme cadastro. Nomes de almoxarifados ativos podem ser escolhidos sem revelar estoques alheios. Sem concessão automática das páginas a todos.
- Seletor MultiFilter compartilhado entre abas, sem seletor se um só. Quantidades sempre identificam almoxarifado.
- REQ: número próprio por requisitante REQ-PRIMEIRO ULTIMO-001 (mesma chave da SC, espaço, sem reutilizar sequência); data/hora/pessoa imutáveis. Categoria/natureza/prioridade/cliente/local/justificativa obrigatórios. Prazo almoxarifado >= hoje; prazo itens >= prazo almoxarifado. Observadores fixos Marcelo/Vitória/titular, adicionais opcionais.
- Itens: qtd, unidade, descrição livre, observações, serviço/CC, foto opcional; sem verba/pedido AB5. Qtd atendida e Repor estoque só responsável/gestão. Status inicial REQUISIÇÃO ENVIADA; ALMOXARIFADO, COMPRAR, CANCELADO (motivo obrigatório). Sem SEPARADO/ENTREGUE. Atendimento parcial divide linha entre atendida e comprar.
- Históricos de todas as alterações com autor, data/hora e antes/depois. Não apagar REQs/itens, cancelar.
- Enviar ao Validador: confirmar lista compra/reposição e gerar SC transacional em nome do requisitante, usando a sequência existente. Copiar cabeçalho, prazo itens e dados dos itens. Reposição usa qtd atendida + “Repor estoque” nas observações. Só itens ainda sem SC; bloquear após gerar; reutilização do botão só novos itens. Links nos dois sentidos. SC GERADA mostra status atual do item na SC.
- Sem validador: SC rascunho do requisitante, preencher verba antes de enviar. Com validador: SC em validação do gestor/substituto vigente, verba de TODOS os itens obrigatória antes de validar. Não flexibilizar demais SCs nem alterar `purchase.rpc`/autoria.
- Notificar responsável criação e D-1 sem resposta; requisitante quando atendido; requisitante/validador quando SC gerada. Central existente e entrega conforme canais configurados; não simular WhatsApp. Avisos de menu pessoais.
- Testar regras/RLS/concorrência e fluxo real em computador/celular.
- Responsáveis iniciais informados pelo usuário: CD e Indústria = Helder Oliveira; MARS MM = Alex Aparecido Queiroga; Três Corações = Marcelo Carvalho (confirmado como Marcelo Henrique Nery). Usar os IDs verificados acima ao ativar os registros.

## Fora desta fase

Cadastro de materiais, saldo, movimentos/baixas automáticas e entradas são fase 2; entregas/transferências fase 3; inventários/tratativas/manutenção fase 4. Na fase 1 o documento permite texto livre e atendimento sem movimentar saldo. Não criar estoque fictício.