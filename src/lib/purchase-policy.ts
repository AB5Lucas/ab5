import type { CcItem, PurchaseCategory } from "./purchases";

export const normalizePurchaseText = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
export type ExclusionRule = { id?: string; match_type: "code" | "prefix"; value: string; reason: string; active: boolean };
export type CcRedirect = { id?: string; source_cc: string; target_cc: string; active: boolean };
export type AssetDecision = { item_key: string; is_asset: boolean; mode: "pending" | "integral" | "installments"; months: number; monthly_amount: number | null; category: string; decided_amount: number; target_client_id?: string | null; target_work_id?: string | null; segments?: PlanSegment[] | null };
/** Trecho de um parcelamento com destino próprio (0362, ex.: Kombi). months nulo = até acabar o saldo.
 * Sem target, a parcela segue o destino da decisão/centro de custo (rateio pelas horas do mês). */
export type PlanSegment = { start: string; months?: number | null; monthly: number; target_work_id?: string | null; target_client_id?: string | null };
export type PurchaseItemState = { key: string; index: number; status: "excluded" | "pending" | "launched"; reason: string | null; asset: boolean; category: string | null; excluded: number; pending: number; launched: number; scheduled?: number; parts_launched?: number; parts_total?: number; next_month?: string | null };

/** Benefícios do pessoal lançados no ADM (CCs 2000…): de out/2026 em diante vão para todos os serviços, rateados pelas
 * horas trabalhadas no mês (pedido do usuário, 22/12/2026). Lançados direto no CC de um cliente, ficam nele. */
export const HOURS_SPLIT_BENEFITS: Record<string, string> = {
  RH00026: "Assistência médica", RH00064: "Benefício saúde e bem-estar", RH00029: "Seguro de vida dos funcionários",
};
/** Treinamentos, ASOs e segurança do trabalho, de qualquer centro de custo: linha própria do Fechamento, fora dos serviços
 * (pedido do usuário, 22/12/2026). O serviço fixo foi criado na migração 0364. */
export const SIDE_WORK_ID = "7b1f3a52-6c0d-4e8a-9b54-2f6d1c9e0363";
export const SIDE_LINE_CODES: Record<string, string> = {
  RH00013: "ASOs e exames", SA00030: "Treinamentos e cursos", RH00023: "Segurança e medicina do trabalho",
};
export function sideLineCost(code: string, ym: string, from: string): string | null {
  return ym >= from ? SIDE_LINE_CODES[normalizePurchaseText(code)] ?? null : null;
}
export function hoursSplitBenefit(code: string, ccCode: string, ym: string, from: string): string | null {
  return ym >= from && ccCode.startsWith("2000") ? HOURS_SPLIT_BENEFITS[normalizePurchaseText(code)] ?? null : null;
}

export const DEFAULT_EXCLUSION_RULES: ExclusionRule[] = [
  { match_type: "prefix", value: "VC", reason: "Incluso no km rodado", active: true },
  ...["SP00064", "SP00010", "RH00062"].map((value): ExclusionRule => ({ match_type: "code", value, reason: "Incluso no km rodado", active: true })),
  { match_type: "code", value: "RH00043", reason: "Incluso no VT", active: true },
  // A fatura da farmácia é descontada dos funcionários na folha (rubrica 238) e o salário bruto já é o custo.
  { match_type: "code", value: "RH00035", reason: "Descontado dos funcionários na folha", active: true },
  // Tributo já está na alíquota do Financeiro (FIN_TAX); mesma regra do histórico (0307).
  ...["SA00036", "SA00028"].map((value): ExclusionRule => ({ match_type: "code", value, reason: "Compensação de imposto: já está na alíquota de impostos", active: true })),
];

export function exclusionReason(code: string, rules: ExclusionRule[]): string | null {
  const c = normalizePurchaseText(code);
  const rule = rules.filter((r) => r.active).sort((a, b) => Number(a.match_type === "prefix") - Number(b.match_type === "prefix")).find((r) => r.match_type === "prefix" ? c.startsWith(normalizePurchaseText(r.value)) : c === normalizePurchaseText(r.value));
  return rule?.reason ?? null;
}

/** Client-specific duplicate cost: never apply this exclusion to other clients. */
export function clientPurchaseExclusionReason(code: string, clientName: string): string | null {
  return normalizePurchaseText(code) === "SA00038" && /^MARS(?:\s|$)/.test(normalizePurchaseText(clientName))
    ? "Gestão de contrato já inclusa na MO"
    : null;
}

/** Identity ignores price, preserves repeated identical source rows by occurrence. */
export function purchaseItemKeys(items: CcItem[]): string[] {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const base = JSON.stringify([normalizePurchaseText(item.code), normalizePurchaseText(item.desc), item.qty, item.date ?? null]);
    const occurrence = seen.get(base) ?? 0;
    seen.set(base, occurrence + 1);
    return `${base}#${occurrence}`;
  });
}

export function detectPurchaseAsset(item: CcItem): "vehicle" | "equipment" | null {
  if (Math.round(item.amount * 100) < 2000000) return null;
  const d = normalizePurchaseText(item.desc);
  const code = normalizePurchaseText(item.code);
  if (/LOCAC|ALUGUEL|SERVIC|FRETE|MANUTEN|REPARO|PECAS?|OLEO|PNEU|LAVAGEM|RASTREAMENTO|ADESIVO|PEDAGIO|MULTA|ENERGIA|GAS|AGUA|ESGOTO|REMOVEDOR|TINTA|QUIMIC|TYVEK|MACACAO|SOMBRITE|EPI\b|CONSUMO|COMBUSTIVEL|ABASTEC|ADITIVO/.test(d)) return null;
  if (/^(EP|PQ|CBBC|AE)/.test(code)) return null;
  if (code.startsWith("VC") && /\b(?:19|20)\d{2}\b/.test(d)) return "vehicle";
  if (/\b(VOLKSWAGEN|KOMBI|FIAT|CHEVROLET|RENAULT|TOYOTA|FORD|CAMINHAO|VEICULO|AUTOMOVEL|ONIBUS)\b/.test(d) && /\b(?:19|20)\d{2}\b/.test(d)) return "vehicle";
  if (/\b(MAQUINA|EQUIPAMENTO|COMPRESSOR|GERADOR|EMPILHADEIRA|MOTOR)\b/.test(d) || /(?:MAQUINA|INVERSORA|APARELHO|EQUIPAMENTO).*SOLDA/.test(d)) return "equipment";
  return null;
}

export function isPurchasePpe(item: CcItem): boolean {
  const code = normalizePurchaseText(item.code);
  const description = normalizePurchaseText(item.desc);
  return /^EP/.test(code) || /\b(?:EPIS?|TYVEK|MACACAO|PROTECAO INDIVIDUAL|CAPACETE|RESPIRADOR|PROTETOR AURICULAR|CINTO DE SEGURANCA|BOTINA|BOTA DE SEGURANCA|OCULOS DE SEGURANCA|LUVA(?:S)? DE (?:SEGURANCA|PROTECAO))\b/.test(description);
}

export function purchaseDecisionRequired(item: CcItem, decision?: AssetDecision): boolean {
  // Decisão do usuário (não "pending") vale mesmo com qtd/valor mudando no relatório reexportado do mês; EPI ≥ 20 mil só sem decisão.
  if (decision) return decision.mode === "pending";
  return isPurchasePpe(item) && Math.round(item.amount * 100) >= 2000000;
}

/** Identidade estável do item (sem qtd e valor): código + descrição + data (se houver) + ocorrência. */
export function purchaseStableKeys(items: CcItem[]): string[] {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const base = JSON.stringify([normalizePurchaseText(item.code), normalizePurchaseText(item.desc), item.date ?? null]);
    const occurrence = seen.get(base) ?? 0;
    seen.set(base, occurrence + 1);
    return `${base}#${occurrence}`;
  });
}

/** Converte um item_key gravado ([code, desc, qty, date]#n) na identidade estável; null se não der para ler. */
export function stableKeyOf(itemKey: string): string | null {
  const m = itemKey.match(/^(.*)#(\d+)$/);
  if (!m) return null;
  try {
    const arr = JSON.parse(m[1] ?? "") as unknown[];
    if (!Array.isArray(arr) || arr.length < 4) return null;
    return `${JSON.stringify([arr[0], arr[1], arr[3] ?? null])}#${m[2]}`;
  } catch { return null; }
}

/** Liga as decisões aos itens: primeiro pelo item_key exato, depois pela identidade estável (sem qtd/valor). */
export function matchPurchaseDecisions<D extends { item_key: string }>(items: CcItem[], decisions: D[]): (D | undefined)[] {
  const keys = purchaseItemKeys(items), stable = purchaseStableKeys(items);
  const used = new Set<D>();
  const out: (D | undefined)[] = keys.map((k) => { const d = decisions.find((x) => x.item_key === k); if (d) used.add(d); return d; });
  return out.map((d, i) => {
    if (d) return d;
    const f = decisions.find((x) => !used.has(x) && stableKeyOf(x.item_key) === stable[i]);
    if (f) used.add(f);
    return f;
  });
}

/** Decisão aplicada ao valor atual: guarda o novo valor e, em parcelas, mantém os meses e recalcula a mensal. */
export function adjustDecisionAmount<D extends AssetDecision>(decision: D, amount: number): D {
  if (Math.round(decision.decided_amount * 100) === Math.round(amount * 100)) return decision;
  const next = { ...decision, decided_amount: amount };
  if (decision.mode === "installments" && decision.monthly_amount != null) next.monthly_amount = Math.round((amount * 100) / Math.max(1, decision.months)) / 100;
  return next;
}

export function effectivePurchaseCc(cc: string, redirects: CcRedirect[], manual: boolean): string {
  if (manual) return cc;
  // One hop only: destination behaves exactly like that source CC, without cycles.
  return redirects.find((r) => r.active && r.source_cc === cc)?.target_cc ?? cc;
}

/** Mês corrente (AAAA-MM) no fuso de Brasília. */
export function currentMonthSP(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).format(now).slice(0, 7);
}

/** Separa o plano de parcelas: só as do mês corrente ou anteriores são lançadas; as futuras ficam agendadas. */
export function splitInstallmentsDue<T extends { month: string; amount: number }>(plan: T[], current: string) {
  const due = plan.map((p, i) => ({ ...p, n: i + 1 })).filter((p) => p.month <= current);
  const future = plan.filter((p) => p.month > current);
  return { due, scheduled: future.reduce((a, p) => a + Math.round(p.amount * 100), 0) / 100, next: future[0]?.month ?? null };
}

/** Parcelas por trechos: cada trecho tem início, valor mensal e destino; o último trecho sem "months" vai até o saldo.
 * Meses entre trechos ficam sem parcela. A soma fecha exatamente no total. */
export function segmentPlan(total: number, segments: PlanSegment[]): { month: string; amount: number; target_work_id: string | null; target_client_id: string | null }[] {
  let left = Math.round(total * 100);
  const out: { month: string; amount: number; target_work_id: string | null; target_client_id: string | null }[] = [];
  for (const [si, seg] of segments.entries()) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(seg.start) || !(seg.monthly > 0)) throw new Error("Trecho de parcelas inválido");
    const [y = 0, m = 1] = seg.start.split("-").map(Number);
    const monthly = Math.round(seg.monthly * 100);
    const last = si === segments.length - 1;
    for (let i = 0; left > 0 && (seg.months == null ? i < 120 : i < seg.months); i++) {
      const cents = Math.min(monthly, left);
      out.push({ month: new Date(Date.UTC(y, m - 1 + i, 1)).toISOString().slice(0, 7), amount: cents / 100, target_work_id: seg.target_work_id ?? null, target_client_id: seg.target_client_id ?? null });
      left -= cents;
    }
    if (last && left > 0 && out.length) { const o = out[out.length - 1]!; o.amount = Math.round(o.amount * 100 + left) / 100; left = 0; }
  }
  return out;
}

export function installmentPlan(total: number, startMonth: string, months = 12, monthlyAmount?: number | null): { month: string; amount: number }[] {
  if (!Number.isFinite(total) || total <= 0 || !Number.isInteger(months) || months < 1 || months > 120 || !/^\d{4}-(0[1-9]|1[0-2])$/.test(startMonth)) throw new Error("Valor ou período de parcelas inválido");
  const cents = Math.round(total * 100);
  const monthly = monthlyAmount == null ? Math.round(cents / months) : Math.round(monthlyAmount * 100);
  if (!Number.isFinite(monthly) || monthly <= 0 || monthly * (months - 1) >= cents) throw new Error("O valor mensal deve deixar uma última parcela positiva");
  const [year = 0, month = 1] = startMonth.split("-").map(Number);
  return Array.from({ length: months }, (_, i) => ({ month: new Date(Date.UTC(year, month - 1 + i, 1)).toISOString().slice(0, 7), amount: (i === months - 1 ? cents - monthly * (months - 1) : monthly) / 100 }));
}

export function assetCategory(item: CcItem): PurchaseCategory {
  return detectPurchaseAsset(item) === "vehicle" || normalizePurchaseText(item.code).startsWith("VC") ? "transporte" : "materiais";
}

export type EntryFilter = { from: string; to: string; category: string; description: string };
export function filterPurchaseEntries<T extends { entry_date: string; category: string; description?: string | null }>(entries: T[], filter: EntryFilter): T[] {
  const query = normalizePurchaseText(filter.description);
  return entries.filter((entry) => (!filter.from || entry.entry_date >= filter.from) && (!filter.to || entry.entry_date <= filter.to) && (!filter.category || entry.category === filter.category || (filter.category === "transporte" && entry.category === "terceiros") || (filter.category === "mo" && entry.category === "mao_obra")) && (!query || normalizePurchaseText(entry.description ?? "").includes(query)));
}