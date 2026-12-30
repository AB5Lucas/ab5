/** Compras por centro de custo: leitura do relatório e rateio entre serviços. */
export type CcItem = { code: string; desc: string; qty: number; amount: number; date?: string | null };
export type CcLine = { cc: string; name: string; amount: number; items: CcItem[] };
/** altPrefixes: outros prefixos de CC do mesmo cliente (clients.cc_alt_prefixes; ex.: 2111 GENERAL MILLS = Três Corações). */
export type PClient = { id: string; prefix: string | null; altPrefixes?: string[] };
/** stock: serviço fictício "Almoxarifado" do cliente (works.is_stock). */
/** noSplit: serviço que só guarda uma entrada de saldo do cliente (MARS): nunca entra no rateio. */
/** lastMove: data do último RDO ou da última escala do serviço (works_last_move), para o cliente sem movimentação no mês. */
export type PWork = { id: string; client_id: string; suffix: string | null; stock?: boolean; noSplit?: boolean; lastMove?: string | null };
export const STOCK_REASON = "Nenhum serviço do cliente com movimentação no mês";
export const STOCK_WORK_NAME = "Almoxarifado";
export type Direction = { client_id?: string | null; work_id?: string | null };
export type Allocation = { status: "launched" | "pending"; reason: string | null; parts: { work_id: string; amount: number }[] };

const num = (v: unknown) => (typeof v === "number" ? v : Number(String(v ?? "").replace(/\./g, "").replace(",", ".")) || 0);

/** Data de uma célula identificada pelo cabeçalho, nunca a data de emissão do relatório. */
function rowDate(c: unknown): string | null {
    if (c instanceof Date && !isNaN(c.getTime())) return c.toISOString().slice(0, 10);
    if (typeof c === "number" && Number.isFinite(c)) return new Date(Date.UTC(1899, 11, 30) + c * 86400000).toISOString().slice(0, 10);
    if (typeof c === "string") {
      const m = c.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
      if (m) return `${m[3]}-${m[2]}-${m[1]}`;
      if (/^\d{4}-\d{2}-\d{2}$/.test(c)) return c;
    }
  return null;
}

/** Categorias exibidas no filtro de itens de Compras. */
export const PURCHASE_CATEGORIES = [
  { key: "mo", label: "Mão de obra" },
  { key: "materiais", label: "Materiais" },
  { key: "ferramentas", label: "Ferramentas" },
  { key: "transporte", label: "Transporte" },
  { key: "andaimes", label: "Andaimes" },
] as const;
export type PurchaseCategory = (typeof PURCHASE_CATEGORIES)[number]["key"];

export function isIndustryClient(name?: string | null): boolean {
  return (name ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase() === "INDUSTRIA";
}

/** Classificação financeira, compartilhada pela lista e pelos lançamentos. */
export function purchaseCategory(code: string, industry = false): PurchaseCategory {
  return industry && ["AE00004", "CBBC279", "AE00001"].includes(code.trim().toUpperCase()) ? "andaimes" : "materiais";
}

export type PurchaseItemEntry = { work_id: string; category: PurchaseCategory; amount: number; description: string; split_group: string | null; split_total: number | null; split_note: string | null; entry_date: string };

/** Reusa os destinos do CC e as mesmas horas, arredondando o último destino de cada item. */
export function purchaseItemEntries(items: CcItem[], total: number, allocation: Allocation, hours: Map<string, number>, industryWorkIds: Set<string>, date: string, uuid: () => string = () => crypto.randomUUID()): PurchaseItemEntry[] {
  if (!items.length) throw new Error("Compra sem itens: sincronize o relatório ABCOM003 novamente.");
  const expected = Math.round(total * 100);
  const amounts = items.map((item) => Math.round(Number(item.amount) * 100));
  const sum = amounts.reduce((a, b) => a + b, 0);
  if (!Number.isFinite(expected) || amounts.some((v) => !Number.isFinite(v)) || Math.abs(expected - sum) > 1) throw new Error("Total dos itens não confere com o centro de custo.");
  const last = amounts.length - 1;
  amounts[last] = (amounts[last] ?? 0) + expected - sum;
  const ids = allocation.parts.map((p) => p.work_id);
  return items.flatMap((item, i) => {
    const amount = (amounts[i] ?? 0) / 100;
    const group = ids.length > 1 ? uuid() : null;
    const description = `${item.code} · ${item.desc} · Qtd ${Number(item.qty).toLocaleString("pt-BR")}`;
    return split(amount, ids, hours).map((part) => ({
      ...part, category: purchaseCategory(item.code, industryWorkIds.has(part.work_id)), description,
      entry_date: item.date ?? date, split_group: group, split_total: group ? amount : null,
      split_note: group ? "Rateio por hora trabalhada" : null,
    }));
  });
}

/**
 * Nota de serviço de um PJ ligado a um colaborador (29/12): dentro do cliente do centro de custo, vai só para os
 * serviços em que o próprio PJ teve horas no mês, na proporção delas. Sem horas dele nesse cliente, fica o rateio
 * de sempre (devolve null).
 */
export function pjPersonAllocation(parts: { work_id: string }[], personHours: Map<string, number>, works: PWork[]): { allocation: Allocation; hours: Map<string, number> } | null {
  const clientOf = new Map(works.map((w) => [w.id, w.client_id] as const));
  const clients = new Set(parts.map((p) => clientOf.get(p.work_id)).filter(Boolean));
  const mine = [...personHours].filter(([wid, h]) => h > 0 && clients.has(clientOf.get(wid)));
  if (!mine.length) return null;
  return { allocation: { status: "launched", reason: null, parts: mine.map(([work_id]) => ({ work_id, amount: 0 })) }, hours: new Map(mine) };
}

/** Relatório "Compras de Produtos por Centro de Custo" (ABCOM003). */
export function parsePurchaseReport(rows: unknown[][]): CcLine[] {
  return parsePurchaseReportChecked(rows).lines;
}

/**
 * Como parsePurchaseReport, mas com opts.lenient um CC cujo "Total C/C" não bate com a soma dos itens não
 * interrompe o arquivo: fica fora de lines (não lança nada) e vai para issues com os dois valores.
 */
export function parsePurchaseReportChecked(rows: unknown[][], opts: { lenient?: boolean } = {}): { lines: CcLine[]; issues: { cc: string; message: string }[] } {
  const issues: { cc: string; message: string }[] = [];
  const bad = new Set<string>();
  const normalize = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  type Columns = { code: number; desc: number; qty: number; total: number; date?: number };
  let columns: Columns | null = null;
  let anchors: { qty: number; total: number } | null = null;
  const abcom = rows.some((r) => r.some((c) => normalize(c) === "abcom003"));
  const error = (detail: string) => new Error(`ABCOM003: ${detail}. Importação interrompida para evitar valores incorretos.`);
  const numeric = (v: unknown) => (typeof v === "number" && Number.isFinite(v)) || (typeof v === "string" && /^-?(?:R\$\s*)?\d[\d.,]*$/.test(v.trim()));
  const value = (v: unknown) => num(typeof v === "string" ? v.replace(/R\$\s*/g, "").trim() : v);
  const map = new Map<string, CcLine>();
  let cur: CcLine | null = null;
  let ccSeen = false;
  for (const [rowIndex, r] of rows.entries()) {
    const cells = r.map((c) => (typeof c === "string" ? c.trim() : c));
    const labels = cells.map(normalize);
    const qty = labels.findIndex((c) => /^(quantidade|qtde|qtd|quant)$/.test(c));
    const total = labels.findIndex((c) => /^(valortotal|vlrtotal|vrtotal|total|totalitem|valortotalitem)$/.test(c));
    if (qty >= 0 && total >= 0) {
      const code = labels.findIndex((c) => /^(codigo|cod|codproduto|codigoproduto|codigodoproduto|produto)$/.test(c));
      const desc = labels.findIndex((c) => /^(descricao|descricaoproduto|descricaodoproduto|nomeproduto)$/.test(c));
      const date = labels.findIndex((c) => /^(data|datacompra|dataemissao|dtcompra|dtemissao)$/.test(c));
      anchors = { qty, total };
      columns = code >= 0 && desc >= 0 ? { code, desc, qty, total, ...(date >= 0 ? { date } : {}) } : null;
      if (!columns && !abcom) throw error("cabeçalho incompleto: faltam Código/Produto e Descrição");
      continue;
    }
    // Linha do centro de custo: o rótulo pode vir sozinho ("Centro Custo:" | "2118001" | "OBRA") ou junto com o
    // código/nome na mesma célula ("Centro Custo: 1001001 - PINTURA PO"), conforme o relatório exportado.
    const ccIdx = labels.findIndex((c) => /^(centrodecusto|centrocusto|ccusto)/.test(c) && !/^(centrodecusto|centrocusto)total/.test(c));
    if (ccIdx >= 0) {
      const raw = String(cells[ccIdx] ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const inline = raw.replace(/^\s*(centro\s*(de\s*)?custo|c\.?\s*custo)\s*:?\s*/i, "");
      const rest = [inline, ...cells.slice(ccIdx + 1).map((c) => String(c ?? "").trim())].filter((c) => c !== "");
      const first = rest[0] ?? "";
      const m = first.match(/^(\d{3,})\s*[-–:]?\s*(.*)$/);
      const cc = m ? m[1]! : "";
      if (!cc) { cur = null; continue; }
      const name = (m?.[2] || rest[1] || "").trim();
      cur = map.get(cc) ?? { cc, name, amount: 0, items: [] };
      map.set(cc, cur);
      ccSeen = true;
      continue;
    }
    // ABCOM003 de alguns meses traz a linha do CC sem o rótulo: só o código (7 dígitos) e o nome.
    if (abcom && anchors) {
      const occ = cells.filter((c) => c !== "" && c != null);
      const m = occ.length >= 1 && occ.length <= 3 ? String(occ[0]).trim().match(/^(\d{7})(?:\s*[-–:]\s*|\s+)?(.*)$/) : null;
      if (m && occ.slice(1).every((c) => typeof c === "string" && !numeric(c))) {
        const cc = m[1]!;
        const name = (m[2] || String(occ[1] ?? "")).trim();
        cur = map.get(cc) ?? { cc, name, amount: 0, items: [] };
        map.set(cc, cur);
        ccSeen = true;
        continue;
      }
    }
    if (!cur) {
      // Item depois do "Total C/C" sem um novo "Centro Custo": nunca soma no CC anterior.
      if (ccSeen && columns && /^[A-Z0-9]{3,}$/i.test(String(cells[columns.code] ?? "")) && numeric(cells[columns.total])) {
        const detail = `item ${String(cells[columns.code])} na linha ${rowIndex + 1} sem centro de custo reconhecido`;
        if (!opts.lenient) throw error(detail);
        issues.push({ cc: "?", message: detail });
      }
      continue;
    }
    if (labels.some((c) => c === "totalcc" || c === "totalcentrocusto")) {
      const subtotal = cells.filter(numeric);
      if (subtotal.length !== 1 || Math.abs(cur.amount - value(subtotal[0])) > 0.011) {
        const fmt = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
        const detail = `total do CC ${cur.cc} não confere na linha ${rowIndex + 1} (itens lidos ${fmt(cur.amount)} em ${cur.items.length} itens; relatório ${subtotal.length === 1 ? fmt(value(subtotal[0])) : "sem valor único"})`;
        if (!opts.lenient) throw error(detail);
        issues.push({ cc: cur.cc, message: detail });
        bad.add(cur.cc);
      }
      cur = null;
      continue;
    }
    // O exportador ABCOM003 omite Código/Descrição e mescla cabeçalhos em
    // posições diferentes dos dados. Resolve o layout pelos dois rótulos e
    // pelas quatro células do item, sem assumir números fixos de coluna.
    if (!columns && anchors && abcom) {
      const occupied = cells.map((v, i) => ({ v, i })).filter(({ v }) => v !== "" && v != null);
      if (occupied.length !== 4 || !/^[A-Z0-9]{3,}$/i.test(String(occupied[0]?.v)) || typeof occupied[1]?.v !== "string" || !numeric(occupied[2]?.v) || !numeric(occupied[3]?.v)) continue;
      const [code, desc, q, t] = occupied;
      if (!code || !desc || !q || !t) continue;
      if (Math.abs(q.i - anchors.qty) > 2 || Math.abs(t.i - anchors.total) > 2 || q.i >= t.i) throw error(`colunas ambíguas na linha ${rowIndex + 1}`);
      columns = { code: code.i, desc: desc.i, qty: q.i, total: t.i };
    }
    if (!columns) {
      if (cells.some(numeric) && cells.some((c) => typeof c === "string" && /^[A-Z]+\d{3,}$/i.test(c))) throw error("cabeçalho Quantidade e Valor Total não encontrado");
      continue;
    }
    const code = String(cells[columns.code] ?? "");
    if (!/^[A-Z0-9]{3,}$/i.test(code)) continue;
    if (!numeric(cells[columns.qty]) || !numeric(cells[columns.total]) || !String(cells[columns.desc] ?? "").trim()) throw error(`item ${code} inválido na linha ${rowIndex + 1}`);
    const it = { code, desc: String(cells[columns.desc]).trim(), qty: value(cells[columns.qty]), amount: value(cells[columns.total]), date: columns.date == null ? null : rowDate(cells[columns.date]) };
    cur.items.push(it);
    cur.amount = Math.round((cur.amount + it.amount) * 100) / 100;
  }
  if (!anchors) throw error("cabeçalho Quantidade e Valor Total não encontrado");
  return { lines: [...map.values()].filter((l) => l.amount !== 0 && !bad.has(l.cc)), issues };
}

/** Mês de referência pelo fim do período do nome do arquivo (ex.: 01.10.2026-22.10.2026.xls). */
export function purchaseFileMonth(name: string): { ym: string; end: string } | null {
  const m = name.match(/(\d{2})\.(\d{2})\.(\d{4})\s*-\s*(\d{2})\.(\d{2})\.(\d{4})/);
  if (!m) return null;
  return { ym: `${m[6]}-${m[5]}`, end: `${m[6]}-${m[5]}-${m[4]}` };
}

function split(total: number, all: string[], hours: Map<string, number>) {
  const sum0 = all.reduce((a, id) => a + (hours.get(id) ?? 0), 0);
  // Com horas no mês, serviço sem hora não recebe lançamento (antes ficava uma linha de R$ 0,00).
  const ids = sum0 > 0 ? all.filter((id) => (hours.get(id) ?? 0) > 0) : all;
  const w = ids.map((id) => hours.get(id) ?? 0);
  const sum = w.reduce((a, b) => a + b, 0);
  const weights = sum > 0 ? w : ids.map(() => 1);
  const tw = weights.reduce((a, b) => a + b, 0);
  const cents = Math.round(total * 100);
  let used = 0;
  return ids.map((id, i) => {
    const c = i === ids.length - 1 ? cents - used : Math.round((cents * weights[i]!) / tw);
    used += c;
    return { work_id: id, amount: c / 100 };
  });
}

const nameKey = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
/**
 * Cliente pelo nome do centro de custo, quando o prefixo não é de nenhum cliente
 * (ex.: "ALMOXARIFADO PRO LINE" → PROLINE). Só com um único cliente cujo nome (4+ letras, sem espaços/acentos)
 * aparece no nome do CC; o de nome mais longo vence quando um contém o outro.
 */
export function clientFromCcName(ccName: string | null | undefined, clients: { id: string; name: string }[]): string | null {
  const cc = nameKey(ccName ?? "");
  if (!cc) return null;
  const hits = clients.map((c) => ({ id: c.id, key: nameKey(c.name) })).filter((c) => c.key.length >= 4 && cc.includes(c.key));
  const top = hits.filter((h) => !hits.some((o) => o !== h && o.key.length > h.key.length && o.key.includes(h.key)));
  const ids = [...new Set(top.map((h) => h.id))];
  return ids.length === 1 ? ids[0]! : null;
}

/**
 * 1) Direcionamento manual para um serviço: valor total nele.
 * 2) Prefixo + sufixo cadastrados: rateio por horas entre os serviços com esse sufixo.
 * 3) Sem sufixo correspondente: serviços do cliente com movimentação no mês — 1 recebe o total, vários rateiam por horas.
 * 4) Cliente sem serviço com movimentação no mês: vai para o serviço dele que teve movimentação por último (30/12).
 *    Só o cliente que nunca teve serviço com RDO ou escala usa o Almoxarifado (serviço fictício, temporário);
 *    sem Almoxarifado ainda, pendente com STOCK_REASON (o servidor cria o Almoxarifado e refaz).
 * 5) Sem cliente: pendente para direcionamento.
 */
export function allocatePurchase(cc: string, amount: number, clients: PClient[], works: PWork[], hours: Map<string, number>, dir?: Direction): Allocation {
  if (dir?.work_id) return { status: "launched", reason: null, parts: [{ work_id: dir.work_id, amount }] };
  const client = dir?.client_id ? clients.find((c) => c.id === dir.client_id) : clients.find((c) => c.prefix && c.prefix === cc.slice(0, 4)) ?? clients.find((c) => (c.altPrefixes ?? []).includes(cc.slice(0, 4)));
  if (!client) return { status: "pending", reason: "Nenhum cliente com este prefixo", parts: [] };
  const all = works.filter((w) => w.client_id === client.id);
  const stock = all.find((w) => w.stock);
  const own = all.filter((w) => !w.stock && !w.noSplit);
  const suffix = cc.length > 4 ? cc.slice(4) : null;
  if (suffix && !dir?.client_id) {
    const match = own.filter((w) => w.suffix === suffix).map((w) => w.id);
    if (match.length) return { status: "launched", reason: null, parts: split(amount, match, hours) };
  }
  const moving = own.filter((w) => (hours.get(w.id) ?? 0) > 0).map((w) => w.id);
  if (!moving.length) {
    const last = own.filter((w) => w.lastMove).sort((x, y) => String(y.lastMove).localeCompare(String(x.lastMove)) || x.id.localeCompare(y.id))[0];
    if (last) return { status: "launched", reason: "Último serviço do cliente com movimentação (nenhum com movimentação no mês)", parts: [{ work_id: last.id, amount }] };
    if (stock) return { status: "launched", reason: "Almoxarifado do cliente (nenhum serviço com movimentação no mês)", parts: [{ work_id: stock.id, amount }] };
    return { status: "pending", reason: STOCK_REASON, parts: [] };
  }
  return { status: "launched", reason: null, parts: split(amount, moving, hours) };
}
