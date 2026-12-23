/**
 * Regras puras da leitura do Valida EPI (migração 0369). O Valida manda no saldo dos EPIs e o HUB copia:
 * movimentações do período (consulta da tela, com número) + relatório de saldo atual (Excel, com o código do item).
 */
export type ValidaBalance = { cc: string; code: string; name: string; qty: number };
export type ValidaMove = { id: number; cc: string; code: string; op: 1 | 2; qty: number; reason: string; inv: boolean; note: string };
export type ValidaRawMove = { id: string; data_movimentacao: string; operacao: string; epi: string; quantidade: string; motivo: string | null; centrodecusto: string | null;
  departamento: string | null; usuario: string | null; nro_documento: string | null; observacao: string | null };

const clean = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();

/** Saldo do relatório: número ou texto com vírgula de milhar ("1,171" = 1171; "1,171.50" = 1171,5). */
export function validaQty(v: unknown): number {
  if (typeof v === "number") return v;
  const n = Number(clean(v).replace(/[\s,]/g, "") || NaN);
  if (!Number.isFinite(n)) throw new Error(`Quantidade não reconhecida no relatório do Valida: "${clean(v)}"`);
  return n;
}

/** Relatório "Relação do estoque atual": blocos "Centro de Custo: NOME" ou "NOME - DEPARTAMENTO" (departamento fica de fora). */
export function parseValidaBalance(rows: unknown[][]): ValidaBalance[] {
  const out: ValidaBalance[] = [];
  let cc = "";
  for (const r of rows) {
    const first = String(r[0] ?? "");
    if (first.startsWith("Centro de Custo:")) {
      const title = first.slice("Centro de Custo:".length).trim();
      cc = /\s-\s/.test(title) ? "" : clean(title);
    } else if (cc && typeof r[0] === "number" && clean(r[2])) out.push({ cc, code: clean(r[2]), name: clean(r[1]), qty: validaQty(r[3] || 0) });
  }
  return out;
}

/** Código de cada item pelo nome, de todos os blocos do relatório de saldo (inclusive departamentos). */
export function validaCodes(rows: unknown[][]): Map<string, string> {
  return new Map(rows.flatMap((r) => typeof r[0] === "number" && clean(r[2]) ? [[clean(r[1]), clean(r[2])] as const] : []));
}

/** Movimentações da tela: só do estoque principal do centro de custo; o código vem do nome do item no relatório de saldo. */
export function parseValidaMoves(raw: ValidaRawMove[], codeByName: Map<string, string>): ValidaMove[] {
  return raw.flatMap((m) => {
    const code = codeByName.get(clean(m.epi));
    if (clean(m.departamento) || !code) return [];
    const [d = "", h = ""] = m.data_movimentacao.split(" ");
    const op = Number(m.operacao) === 1 ? 1 as const : 2 as const;
    return [{ id: Number(m.id), cc: clean(m.centrodecusto), code, op, qty: Math.abs(validaQty(m.quantidade)), reason: clean(m.motivo),
      // A contagem do inventário entra no Valida como "Entrada" da quantidade total: é saldo novo, não soma.
      inv: op === 1 && /invent[áa]rio de estoque #\d+/i.test(m.observacao ?? ""),
      note: ["Valida EPI " + d.split("-").reverse().join("/") + " " + h.slice(0, 5), clean(m.motivo), clean(m.nro_documento), clean(m.observacao), clean(m.usuario)].filter(Boolean).join(" · ") }];
  });
}

export type ValidaResult = { conferidos: number; ligados: number; movimentacoes: number; ajustes: number;
  negativos: { almoxarifado: string; codigo: string; item: string; saldo: number }[];
  diferencas: { almoxarifado: string; codigo: string; item: string; hub: number; valida: number }[];
  sem_cadastro: { codigo: string; item: string }[] };
