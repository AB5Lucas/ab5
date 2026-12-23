/**
 * Custo de EPI por obra pela movimentação do Valida (de out/2026 em diante), no lugar do relatório de compras.
 * - Estoque de obra (MARS, SUZANO, TRÊS CORAÇÕES…): custa o que CHEGA nele (transferência ou compra entregue lá); o que é
 *   transferido para fora volta como crédito. A entrega ao funcionário feita desse estoque não custa de novo.
 * - Estoque central (INDUSTRIA = CD, AB5): custa o que SAI, para o cliente em que a pessoa estava escalada no dia.
 * - Inventário, ajuste de estoque e devolução nunca são custo.
 * O Valida não tem preço: usa o preço médio das compras do mesmo código até o mês.
 */
import { clientFromCcName, type CcItem } from "./purchases";
import { validaQty, type ValidaRawMove } from "./valida-epi";

export const EPI_COST_FROM = "2026-10";
export const EPI_CC_PREFIX = "EPI:";
export const EPI_BY_MOVEMENT_REASON = "EPI: custo pela movimentação do Valida";
export const isEpiCode = (code: string) => /^EP\d/i.test(code.trim());
/** Compras só perde o EPI do mês quando o custo desse mês pelo Valida já existe (senão o mês ficaria sem custo). */
export const epiReplacedByMovement = (code: string, ccCode: string, ym: string, epiMonths: Set<string>) =>
  !ccCode.startsWith(EPI_CC_PREFIX) && epiMonths.has(ym) && isEpiCode(code);

/** Rotina do dia encerrada: a execução mais nova terminou bem, ou já falhou 8 vezes (não insiste até amanhã). runs = mais nova primeiro. */
export const epiRunDone = (runs: { ok: boolean }[]) => !!runs[0]?.ok || runs.filter((r) => !r.ok).length >= 8;

export type ValidaDelivery = { data_entrega: string; epi: string; funcionario: string | null; funcionario_cpf: string | null };
export type EpiClient = { id: string; name: string; prefix: string | null };
export type EpiCostLine = { ym: string; cc: string; name: string; amount: number; items: CcItem[] };
export type EpiCostResult = { lines: EpiCostLine[]; semPreco: { ym: string; codigo: string; item: string; qtd: number }[]; semCodigo: string[]; semObra: string[]; semCliente: string[] };

const CENTRAL = new Set(["INDUSTRIA", "AB5"]);
const HOME = "INDUSTRIA";
// General Mills virou Três Corações (o Valida escreve "GENERAL MILSS").
const ALIAS: Record<string, string> = { MARS: "MARS MM", "GENERAL MILSS": "TRÊS CORAÇÕES", "GENERAL MILLS": "TRÊS CORAÇÕES" };
const clean = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
const up = (v: unknown) => clean(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const minute = (s: string) => s.slice(0, 16);

/** Preço médio ponderado das compras até o mês; sem compra até lá, o da primeira compra seguinte. */
export function epiPrices(rows: { ym: string; code: string; qty: number; amount: number }[]) {
  const by = new Map<string, { ym: string; qty: number; amount: number }[]>();
  for (const r of rows) if (r.qty > 0 && r.amount > 0) by.set(r.code, [...(by.get(r.code) ?? []), r]);
  return (code: string, ym: string): number | null => {
    const all = by.get(code);
    if (!all) return null;
    let use = all.filter((x) => x.ym <= ym);
    if (!use.length) { const first = all.map((x) => x.ym).sort()[0]; use = all.filter((x) => x.ym === first); }
    return use.reduce((s, x) => s + x.amount, 0) / use.reduce((s, x) => s + x.qty, 0);
  };
}

/** Cliente da pessoa no dia. No Pátio (ou sem escala) vale a próxima obra em até 15 dias, depois a última em até 30. */
export function clientOnDay(days: { date: string; client: string }[] | undefined, date: string, yard: string | null): string | null {
  if (!days?.length) return null;
  const gap = (d: string) => (Date.parse(d) - Date.parse(date)) / 86400_000;
  const work = days.filter((d) => d.client !== yard);
  const near = (list: typeof days) => [...list].sort((a, b) => Math.abs(gap(a.date)) - Math.abs(gap(b.date)))[0]?.client;
  return near(work.filter((d) => gap(d.date) === 0)) ?? near(work.filter((d) => gap(d.date) > 0 && gap(d.date) <= 15))
    ?? near(work.filter((d) => gap(d.date) < 0 && gap(d.date) >= -30)) ?? near(days.filter((d) => Math.abs(gap(d.date)) <= 30)) ?? null;
}

export function epiCostLines(p: {
  moves: ValidaRawMove[]; deliveries: ValidaDelivery[]; codeByName: Map<string, string>;
  price: (code: string, ym: string) => number | null; clients: EpiClient[];
  /** Centros de custo do relatório de compras (para achar o CC de um departamento, ex.: PARADA 26-27). */
  ccs: { code: string; name: string | null }[];
  personClient: (cpf: string, date: string) => string | null;
}): EpiCostResult {
  const byName = (name: string) => { const id = clientFromCcName(ALIAS[up(name)] ?? name, p.clients); return p.clients.find((c) => c.id === id && c.prefix) ?? null; };
  const home = byName(HOME);
  const handed = new Map<string, ValidaDelivery[]>();
  for (const d of p.deliveries) { const k = `${minute(d.data_entrega)}|${clean(d.epi)}`; handed.set(k, [...(handed.get(k) ?? []), d]); }
  const inv = (m: ValidaRawMove) => /invent[áa]rio de estoque #\d+/i.test(m.observacao ?? "");
  const isIn = (m: ValidaRawMove) => Number(m.operacao) === 1;
  const central = (m: ValidaRawMove) => CENTRAL.has(up(m.centrodecusto));
  // "Determinação para obra" às vezes é lançada como par saída/entrada no mesmo minuto: aí é uma transferência.
  const pairKey = (m: ValidaRawMove) => `${minute(m.data_movimentacao)}|${clean(m.epi)}|${Math.abs(validaQty(m.quantidade))}`;
  const arrivals = new Set(p.moves.filter((m) => isIn(m) && !central(m) && up(m.motivo).startsWith("DETERMINACAO")).map(pairKey));

  const acc = new Map<string, { ym: string; cc: string; name: string; code: string; desc: string; qty: number }>();
  const semCodigo = new Set<string>(), semObra = new Set<string>(), semCliente = new Set<string>();
  for (const m of p.moves) {
    const ym = m.data_movimentacao.slice(0, 7), date = m.data_movimentacao.slice(0, 10), why = up(m.motivo), desc = clean(m.epi);
    if (ym < EPI_COST_FROM || inv(m) || why.startsWith("AJUSTE")) continue;
    const transfer = why.startsWith("TRANSFERENCIA") || (why.startsWith("DETERMINACAO") && !isIn(m) && arrivals.has(pairKey(m)));
    let sign = 1, client: EpiClient | null = null, cc: string | null = null;
    if (central(m)) {
      if (isIn(m) || transfer) continue;
      if (why === "DISTRIBUICAO") {
        const d = handed.get(`${minute(m.data_movimentacao)}|${desc}`)?.shift();
        const id = d ? p.personClient(String(d.funcionario_cpf ?? "").replace(/\D/g, ""), date) : null;
        client = p.clients.find((c) => c.id === id && c.prefix) ?? null;
        if (!client) semObra.add(clean(d?.funcionario) || `Entrega de ${desc} em ${date}`);
      } else client = byName(m.observacao ?? "");
      client ??= home; // sem obra conhecida, fica na Indústria (de onde saiu)
    } else {
      if (isIn(m) ? !/^(COMPRA|TRANSFERENCIA|DETERMINACAO)/.test(why) : !transfer) continue;
      sign = isIn(m) ? 1 : -1;
      client = byName(m.centrodecusto ?? "");
      const dept = up(m.departamento);
      if (client && dept) cc = p.ccs.find((c) => c.code.startsWith(client!.prefix!) && up(c.name) === dept)?.code ?? null;
    }
    const code = p.codeByName.get(desc);
    if (!code) { semCodigo.add(desc); continue; }
    if (!isEpiCode(code)) continue; // ferramenta, rádio e consumo seguem pelas compras
    if (!client) { semCliente.add(clean(m.centrodecusto)); continue; }
    cc ??= `${client.prefix}999`;
    const k = `${ym}|${cc}|${code}`;
    const a = acc.get(k) ?? { ym, cc, name: client.name, code, desc, qty: 0 };
    a.qty += sign * Math.abs(validaQty(m.quantidade));
    acc.set(k, a);
  }
  const lines = new Map<string, EpiCostLine>(), semPreco: EpiCostResult["semPreco"] = [];
  for (const [, a] of [...acc].sort(([x], [y]) => x.localeCompare(y))) {
    if (!a.qty) continue;
    const unit = p.price(a.code, a.ym);
    if (unit === null) { semPreco.push({ ym: a.ym, codigo: a.code, item: a.desc, qtd: a.qty }); continue; }
    const amount = Math.round(a.qty * unit * 100) / 100;
    if (!amount) continue;
    const k = `${a.ym}|${a.cc}`;
    const l = lines.get(k) ?? { ym: a.ym, cc: EPI_CC_PREFIX + a.cc, name: `EPI ${a.name}${a.cc.endsWith("999") ? "" : ` · ${p.ccs.find((c) => c.code === a.cc)?.name ?? a.cc}`} (movimentação do Valida)`, amount: 0, items: [] };
    l.items.push({ code: a.code, desc: a.desc, qty: a.qty, amount, date: null });
    l.amount = Math.round((l.amount + amount) * 100) / 100;
    lines.set(k, l);
  }
  return { lines: [...lines.values()], semPreco, semCodigo: [...semCodigo], semObra: [...semObra], semCliente: [...semCliente] };
}
