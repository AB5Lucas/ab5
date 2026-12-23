/**
 * FRs da Suzano (Portal EVA › Apontamento de Serviços): regras puras, sem rede.
 * O servidor (suzano-frs.server.ts) lê o portal, baixa o PDF da FR e usa estas funções para extrair os dados,
 * montar o e-mail de faturamento e decidir quando ele pode sair (dia 1 a 20; depois, só no dia 1 seguinte).
 */

export type FrsPdfData = {
  frsNumber: string | null;
  /** Valor total da nota (R$), conforme "Valores Totais da Nota Fiscal". */
  amount: number | null;
  /** Prazo como está na FR ("60DL"). */
  paymentTerm: string | null;
  poNumber: string | null;
  poItem: string | null;
  /** Descrição do item do pedido (linha "Pedido de Compra / Descrição do Item"). */
  description: string | null;
  createdOn: string | null;
  approvedOn: string | null;
};

const brNumber = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));
const brDate = (s: string | undefined) => (s && /^\d{2}\.\d{2}\.\d{4}$/.test(s) ? s.split(".").reverse().join("-") : null);

/** Extrai os dados do texto do PDF "Formulário de Medição de Serviço Prestado" (uma linha por item de texto). */
export function parseFrsPdfText(text: string): FrsPdfData {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const out: FrsPdfData = { frsNumber: null, amount: null, paymentTerm: null, poNumber: null, poItem: null, description: null, createdOn: null, approvedOn: null };
  const descs: string[] = [];
  for (const l of lines) {
    let m = l.match(/^(\d{10})\/(\d{5})\s+(.+)$/);
    if (m && !out.poNumber) { out.poNumber = m[1]!; out.poItem = m[2]!; descs.push(m[3]!.trim()); continue; }
    if (m) { descs.push(m[3]!.trim()); continue; }
    m = l.match(/Valores Totais da Nota Fiscal\s*R\$\s*([\d.]+,\d{2})/i);
    if (m) { out.amount = brNumber(m[1]!); continue; }
    m = l.match(/Data de Vencimento:\s*([0-9A-Z]+)/i);
    if (m) { out.paymentTerm = m[1]!; continue; }
    m = l.match(/^(\d{10})\s+(\d{2}\.\d{2}\.\d{4})(?:\s+(\d{2}\.\d{2}\.\d{4}))?/);
    if (m && !out.frsNumber && !/^\d{10}\//.test(l)) { out.frsNumber = m[1]!; out.createdOn = brDate(m[2]); out.approvedOn = brDate(m[3]); }
  }
  out.description = descs.length ? [...new Set(descs)].join(" / ") : null;
  return out;
}

export const fmtBRL = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export type FrsEmailInput = { frsNumber: string; poNumber: string; amount: number; paymentTerm: string; description: string; /** hora de Brasília (0–23) */ hour: number };

/** Assunto e corpo iguais ao modelo enviado pelo administrativo ("Faturamento SUZANO FR …"). */
export function buildFrsEmail(i: FrsEmailInput): { subject: string; text: string; html: string } {
  const greeting = i.hour < 12 ? "Bom dia Laura!" : "Boa tarde Laura!";
  const lines = [`PC: ${i.poNumber}`, `FR: ${i.frsNumber}`, `Valor: R$ ${fmtBRL(i.amount)}`, `Prazo: ${i.paymentTerm}`, `Serviço: ${i.description}`];
  const text = [greeting, "", "Por gentileza, seguir com o faturamento abaixo:", "", ...lines, "", "Obrigado!"].join("\n");
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const p = (s: string) => `<p style="margin:0">${esc(s)}</p>`;
  const html = `<div style="font-family:Calibri,Helvetica,sans-serif;font-size:11pt;color:#000">${p(greeting)}<p style="margin:0">&nbsp;</p>${p("Por gentileza, seguir com o faturamento abaixo:")}<p style="margin:0">&nbsp;</p>${lines.map(p).join("")}<p style="margin:0">&nbsp;</p>${p("Obrigado!")}</div>`;
  return { subject: `Faturamento SUZANO FR ${i.frsNumber}`, text, html };
}

/** Janela da Suzano: envio do dia 1 ao `lastDay`; fora dela, fica para o dia 1 do mês seguinte. Datas AAAA-MM-DD. */
export function sendDateFor(today: string, lastDay = 20): { now: boolean; sendOn: string } {
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  if (d <= lastDay) return { now: true, sendOn: today };
  const next = new Date(Date.UTC(y, m, 1));
  return { now: false, sendOn: next.toISOString().slice(0, 10) };
}

/** Situação do e-mail de uma FR, como aparece na tela. */
export const EMAIL_STATUS: Record<string, string> = {
  historico: "Enviado antes da rotina",
  aguardando_fr: "Em aprovação na Suzano",
  aguardando_data: "Aprovada · envia dia 1",
  enviar: "Aprovada · envio na próxima conferência",
  na_fila: "Na fila de envio",
  enviado: "E-mail enviado",
  erro: "Erro",
};

/** Nome do arquivo da FR como vai no anexo. */
export const frsFileName = (frs: string) => `${frs}.pdf`;
