import { PAYROLL_FROM } from "./payroll-cost";
import * as XLSX from "xlsx";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { DRIVE, graph } from "./industry-sync.server";
import { STOCK_REASON, STOCK_WORK_NAME, allocatePurchase, clientFromCcName, pjPersonAllocation, isIndustryClient, parsePurchaseReportChecked, purchaseFileMonth, purchaseItemEntries, type CcItem, type PClient, type PWork } from "./purchases";
import { assetCategory, clientPurchaseExclusionReason, detectPurchaseAsset, effectivePurchaseCc, exclusionReason, installmentPlan, segmentPlan, hoursSplitBenefit, sideLineCost, SIDE_WORK_ID, splitInstallmentsDue, currentMonthSP, purchaseItemKeys, purchaseDecisionRequired, matchPurchaseDecisions, adjustDecisionAmount, type AssetDecision, type ExclusionRule, type PurchaseItemState } from "./purchase-policy";
import { EPI_BY_MOVEMENT_REASON, EPI_CC_PREFIX, epiReplacedByMovement } from "./valida-epi-cost";
import { purchaseMonthHours } from "./purchase-hours";
import { resolvePurchaseAssetAllocation } from "./purchase-asset-allocation";

type Credentials = { lovableKey: string; excelKey: string };
/**
 * Relatórios de Compras por centro de custo: Compras/04 COMPRAS/05 ANÁLISES E RELATÓRIOS/02 FECHAMENTOS/<ano>/<MM.ano>/
 * (o arquivo do mês fica na pasta do mês ou na subpasta Serviços; as outras subpastas — Indústria, Mars, Yara… — são
 * recortes por cliente e não são lidas, senão o mês teria dois relatórios). Antes era a pasta Compras/RELATÓRIOS.
 */
const FOLDER = "Compras/04 COMPRAS/05 ANÁLISES E RELATÓRIOS/02 FECHAMENTOS";
const MONTH_SUBFOLDER = "serviços";
/** Primeiro mês lido dos relatórios (o que veio antes ficou lançado à mão nos serviços; ler de novo duplicaria custos). */
const PURCHASE_START = "2026-10";
const enc = (p: string) => p.split("/").map(encodeURIComponent).join("/");

function monthRange(ym: string) {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, "0")}` };
}

/** Resolve each person/day using the same attendance rules as Results. */
export async function monthHours(ym: string) {
  const { from, to } = monthRange(ym);
  async function all<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
    const rows: T[] = [];
    for (let page = 0; ; page++) {
      const { data, error } = await query(page * 1000, page * 1000 + 999);
      if (error) throw error;
      rows.push(...(data ?? []));
      if (!data || data.length < 1000) return rows;
    }
  }
  const [works, rows, headers, allocations, supports, daysOff, vacations, leaves, noVtRows] = await Promise.all([
    all((a, b) => supabaseAdmin.from("works").select("id,client_id").order("id").range(a, b)),
    all((a, b) => supabaseAdmin.from("rdo_workforce").select("work_id,collaborator_id,report_date,present,worked_hours").gte("report_date", from).lte("report_date", to).order("id").range(a, b)),
    all((a, b) => supabaseAdmin.from("rdos").select("work_id,report_date").gte("report_date", from).lte("report_date", to).order("id").range(a, b)),
    all((a, b) => supabaseAdmin.from("daily_allocations").select("work_id,collaborator_id,daily_schedules!inner(schedule_date)").gte("daily_schedules.schedule_date", from).lte("daily_schedules.schedule_date", to).order("id").range(a, b)),
    all((a, b) => supabaseAdmin.from("result_support_allocations").select("client_id,collaborator_id").order("client_id").order("collaborator_id").range(a, b)),
    all((a, b) => supabaseAdmin.from("days_off").select("collaborator_id,date,end_date").lte("date", to).or(`end_date.gte.${from},and(end_date.is.null,date.gte.${from})`).order("id").range(a, b)),
    all((a, b) => supabaseAdmin.from("vacations").select("collaborator_id,start_date,end_date").lte("start_date", to).gte("end_date", from).order("id").range(a, b)),
    all((a, b) => supabaseAdmin.from("medical_leaves").select("collaborator_id,start_date,end_date").lte("start_date", to).gte("end_date", from).order("id").range(a, b)),
    all((a, b) => supabaseAdmin.from("daily_status_entries").select("collaborator_id,daily_schedules!inner(schedule_date)").in("box_key", ["folga", "ferias", "afastado", "falta", "atestado", "medico", "interjornada", "licenca", "abono"]).gte("daily_schedules.schedule_date", from).lte("daily_schedules.schedule_date", to).order("id").range(a, b)),
  ]);
  return purchaseMonthHours(works, allocations, rows, headers, supports, { daysOff, vacations, leaves, noVtRows });
}

type PjCode = { code: string; kind: string; desc_match: string | null; target_client_id: string | null; collaborator_id?: string | null };
function pjMatch(r: { pjCodes: Map<string, PjCode>; pjByDesc: PjCode[] }, code: string, desc: string): PjCode | undefined {
  const c = code.trim().toUpperCase();
  const d = desc.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  return r.pjCodes.get(c) ?? (/^S[AP]/.test(c) ? r.pjByDesc.find((x) => d.includes(x.desc_match!.toUpperCase())) : undefined);
}

export async function loadRefs() {
  const [c, w, rules, redirects, saldoIn, pjCodes, epi] = await Promise.all([
    supabaseAdmin.from("clients").select("id, name, cc_prefix, cc_alt_prefixes"),
    supabaseAdmin.from("works").select("id, client_id, cc_suffix, is_stock"),
    supabaseAdmin.from("purchase_exclusion_rules").select("*"),
    supabaseAdmin.from("purchase_cc_redirects").select("*"),
    // Serviços que guardam entrada de saldo do cliente (MARS, chaves SC:): fora do rateio.
    supabaseAdmin.from("mars_sync_items").select("work_id").like("key", "SC:%").not("work_id", "is", null),
    // PJ pela nota (0361): código do relatório → serviço ou reembolso do PJ.
    supabaseAdmin.from("pj_purchase_codes" as never).select("code, kind, desc_match, target_client_id, collaborator_id"),
    // Meses com custo de EPI pela movimentação do Valida: neles o EPI do relatório de compras não é lançado.
    supabaseAdmin.from("purchase_cc_lines").select("ref_month").like("cc_code", `${EPI_CC_PREFIX}%`),
  ]);
  const noSplit = new Set((saldoIn.data ?? []).map((x) => x.work_id as string));
  if (c.error) throw c.error;
  if (w.error) throw w.error;
  if (rules.error) throw rules.error;
  if (redirects.error) throw redirects.error;
  if (epi.error) throw epi.error;
  const clients: PClient[] = (c.data ?? []).map((x) => ({ id: x.id, prefix: x.cc_prefix, altPrefixes: ((x as { cc_alt_prefixes?: string[] | null }).cc_alt_prefixes ?? []) }));
  // Último RDO ou escala de cada serviço: destino da compra do cliente que não teve movimentação no mês.
  const { data: moves, error: me } = await supabaseAdmin.rpc("works_last_move" as never);
  if (me) throw me;
  const lastMove = new Map(((moves ?? []) as { work_id: string; last_date: string }[]).map((m) => [m.work_id, m.last_date]));
  const works: PWork[] = (w.data ?? []).flatMap((x) => x.client_id ? [{ id: x.id, client_id: x.client_id, suffix: x.cc_suffix, stock: !!(x as { is_stock?: boolean }).is_stock, noSplit: noSplit.has(x.id), lastMove: lastMove.get(x.id) ?? null }] : []);
  const industryClients = new Set((c.data ?? []).filter((x) => isIndustryClient(x.name)).map((x) => x.id));
  const industryWorkIds = new Set(works.filter((x) => industryClients.has(x.client_id)).map((x) => x.id));
  return { clients, works, clientNames: new Map((c.data ?? []).map((x) => [x.id, x.name])), industryWorkIds, epiMonths: new Set((epi.data ?? []).map((x) => x.ref_month)), rules: rules.data as ExclusionRule[], redirects: redirects.data,
    // Código de mais de um PJ (SA00045, SPI001C, SA00061): não dá para saber de quem é a nota, fica sem colaborador.
    pjCodes: ((rows) => new Map(rows.map((x) => [x.code.trim().toUpperCase(), rows.filter((y) => y.code === x.code).length > 1 ? { ...x, collaborator_id: null } : x] as const)))(((pjCodes.data ?? []) as PjCode[]).filter((x) => x.code !== "*")),
    // Código ainda não criado (0362): reconhece o PJ pelo nome na descrição de um serviço (SA/SP…).
    pjByDesc: ((pjCodes.data ?? []) as PjCode[]).filter((x) => x.code === "*" && x.desc_match) };
}

/** Almoxarifado do cliente: serviço fictício (is_stock, inativo, fora da aba Serviços) que recebe as compras
 * do cliente enquanto nenhum serviço dele tem movimentação no mês. */
async function ensureStockWork(clientId: string, r: Awaited<ReturnType<typeof loadRefs>>) {
  if (r.works.some((w) => w.client_id === clientId && w.stock)) return;
  const { data: found } = await supabaseAdmin.from("works").select("id").eq("client_id", clientId).eq("is_stock" as never, true as never).limit(1).maybeSingle();
  let id = (found as { id: string } | null)?.id;
  if (!id) {
    const { data, error } = await supabaseAdmin.from("works").insert({ name: STOCK_WORK_NAME, client_id: clientId, active: false, is_stock: true } as never).select("id").single();
    if (error) throw error;
    id = (data as { id: string }).id;
  }
  r.works.push({ id, client_id: clientId, suffix: null, stock: true });
}

/** Apaga os Almoxarifados que ficaram sem nenhum custo (o custo foi realocado para um serviço do cliente). */
export async function cleanupStockWorks() {
  const { data: stocks, error } = await supabaseAdmin.from("works").select("id").eq("is_stock" as never, true as never);
  if (error) throw error;
  let removed = 0;
  for (const w of (stocks ?? []) as { id: string }[]) {
    const { count } = await supabaseAdmin.from("work_entries").select("id", { count: "exact", head: true }).eq("work_id", w.id);
    if (count) continue;
    const { error: de } = await supabaseAdmin.from("works").delete().eq("id", w.id);
    if (!de) removed++;
  }
  return removed;
}

/** Recalcula os lançamentos de uma linha (apaga e recria os gastos dela nos serviços). */
export async function applyLine(lineId: string, refs?: Awaited<ReturnType<typeof loadRefs>>, hoursCache?: Map<string, Map<string, number>>) {
  const { data: line, error } = await supabaseAdmin.from("purchase_cc_lines").select("*").eq("id", lineId).single();
  if (error) throw error;
  const r = refs ?? (await loadRefs());
  // Sem cache de fora (decisão de um item), usa um local: senão cada parcela relia as horas do mês.
  hoursCache ??= new Map();
  let hours = hoursCache?.get(line.ref_month);
  if (!hours) { hours = await monthHours(line.ref_month); hoursCache?.set(line.ref_month, hours); }
  // Linha de EPI do Valida ("EPI:2004999"): mesmo rateio das compras, pelo centro de custo depois do prefixo.
  const epiLine = line.cc_code.startsWith(EPI_CC_PREFIX);
  const ccCode = epiLine ? line.cc_code.slice(EPI_CC_PREFIX.length) : line.cc_code;
  const cc = effectivePurchaseCc(ccCode, r.redirects, !!(line.target_client_id || line.target_work_id));
  let direction = { client_id: line.target_client_id, work_id: line.target_work_id };
  let alloc = allocatePurchase(cc, Number(line.amount), r.clients, r.works, hours, direction);
  // Prefixo de nenhum cliente: identifica o cliente pelo nome do CC (ex.: "ALMOXARIFADO PRO LINE") e direciona a linha.
  if (alloc.status === "pending" && !direction.client_id && !direction.work_id) {
    const byName = clientFromCcName(line.cc_name, [...r.clientNames].map(([id, name]) => ({ id, name })));
    if (byName) {
      direction = { client_id: byName, work_id: null };
      alloc = allocatePurchase(cc, Number(line.amount), r.clients, r.works, hours, direction);
      await supabaseAdmin.from("purchase_cc_lines").update({ target_client_id: byName }).eq("id", line.id);
    }
  }
  // Cliente sem serviço com movimentação: cria o Almoxarifado do cliente (serviço fictício) e lança nele.
  if (alloc.status === "pending" && alloc.reason === STOCK_REASON) {
    const clientId = direction.client_id ?? (r.clients.find((c) => c.prefix === cc.slice(0, 4)) ?? r.clients.find((c) => (c.altPrefixes ?? []).includes(cc.slice(0, 4))))?.id;
    if (clientId) {
      await ensureStockWork(clientId, r);
      alloc = allocatePurchase(cc, Number(line.amount), r.clients, r.works, hours, direction);
    }
  }
  // Ficaria pendente sem decisão própria: reaproveita a última decisão manual do mesmo centro de custo.
  if (alloc.status === "pending" && !line.target_client_id && !line.target_work_id) {
    const { data: prev } = await supabaseAdmin.from("purchase_cc_lines").select("target_client_id, target_work_id")
      .eq("cc_code", line.cc_code).neq("id", line.id).or("target_client_id.not.is.null,target_work_id.not.is.null")
      .order("ref_month", { ascending: false }).limit(1).maybeSingle();
    if (prev) {
      const again = allocatePurchase(cc, Number(line.amount), r.clients, r.works, hours, { client_id: prev.target_client_id, work_id: prev.target_work_id });
      if (again.status === "launched") {
        alloc = { ...again, reason: "Direcionado como na decisão anterior" };
        direction = { client_id: prev.target_client_id, work_id: prev.target_work_id };
        await supabaseAdmin.from("purchase_cc_lines").update({ target_client_id: prev.target_client_id, target_work_id: prev.target_work_id }).eq("id", line.id);
      }
    }
  }
  const { data: decisions, error: de } = await supabaseAdmin.from("purchase_asset_decisions").select("*").eq("purchase_cc_id", line.id);
  if (de) throw de;
  const items = line.items as CcItem[];
  const keys = purchaseItemKeys(items);
  const matched = matchPurchaseDecisions(items, (decisions ?? []) as (AssetDecision & { id: string })[]);
  const states: PurchaseItemState[] = [];
  const entries: (ReturnType<typeof purchaseItemEntries>[number] & { purchase_item_key: string; competence_month: string })[] = [];
  // Source cents must reconcile before classifying or splitting.
  const itemCents = items.map((item) => Math.round(item.amount * 100));
  const delta = Math.round(Number(line.amount) * 100) - itemCents.reduce((a, b) => a + b, 0);
  if (Math.abs(delta) > 1) throw new Error(`Total de itens divergente no CC ${line.cc_code}`);
  if (itemCents.length) itemCents[itemCents.length - 1] = (itemCents[itemCents.length - 1] ?? 0) + delta;
  async function cachedHours(ym: string) {
    const cached = hoursCache?.get(ym);
    if (cached) return cached;
    const h = await monthHours(ym);
    hoursCache?.set(ym, h);
    return h;
  }
  // Horas do próprio PJ por serviço no mês (RDO com presença), para a nota dele seguir onde ele trabalhou.
  const personHoursCache = new Map<string, Map<string, number>>();
  async function personHours(ym: string, collaboratorId: string) {
    const k = `${ym}|${collaboratorId}`;
    let m = personHoursCache.get(k);
    if (!m) {
      const { from, to } = monthRange(ym);
      const { data, error: pe } = await supabaseAdmin.from("rdo_workforce").select("work_id, worked_hours").eq("collaborator_id", collaboratorId).eq("present", true).gte("report_date", from).lte("report_date", to);
      if (pe) throw pe;
      m = new Map();
      for (const x of data ?? []) m.set(x.work_id, (m.get(x.work_id) ?? 0) + Number(x.worked_hours ?? 0));
      personHoursCache.set(k, m);
    }
    return m;
  }
  async function assetAllocation(ym: string, amount: number, dest = direction, destCc = cc) {
    return resolvePurchaseAssetAllocation(ym, amount, destCc, r.clients, r.works, dest, cachedHours);
  }
  for (const [index, original] of items.entries()) {
    const key = keys[index] ?? "";
    const item = { ...original, amount: (itemCents[index] ?? 0) / 100 };
    let decision: AssetDecision | undefined = matched[index];
    if (decision) {
      // Mantém a decisão ligada ao item atual (chave nova) e no valor atual, sem voltar a pendente.
      const adj = decision.mode === "pending" ? decision : adjustDecisionAmount(decision, item.amount);
      if (adj.item_key !== key || adj !== decision) {
        const { error: ue } = await supabaseAdmin.from("purchase_asset_decisions").update({ item_key: key, decided_amount: adj.decided_amount, monthly_amount: adj.monthly_amount }).eq("id", (decision as AssetDecision & { id: string }).id);
        if (ue) throw ue;
      }
      decision = { ...adj, item_key: key };
    }
    const asset = decision ? decision.is_asset : !!detectPurchaseAsset(item);
    const needsDecision = !epiLine && purchaseDecisionRequired(item, decision);
    const targetWork = decision?.target_work_id ?? direction.work_id;
    const targetClient = targetWork ? r.works.find((w) => w.id === targetWork)?.client_id : decision?.target_client_id ?? direction.client_id ?? r.clients.find((c) => c.prefix === cc.slice(0, 4))?.id;
    // PJ pela nota (0361): de out/2026 em diante a nota do PJ (serviço e reembolso) entra nas obras pelo centro de custo;
    // a escala dele deixa de cobrar hora × valor hora no mês com nota (results-engine). Antes disso, regras de sempre.
    const pj = line.ref_month >= PAYROLL_FROM ? pjMatch(r, item.code, item.desc ?? "") : undefined;
    const pjKind = pj?.kind;
    // PJ com cliente fixo (ex.: Cristiano e Julio → MARS): a nota vai para o cliente, rateada pelas horas dos serviços dele.
    const controlled = asset || !!decision || needsDecision || !!pj?.target_client_id;
    const benefit = hoursSplitBenefit(item.code, ccCode, line.ref_month, PAYROLL_FROM);
    // Decisão manual do usuário (destino, parcelas) vale mais que a linha à parte.
    const side = decision ? null : sideLineCost(item.code, line.ref_month, PAYROLL_FROM);
    const reason = epiLine ? null : epiReplacedByMovement(item.code, line.cc_code, line.ref_month, r.epiMonths) ? EPI_BY_MOVEMENT_REASON : pjKind || benefit || side ? null : clientPurchaseExclusionReason(item.code, targetClient ? r.clientNames.get(targetClient) ?? "" : "") ?? (asset || decision ? null : exclusionReason(item.code, r.rules));
    const state: PurchaseItemState = { key, index, asset, status: "launched", reason: null, category: decision?.category ?? (asset ? assetCategory(item) : null), excluded: 0, pending: 0, launched: 0 };
    if (reason) { Object.assign(state, { status: "excluded", reason, excluded: item.amount }); }
    else if (needsDecision || decision?.mode === "pending") {
      Object.assign(state, { status: "pending", reason: decision ? "Decisão do usuário pendente" : "EPI ≥ R$ 20.000: decisão necessária", pending: item.amount });
    } else {
      const plan: { month: string; amount: number; target_work_id?: string | null; target_client_id?: string | null }[] = decision?.mode === "installments"
        ? (decision.segments?.length ? segmentPlan(item.amount, decision.segments) : installmentPlan(item.amount, line.ref_month, decision.months, decision.monthly_amount))
        : [{ month: line.ref_month, amount: item.amount }];
      const itemDirection = decision?.target_work_id || decision?.target_client_id ? { client_id: decision.target_client_id ?? null, work_id: decision.target_work_id ?? null }
        : pj?.target_client_id ? { client_id: pj.target_client_id, work_id: null } : direction;
      const itemCc = effectivePurchaseCc(ccCode, r.redirects, !!(itemDirection.client_id || itemDirection.work_id));
      const planned: typeof entries = [];
      let pendingReason: string | null = null;
      // Parcela só é lançada quando o mês dela chega; as futuras ficam agendadas (numeração do plano completo).
      const split = decision?.mode === "installments" ? splitInstallmentsDue(plan, currentMonthSP()) : { due: plan.map((p, i) => ({ ...p, n: i + 1 })), scheduled: 0, next: null };
      for (const part of split.due) {
        const partIndex = part.n - 1;
        // Trecho com destino próprio (segments) passa por cima do destino da decisão.
        const partDirection = part.target_work_id || part.target_client_id ? { client_id: part.target_client_id ?? null, work_id: part.target_work_id ?? null } : itemDirection;
        const partCc = partDirection === itemDirection ? itemCc : effectivePurchaseCc(ccCode, r.redirects, true);
        const base = side
          ? { allocation: { status: "launched" as const, reason: null, parts: [{ work_id: SIDE_WORK_ID, amount: 0 }] }, hours: new Map([[SIDE_WORK_ID, 1]]) }
          : benefit
          ? await (async () => { const h = await cachedHours(part.month); return { allocation: { status: "launched" as const, reason: null, parts: [...h].filter(([, v]) => v > 0).map(([work_id]) => ({ work_id, amount: 0 })) }, hours: h }; })()
          : controlled ? await assetAllocation(part.month, part.amount, partDirection, partCc) : { allocation: alloc, hours };
        const own = pjKind === "servico" && pj?.collaborator_id && !decision && !side && !benefit ? pjPersonAllocation(base.allocation.parts, await personHours(part.month, pj.collaborator_id), r.works) : null;
        const resolved = own ?? base;
        if (!resolved.allocation.parts.length) { pendingReason = resolved.allocation.reason; break; }
        const portion: CcItem = { ...item, amount: part.amount, date: controlled ? null : item.date ?? null };
        const rows = purchaseItemEntries([portion], part.amount, resolved.allocation, resolved.hours, r.industryWorkIds, monthRange(part.month).from);
        const bRows = benefit ? rows.map((row) => ({ ...row, category: "mao_obra" as typeof row.category, description: `Benefício rateado pelas horas trabalhadas em todos os serviços: ${benefit} · ${row.description}`, split_note: "Rateio pelas horas trabalhadas de todos os serviços no mês" }))
          : side ? rows.map((row) => ({ ...row, category: "mao_obra" as typeof row.category, description: `${side} (linha à parte, CC ${line.cc_name ?? line.cc_code}) · ${row.description}` })) : rows;
        planned.push(...bRows.map((row) => ({ ...row, category: benefit || side ? row.category : decision ? (decision.category === "transporte" ? "terceiros" : decision.category === "mo" ? "mao_obra" : decision.category) as typeof row.category : pjKind === "servico" ? "mao_obra" as typeof row.category : row.category, description: plan.length > 1 ? `${row.description} · Parcela ${partIndex + 1}/${plan.length}` : row.description, purchase_item_key: key, competence_month: part.month })));
      }
      if (pendingReason || (!planned.length && split.due.length)) Object.assign(state, { status: "pending", reason: pendingReason ?? "Sem destino", pending: item.amount });
      else {
        entries.push(...planned);
        state.launched = Math.round((item.amount - split.scheduled) * 100) / 100;
        if (decision?.mode === "installments") Object.assign(state, { scheduled: split.scheduled, parts_launched: split.due.length, parts_total: plan.length, next_month: split.next });
      }
    }
    states.push(state);
  }
  const sum = (field: "excluded" | "pending" | "launched") => states.reduce((a, s) => a + Math.round(s[field] * 100), 0) / 100;
  const pending = sum("pending");
  const scheduled = states.reduce((a, s) => a + Math.round((s.scheduled ?? 0) * 100), 0) / 100;
  const status = pending !== 0 ? "pending" : "launched";
  // Summary and entries are replaced together; a rejected total preserves previous costs.
  const db: SupabaseClient = supabaseAdmin;
  const result = await db.rpc("purchase_apply_policy", { _line: line.id, _entries: entries, _summary: { excluded: sum("excluded"), pending, launched: sum("launched"), scheduled, effective_cc: cc, states, status, reason: pending ? "Itens pendentes de decisão ou destino" : null } });
  if (result.error) throw result.error;
  return status;
}

export async function reprocessPurchases() {
  const refs = await loadRefs();
  const cache = new Map<string, Map<string, number>>();
  const { data, error } = await supabaseAdmin.from("purchase_cc_lines").select("id").order("ref_month");
  if (error) throw error;
  for (const line of data) await applyLine(line.id, refs, cache);
  await cleanupStockWorks();
  return { processed: data.length };
}

/** Lê todos os relatórios da pasta; para cada mês usa o arquivo com o período mais longo. */
export async function executePurchaseSync(c: Credentials, opts: { force?: boolean } = {}) {
  type Entry = { name: string; folder?: unknown; eTag?: string; size?: number };
  const children = async (path: string): Promise<Entry[]> => {
    try { return ((await graph(`${DRIVE}/root:/${enc(path)}:/children?$top=500`, c))?.value ?? []) as Entry[]; }
    catch (e) { if ((e as Error).name === "MissingFile" || /não encontrado/.test((e as Error).message)) return []; throw e; }
  };
  // Ano atual e o anterior (em janeiro o fechamento de dezembro ainda é lido).
  const year = new Date().getFullYear();
  const best = new Map<string, { path: string; name: string; end: string; etag: string | null; size: number | null }>();
  const consider = (dir: string, f: Entry) => {
    if (f.folder || !/\.xlsx?$/i.test(f.name)) return;
    const m = purchaseFileMonth(f.name);
    if (!m || m.ym < PURCHASE_START) return;
    const cur = best.get(m.ym);
    // Período mais longo; empate: .xls (o relatório original do sistema) antes do .xlsx.
    if (!cur || m.end > cur.end || (m.end === cur.end && /\.xls$/i.test(f.name) && !/\.xls$/i.test(cur.name))) best.set(m.ym, { path: `${dir}/${f.name}`, name: f.name, end: m.end, etag: f.eTag ?? null, size: f.size ?? null });
  };
  for (const y of [year - 1, year].filter((y) => y >= Number(PURCHASE_START.slice(0, 4)))) {
    for (const mf of await children(`${FOLDER}/${y}`)) {
      if (!mf.folder || !/^\d{2}\.\d{4}$/.test(mf.name.trim())) continue;
      const dir = `${FOLDER}/${y}/${mf.name}`;
      for (const f of await children(dir)) {
        if (f.folder && f.name.trim().toLowerCase() === MONTH_SUBFOLDER) for (const g of await children(`${dir}/${f.name}`)) consider(`${dir}/${f.name}`, g);
        else consider(dir, f);
      }
    }
  }
  const refs = await loadRefs();
  const hoursCache = new Map<string, Map<string, number>>();
  const out: { ym: string; file: string; launched: number; pending: number; skipped?: boolean; error?: string }[] = [];
  // Arquivo igual ao já lido (mesmo caminho e eTag/tamanho) não é lido de novo; o mês mais novo vem primeiro,
  // e o erro de um mês fica registrado em purchase_sync_files sem impedir os outros.
  const { data: seen } = await supabaseAdmin.from("purchase_sync_files" as never).select("ym, file_path, etag, size, ok");
  const prev = new Map(((seen ?? []) as { ym: string; file_path: string; etag: string | null; size: number | null; ok: boolean }[]).map((x) => [x.ym, x]));
  const log = async (ym: string, f: { path: string; etag: string | null; size: number | null }, ok: boolean, message: string | null) => {
    await supabaseAdmin.from("purchase_sync_files" as never).upsert({ ym, file_path: f.path, etag: f.etag, size: f.size, synced_at: new Date().toISOString(), ok, message } as never, { onConflict: "ym" });
  };
  // Parcelas primeiro: o mês novo lança a parcela dele mesmo com o arquivo sem mudança (o skip por eTag pularia) e mesmo que
  // a leitura dos arquivos seja interrompida pelo limite de tempo do servidor.
  const { data: inst } = await supabaseAdmin.from("purchase_asset_decisions").select("purchase_cc_id").eq("mode", "installments");
  for (const id of new Set((inst ?? []).map((x) => x.purchase_cc_id).filter((x): x is string => !!x))) {
    try { await applyLine(id, refs, hoursCache); } catch (e) { console.error(`Compras parcelas ${id}: ${(e as Error).message}`); }
  }
  for (const [ym, f] of [...best.entries()].sort().reverse()) {
    const p0 = prev.get(ym);
    if (!opts.force && p0?.ok && p0.file_path === f.path && ((f.etag && p0.etag === f.etag) || (!f.etag && f.size != null && p0.size === f.size))) {
      out.push({ ym, file: f.name, launched: 0, pending: 0, skipped: true });
      continue;
    }
    try {
    const file = f.path;
    const buf = await graph(`${DRIVE}/root:/${enc(file)}:/content`, c, true);
    const wb = XLSX.read(new Uint8Array(buf), { cellDates: true });
    const sheetName = wb.SheetNames[0];
    const sheet = sheetName ? wb.Sheets[sheetName] : undefined;
    if (!sheet) throw new Error(`Relatório vazio: ${file}`);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: "" });
    // CC com total divergente fica de fora (sem lançar e sem apagar o que já havia); os demais entram.
    const { lines, issues } = parsePurchaseReportChecked(rows, { lenient: true });
    const { data: existing, error } = await supabaseAdmin.from("purchase_cc_lines").select("id, cc_code, target_client_id, target_work_id, file_path, synced_at, amount, items, status").eq("ref_month", ym).not("cc_code", "like", `${EPI_CC_PREFIX}%`);
    if (error) throw error;
    const keep = new Set([...lines.map((l) => l.cc), ...issues.map((i) => i.cc)]);
    const staleRows = (existing ?? []).filter((e) => !keep.has(e.cc_code));
    // CC que saiu do arquivo: só apaga se não tem decisão nem direcionamento manual; senão zera (sem lançamentos) e guarda as decisões.
    const withDec = new Set<string>();
    if (staleRows.length) {
      const { data: dec, error: dle } = await supabaseAdmin.from("purchase_asset_decisions").select("purchase_cc_id").in("purchase_cc_id", staleRows.map((e) => e.id));
      if (dle) throw dle;
      for (const x of dec ?? []) if (x.purchase_cc_id) withDec.add(x.purchase_cc_id);
    }
    const keepZero = staleRows.filter((e) => withDec.has(e.id) || e.target_client_id || e.target_work_id).map((e) => e.id);
    const stale = staleRows.filter((e) => !keepZero.includes(e.id)).map((e) => e.id);
    if (stale.length) { const d = await supabaseAdmin.from("purchase_cc_lines").delete().in("id", stale); if (d.error) throw d.error; }
    if (keepZero.length) {
      const z = await supabaseAdmin.from("work_entries").delete().in("purchase_cc_id", keepZero); if (z.error) throw z.error;
      const u = await supabaseAdmin.from("purchase_cc_lines").update({ amount: 0, items: [], item_states: [], status: "launched", reason: "CC fora do relatório atual", launched_amount: 0, pending_amount: 0, excluded_amount: 0, file_path: file, synced_at: new Date().toISOString() }).in("id", keepZero);
      if (u.error) throw u.error;
    }
    let launched = 0, pending = 0;
    // Leitura interrompida (limite de ~30 s do servidor) continua de onde parou: o CC já aplicado deste mesmo arquivo nas
    // últimas 12 h, com os mesmos itens, não é refeito. file_path só é gravado depois de os lançamentos do CC entrarem.
    const sig = (amount: unknown, items: CcItem[]) => JSON.stringify([Number(amount), items.map((i) => [i.code, i.desc, Number(i.qty), Number(i.amount), i.date ?? null])]);
    const done = new Map((existing ?? []).filter((e) => !opts.force && e.file_path === file && Date.now() - Date.parse(e.synced_at) < 12 * 3600_000)
      .map((e) => [e.cc_code, { status: e.status, sig: sig(e.amount, (e.items ?? []) as CcItem[]) }]));
    for (const l of lines) {
      const d0 = done.get(l.cc);
      if (d0 && d0.sig === sig(l.amount, l.items)) { if (d0.status === "launched") launched++; else pending++; continue; }
      const { data: row, error: ue } = await supabaseAdmin.from("purchase_cc_lines")
        .upsert({ ref_month: ym, cc_code: l.cc, cc_name: l.name, amount: l.amount, items: l.items, file_path: null }, { onConflict: "ref_month,cc_code" })
        .select("id").single();
      if (ue) throw ue;
      const st = await applyLine(row.id, refs, hoursCache);
      const { error: fe } = await supabaseAdmin.from("purchase_cc_lines").update({ file_path: file, synced_at: new Date().toISOString() }).eq("id", row.id);
      if (fe) throw fe;
      if (st === "launched") launched++; else pending++;
    }
    if (issues.length) {
      const shown = issues.slice(0, 3).map((i) => i.message).join("; ");
      const more = issues.length > 3 ? ` (e mais ${issues.length - 3})` : "";
      const msg = `ABCOM003: ${shown}${more}. O que não conferiu ficou sem lançar; os demais CCs (${lines.length}) foram importados.`;
      out.push({ ym, file: f.name, launched, pending, error: msg });
      await log(ym, f, false, msg);
      // Diagnóstico: começo do arquivo e as linhas em volta do 1º problema (células não vazias com a coluna).
      const firstRow = Number(issues[0]?.message.match(/linha (\d+)/)?.[1] ?? 0);
      const pick = (a: number, b: number) => rows.slice(Math.max(0, a), b).map((r, k) => ({ row: Math.max(0, a) + k + 1, cells: r.map((v, i) => [i, v]).filter(([, v]) => v !== "" && v != null) }));
      await supabaseAdmin.from("purchase_sync_files" as never).update({ debug: { head: pick(0, 25), around: pick(firstRow - 30, firstRow + 5) } } as never).eq("ym", ym);
    } else {
      out.push({ ym, file: f.name, launched, pending });
      await log(ym, f, true, null);
    }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(`Compras ${ym} (${f.path}): ${msg}`);
      await log(ym, f, false, msg);
      out.push({ ym, file: f.name, launched: 0, pending: 0, error: msg });
    }
  }
  await cleanupStockWorks(); // Almoxarifado que ficou sem custo (realocado para serviço do cliente) deixa de existir
  return out;
}
