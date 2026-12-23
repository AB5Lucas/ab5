/**
 * Regras puras do estoque do almoxarifado (migração 0238): rótulos, leitura de planilha, layout do modelo 3D e
 * indicadores do painel. O banco decide saldo e custo (alm_stock_apply); aqui só se apresenta.
 */

export const ITEM_KINDS = ["consumo", "ferramenta", "equipamento", "epi"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
export const KIND_LABEL: Record<ItemKind, string> = { consumo: "Consumo", ferramenta: "Ferramenta", equipamento: "Equipamento", epi: "EPI" };

export const MOVEMENT_LABEL: Record<string, string> = {
  entrada: "Entrada", saida: "Saída", transf_saida: "Transferência (saída)", transf_entrada: "Transferência (entrada)", ajuste: "Ajuste de inventário",
  caixa_saida: "Para caixa de ferramentas", caixa_retorno: "Volta da caixa", manut_saida: "Enviado à manutenção", manut_retorno: "Volta da manutenção", perda: "Perda",
};
export const ORIGIN_LABEL: Record<string, string> = {
  manual: "Manual", compra: "Compra", requisicao: "Requisição", epi: "Entrega de EPI", transferencia: "Transferência", inventario: "Inventário",
  importacao: "Planilha", valida: "Valida EPI", caixa: "Caixa de ferramentas", manutencao: "Manutenção", perda: "Perda",
};
export const LOSS_KINDS = ["perda", "quebra", "furto"] as const;
export const LOSS_LABEL: Record<string, string> = { perda: "Perda", quebra: "Quebra", furto: "Furto", descarte: "Descarte (sem conserto)" };

export const brl = (v: number | null | undefined) => Number(v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const fmtQty = (v: number | string | null | undefined) => Number(v ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 3 });

/** "1.234,56", "1234.56", "R$ 12,00" ou número → número (NaN se vazio/inválido). */
export function parseNumberBR(v: unknown): number {
  if (typeof v === "number") return v;
  let s = String(v ?? "").replace(/[R$\s]/g, "");
  if (!s) return NaN;
  if (s.includes(",") || /^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  return Number(s);
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
function getter(row: Record<string, unknown>) {
  const m = new Map(Object.entries(row).map(([k, v]) => [norm(k), v]));
  return (...keys: string[]) => { for (const k of keys) { const v = m.get(k); if (v !== undefined && v !== null && String(v).trim() !== "") return v; } return undefined; };
}

/** Tipo do item a partir do texto da planilha ("Ferramenta", "equip.", "EPI"...). */
export function kindFromText(v: unknown, isEpi = false): ItemKind | "" {
  const t = norm(String(v ?? ""));
  if (isEpi || t.startsWith("epi")) return "epi";
  if (t.startsWith("ferr")) return "ferramenta";
  if (t.startsWith("equip") || t.startsWith("maquina")) return "equipamento";
  if (t.startsWith("cons") || t.startsWith("mater")) return "consumo";
  return "";
}

/** Linha da planilha de saldo inicial: Código, Descrição, Quantidade, Custo unitário, Mínimo, Localização. */
export function stockRowFromSheet(row: Record<string, unknown>) {
  const get = getter(row);
  const str = (v: unknown) => (v === undefined ? "" : String(v).trim());
  const num = (v: unknown) => { const n = parseNumberBR(v); return Number.isFinite(n) ? n : null; };
  return {
    code: str(get("codigo", "cod", "sku")),
    name: str(get("descricao", "nome", "item", "produto")),
    qty: num(get("quantidade", "qtd", "saldo", "estoque")) ?? 0,
    unit_cost: num(get("custounitario", "custo", "valorunitario", "precounitario", "customedio")),
    min_qty: num(get("minimo", "estoqueminimo", "qtdminima")),
    location: str(get("localizacao", "local", "endereco", "posicao")).toUpperCase(),
  };
}

export type Loc = { id: string; warehouse_id: string; aisle: string; bay: number; level: number; code: string };

/** Medidas do modelo 3D (metros): estante 1,0 de largura × 0,6 de fundo, nível 0,5; rua 1,8 entre fileiras. */
export const LAYOUT = { bayW: 1, depth: 0.6, levelH: 0.5, aisleGap: 1.8 } as const;

/** Posição do centro de cada posição (rua = fileira no eixo z, estante = x, nível = y) e o tamanho do galpão. */
export function warehouseLayout(locs: Loc[]) {
  const aisles = [...new Set(locs.map((l) => l.aisle))].sort();
  const bays = Math.max(0, ...locs.map((l) => l.bay));
  const levels = Math.max(0, ...locs.map((l) => l.level));
  const width = bays * LAYOUT.bayW, length = aisles.length * (LAYOUT.depth + LAYOUT.aisleGap);
  const pos = new Map<string, { x: number; y: number; z: number }>();
  for (const l of locs) {
    const a = aisles.indexOf(l.aisle);
    pos.set(l.id, {
      x: (l.bay - 0.5) * LAYOUT.bayW - width / 2,
      y: (l.level - 0.5) * LAYOUT.levelH,
      z: a * (LAYOUT.depth + LAYOUT.aisleGap) - length / 2 + LAYOUT.depth / 2,
    });
  }
  return { aisles, bays, levels, width, length, pos };
}

export type StockRow = { warehouse_id: string; item_id: string; qty: number; min_qty: number | null; location_id: string | null };
export type ItemRow = { id: string; name: string; code: string | null; unit: string; kind: ItemKind; avg_cost: number; min_qty: number | null; active: boolean; cd_spot?: unknown };

/** Mínimo vale o do almoxarifado; sem ele, o padrão do item. Abaixo = saldo menor que o mínimo (mínimo > 0). */
export const effectiveMin = (s: Pick<StockRow, "min_qty">, it?: Pick<ItemRow, "min_qty"> | null) => Number(s.min_qty ?? it?.min_qty ?? 0);
export const isBelowMin = (s: Pick<StockRow, "qty" | "min_qty">, it?: Pick<ItemRow, "min_qty"> | null) => { const m = effectiveMin(s, it); return m > 0 && Number(s.qty) < m; };

export type MoveRow = { at: string; kind: string; delta: number; total: number; client_id: string | null; work_id: string | null; item_id: string; warehouse_id: string };

/** Saídas ao consumo: baixa para cliente (saída comum, requisição, EPI, perda). Transferência, caixa e manutenção não são consumo. */
export const isConsumption = (m: Pick<MoveRow, "kind">) => m.kind === "saida" || m.kind === "perda";

export function stockValue(stock: StockRow[], items: Map<string, Pick<ItemRow, "avg_cost">>) {
  return stock.reduce((s, r) => s + Number(r.qty) * Number(items.get(r.item_id)?.avg_cost ?? 0), 0);
}

/** Patrimônio (saldo × custo médio) de um conjunto de saldos, separado em peças (consumo, ferramentas, equipamentos) e EPIs. */
export function patrimonySplit(stock: StockRow[], items: Map<string, Pick<ItemRow, "avg_cost" | "kind">>) {
  let pecas = 0, epis = 0;
  for (const r of stock) {
    const it = items.get(r.item_id); const v = Number(r.qty) * Number(it?.avg_cost ?? 0);
    if (it?.kind === "epi") epis += v; else pecas += v;
  }
  return { pecas, epis, total: pecas + epis };
}

/**
 * Resumo de quantidades por tipo de item: "dentro" = saldo no almoxarifado de referência; "fora" = o resto
 * (saldo dos outros almoxarifados, ferramentas em caixas e itens em manutenção ainda não retornados).
 */
export function quantitySummary(dentro: { item_id: string; qty: number }[], fora: { item_id: string; qty: number }[], items: Map<string, Pick<ItemRow, "kind">>) {
  const rows = new Map<ItemKind, { dentro: number; fora: number }>(ITEM_KINDS.map((k) => [k, { dentro: 0, fora: 0 }]));
  const add = (list: { item_id: string; qty: number }[], side: "dentro" | "fora") => {
    for (const r of list) { const k = items.get(r.item_id)?.kind; const q = Number(r.qty); if (k && q > 0) rows.get(k)![side] += q; }
  };
  add(dentro, "dentro"); add(fora, "fora");
  return rows;
}

/** Valor das saídas de consumo por mês (yyyy-mm) e por cliente, em ordem decrescente. */
export function consumption(moves: MoveRow[], since: string) {
  const months = new Map<string, number>(); const byClient = new Map<string, number>();
  for (const m of moves) {
    if (!isConsumption(m)) continue;
    const mo = m.at.slice(0, 7); months.set(mo, (months.get(mo) ?? 0) + Number(m.total));
    if (m.at >= since) { const k = m.client_id ?? ""; byClient.set(k, (byClient.get(k) ?? 0) + Number(m.total)); }
  }
  return { months, byClient: [...byClient.entries()].sort((a, b) => b[1] - a[1]) };
}

/** Últimos n meses (yyyy-mm), do mais antigo ao atual. */
export function lastMonths(today: string, n: number) {
  const [y, m] = today.split("-").map(Number) as [number, number];
  return Array.from({ length: n }, (_, i) => { const d = new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1)); return d.toISOString().slice(0, 7); });
}

/** Busca simples: todas as palavras precisam aparecer (sem acento, sem caixa). */
export function matches(text: string, q: string) {
  const t = norm(text); return norm(q) === "" || q.split(/\s+/).filter(Boolean).every((w) => t.includes(norm(w)));
}

/** Número digitado no campo (vírgula ou ponto decimal) → number (NaN se vazio). */
export const num = (s: string) => (s.trim() === "" ? NaN : Number(s.trim().replace(",", ".")));
