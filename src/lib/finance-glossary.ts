/**
 * Explicações curtas dos termos do financeiro (o que é + como o HUB chega no número), mostradas ao passar o mouse
 * (atributo title) no Financeiro, no Fechamento e nos cartões de Resultados. Texto único para as telas não divergirem.
 */
export const FIN_TIP = {
  realizado: "Realizado: a produção do período, com ou sem nota. Conta: valor do pedido × avanço do andamento no período. Serviço mensal: soma dos pedidos com data no período. Contrato ou serviço sem andamento lançado: as notas do período. HH: horas × valor da hora.",
  faturado: "Faturado: notas fiscais emitidas no período. Vem da planilha de faturamento lida todo dia.",
  aFaturar: "A faturar: realizado − faturado. É o que já foi produzido e ainda não virou nota (negativo = faturado antes de produzir).",
  pctFaturada: "Porcentagem faturada: notas já emitidas ÷ valor dos pedidos do serviço com data até o fim do período.",
  despesas: "Despesas: impostos + mão de obra + transporte + materiais do período.",
  impostos: "Impostos: realizado × alíquota do serviço. Alíquota = PIS 1,65% + COFINS 7,6% + ISS médio das notas do serviço (sem nota, 3%). IRPJ e CSLL ficam fora.",
  mo: "Mão de obra: horas de cada pessoa no serviço (RDO; dia escalado sem RDO conta a jornada padrão) × custo da hora dela na folha (salário, extras, 13º, férias, INSS, FGTS e rescisões diluídos). Hora extra pesa 1,6 ou 2 vezes. Inclui PJ e benefícios rateados pelas horas.",
  transporte: "Transporte: KM de ida e volta × valor do KM do veículo + pedágio, dividido entre os serviços do cliente pelas pessoas do dia; mais vale-transporte, fretes e prêmio do motorista.",
  materiais: "Materiais: compras lançadas no serviço (relatório de Compras pelo centro de custo), EPIs entregues, ferramentas, andaimes e depreciação.",
  margem: "Margem: realizado − despesas (impostos, mão de obra, transporte e materiais) do período.",
  margemPct: "Margem %: margem ÷ realizado do período. A meta é comparada com este número.",
  andamento: "Andamento: percentual executado do serviço até o fim do período, lançado pelo responsável. Serviço mensal fica em 100%; HH é calculado pelas horas ÷ valor do pedido.",
  margemAcum: "Margem acumulada: margem desde o início do serviço até o último mês escolhido, sobre a receita realizada acumulada. Serviço mensal: só a do período.",
  fluxoCaixa: "Resultado Real: margem do período depois do ajuste. O ajuste leva o gasto de serviço que já estava em 100% (sem receita no mês) para o último mês em que ele teve receita.",
  ajuste: "Ajuste: gasto de serviço já em 100% e sem receita no mês. Sai deste período e vai para o último mês em que o serviço teve receita (ou entra aqui, vindo de meses seguintes).",
  pedidos: "Pedidos: soma dos pedidos dos serviços exibidos com data até o fim do período.",
  emAberto: "Em aberto: pedidos − o que já foi faturado neles até o fim do período.",
  horasNormais: "Horas normais: até 8 h em dia útil, somando todos os serviços exibidos.",
  horasExtras: "Horas extras: o que passa de 8 h em dia útil, mais sábado, domingo e feriado.",
  margemMes: "Margem do mês: margem ÷ realizado, só dos meses escolhidos.",
  margemTotal: "Margem total: margem ÷ receita realizada desde o início do serviço até o último mês escolhido.",
} as const;

/** Linhas do grupo Pessoal fora de serviço, pelo nome da linha. */
export const FIN_LINE_TIP: Record<string, string> = {
  "ASOs": "ASOs: compras de exames (Compras) + custo da hora de quem estava em ASO no dia (agendamento não cancelado, sem presença em RDO).",
  "Treinamentos": "Treinamentos: compras de treinamento (Compras) + custo da hora de quem estava em treinamento no dia (agendamento não cancelado, sem presença em RDO).",
  "Segurança do trabalho": "Segurança do trabalho: compras de SST lançadas em Compras.",
  "Atestados": "Atestados: com folha lida, o que a folha pagou a quem estava doente (com encargos) mais licenças e consultas. Sem folha do mês: dias úteis dos atestados lançados × jornada × custo da hora da pessoa.",
  "Afastamentos (15 primeiros dias)": "Afastamentos: a empresa paga só os 15 primeiros dias; depois é o INSS. Com folha lida, o valor pago a quem foi para o INSS. Sem folha: os 15 primeiros dias dos atestados de mais de 15 dias × custo da hora.",
  "Horas pagas sem serviço": "Horas pagas sem serviço: custo das horas da folha do mês − mão de obra de CLT lançada nos serviços − licenças e consultas. É o que a folha pagou e não foi para serviço nenhum.",
  "Histórico (planilhas)": "Histórico: meses anteriores ao HUB, lidos das planilhas de faturamento, efetivo, carros e compras. Sem andamento: o realizado é o faturado.",
  "Almoxarifado": "Almoxarifado: compras de um cliente que nunca teve serviço com RDO ou escala. Saem daqui quando um serviço dele tiver movimentação.",
};
