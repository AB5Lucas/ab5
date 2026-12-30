import { yieldToMain } from "./yield";
import { financeNotes } from "@/lib/finance-notes";
import { supabase } from "@/integrations/supabase/client";
import { bulkRpc } from "@/lib/bulk-rpc";
import { withIntegrationTravel } from "@/lib/integration-travel";
import { activeFinancialEntries } from "./billing-sync";
import { cashShiftOf } from "./cash-shift";
import { marginPercent } from "./result-labor";
import { loadTrainingDays, buildBase, fetchAll, hhRdoAfter, isSuzanoName, progressUntil, sliceResultRaw, totalMargin, vsClientIds, vsDriverIds, vsOfDrivers, vsTouchesClient, VS_COLS, type loadResultShared, TAX_RATE, taxRateOf } from "./results-engine";
import type { PayrollTotals } from "@/lib/payroll-extrato";
import { SIDE_WORK_ID } from "@/lib/purchase-policy";
const SP_TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });

/**
 * Carregamento do Fechamento Financeiro em lote.
 * Antes: ~17 consultas por cliente (loadWorkData), centenas por tela.
 * Agora: cada tabela é lida uma vez para todos os clientes do período e o
 * "raw" de cada cliente é montado em memória, no mesmo formato de loadWorkData.
 * Por quê: mesmos totais, poucas idas ao banco.
 */
export const FIN_TAX = TAX_RATE; // linhas sem serviço (histórico das planilhas); cada serviço usa taxRateOf (Lucro Real, 29/12)

type Shared = Awaited<ReturnType<typeof loadResultShared>>;
export type FinanceBatch = { key: string; work: any; ids: string[] };

const CHUNK = 50;
const chunks = <T,>(xs: T[], n = CHUNK) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
const groupBy = <T,>(rows: T[], key: (r: T) => string | null | undefined) => {
  const out = new Map<string, T[]>();
  for (const r of rows) { const k = key(r); if (k == null) continue; const list = out.get(k); if (list) list.push(r); else out.set(k, [r]); }
  return out;
};
const pick = <T,>(by: Map<string, T[]>, ids: Iterable<string>) => { const out: T[] = []; for (const id of ids) out.push(...(by.get(id) ?? [])); return out; };
/** Lê linhas de várias obras em paralelo (lotes de ids), cada lote paginado e ordenado por id. */
async function byWorks<T>(ids: string[], build: (ids: string[], a: number, b: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const parts = await Promise.all(chunks(ids).map((part) => fetchAll<T>((a, b) => build(part, a, b))));
  return parts.flat();
}
const must = <T,>(r: { data: T | null; error: unknown }) => { if (r.error) throw r.error; return r.data; };

/** Serviços com movimento no período (lançamentos, RDOs ou escala). */
export async function loadFinanceActive(start: string, end: string) {
  const bulk = await bulkRpc<string[]>("finance_active_works", { _from: start, _to: end });
  if (bulk) return new Set<string>(bulk);
  const out = new Set<string>();
  const [ent, rdo, sch] = await Promise.all([
    fetchAll<any>((a, b) =>
      supabase.from("work_entries").select("work_id").eq("sync_cancelled", false)
        .or(`and(entry_date.gte.${start},entry_date.lte.${end}),and(competence_month.gte.${start.slice(0, 7)},competence_month.lte.${end.slice(0, 7)})`)
        .order("id").range(a, b),
    ),
    fetchAll<any>((a, b) => supabase.from("rdos").select("work_id").gte("report_date", start).lte("report_date", end).order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("daily_schedules").select("id").gte("schedule_date", start).lte("schedule_date", end).order("id").range(a, b)),
  ]);
  ent.forEach((r) => out.add(r.work_id));
  rdo.forEach((r) => out.add(r.work_id));
  // Lotes de escala em paralelo (antes eram sequenciais)
  const allocs = await Promise.all(chunks(sch.map((s) => s.id), 200).map((ids) =>
    fetchAll<any>((a, b) => supabase.from("daily_allocations").select("work_id").in("schedule_id", ids).order("id").range(a, b))));
  for (const rows of allocs) rows.forEach((r) => out.add(r.work_id));
  return out;
}

/** Qualquer serviço (inclusive concluído/inativo) com movimento ou pedido datado no período. */
export function financeList(works: any[], active: Set<string> | undefined, start: string, end: string) {
  return works.filter((w: any) =>
    active?.has(w.id) ||
    (Array.isArray(w.orders) && w.orders.some((o: any) => o?.date && String(o.date).slice(0, 10) >= start && String(o.date).slice(0, 10) <= end)),
  );
}

export function financeBatches(list: any[]): FinanceBatch[] {
  return [...new Set(list.map((w: any) => w.client_id ?? w.id))].map((key) => {
    const selected = list.filter((w: any) => (w.client_id ?? w.id) === key);
    return { key, work: selected[0], ids: selected.map((w: any) => w.id) };
  });
}

type FinanceRows = {
  siblingRows: any[]; clientRows: any[]; clientHolRows: any[]; allocs: any[]; rdoWf: any[]; progress: any[]; entries: any[]; vs: any[];
  workVt: any[]; workTravel: any[]; integAppts: any[]; integBoxes: any[]; rdos: any[]; support: any[]; integChoices: any[];
  rdoAfter: string[] | undefined; driverVsAll: any[]; passengersAll: any[];
};
/** Tudo do lote numa ida (função finance_rows no banco); null = use a leitura por tabela. */
type Generated = PromiseLike<{ data: unknown; error: unknown }>;
async function financeRowsBulk(generatedP: Generated, allIds: string[], clientIds: string[], until: string | undefined): Promise<FinanceRows | null> {
  const read = () => bulkRpc<any>("finance_rows", { _works: allIds, _clients: clientIds, _until: until ?? null });
  // As recorrências quase nunca criam nada: lê junto e só relê se algum lançamento nasceu agora.
  const [generated, first] = await Promise.all([generatedP, read()]);
  if (!first) return null;
  if (generated.error) throw generated.error;
  const r = Number(generated.data ?? 0) > 0 ? await read() : first;
  if (!r) return null;
  const vsList = (ids: string[]) => { const want = new Set(ids); return (r.vs as any[]).filter((v) => want.has(v.id)); };
  return {
    siblingRows: r.siblings, clientRows: r.clients, clientHolRows: r.clientHolidays, allocs: r.allocs, rdoWf: r.rdoWf, progress: r.progress, entries: r.entries,
    vs: vsList(r.vsIds), workVt: r.workVt, workTravel: r.workTravel, integAppts: r.integAppts, integBoxes: r.integBoxes, rdos: r.rdos, support: r.support,
    integChoices: r.integChoices, rdoAfter: until ? r.rdoAfter ?? [] : undefined, driverVsAll: vsList(r.dvsIds), passengersAll: r.passengers,
  };
}
/** Leitura antiga, tabela por tabela (reserva da finance_rows). */
async function financeRowsByTable(generatedP: Generated, batches: FinanceBatch[], allIds: string[], clientIds: string[], until: string | undefined): Promise<FinanceRows> {
  const upTo = (q: any, col: string) => (until ? q.lte(col, until) : q);
  const allocCols = until ? "id, work_id, collaborator_id, schedule_id, driver, vt_override, travel_bonus_override, daily_schedules!inner(schedule_date)" : "id, work_id, collaborator_id, schedule_id, driver, vt_override, travel_bonus_override, daily_schedules(schedule_date)";
  // Recorrências precisam existir antes de ler os lançamentos; rodam junto com serviços/clientes.
  const [generated, siblingRows, clientRows, clientHolRows] = await Promise.all([
    generatedP,
    clientIds.length ? supabase.from("works").select("id, client_id, monthly_enabled, night_shift").in("client_id", clientIds) : Promise.resolve({ data: [], error: null }),
    clientIds.length ? supabase.from("clients").select("id, name, has_toll, toll_amount, city, distance_km, needs_transport_voucher").in("id", clientIds) : Promise.resolve({ data: [], error: null }),
    clientIds.length ? supabase.from("client_holidays").select("client_id, date, is_holiday, name").in("client_id", clientIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (generated.error) throw generated.error;
  const siblingsByClient = groupBy((must(siblingRows as any) ?? []) as any[], (r) => r.client_id);
  const clientById = new Map(((must(clientRows as any) ?? []) as any[]).map((c) => [c.id, c]));
  const sibIdsOf = (b: FinanceBatch) => (b.work.client_id ? (siblingsByClient.get(b.work.client_id) ?? []).map((x: any) => x.id as string) : []);
  // Serviços de todos os clientes envolvidos (selecionados + irmãos)
  const scope = [...new Set([...allIds, ...batches.flatMap(sibIdsOf)])];
  const clientNames = [...new Set(clientIds.map((id) => clientById.get(id)?.name).filter(Boolean))] as string[];

  const anySuzano = clientIds.some((id) => isSuzanoName(clientById.get(id)?.name));
  const [allocs, rdoWf, progress, entries, vs, workVt, workTravel, integAppts, integBoxes, rdos, support, integChoices, rdoAfter] = await Promise.all([
    byWorks<any>(scope, (ids, a, b) => upTo(supabase.from("daily_allocations").select(allocCols).in("work_id", ids), "daily_schedules.schedule_date").order("id").range(a, b)),
    byWorks<any>(scope, (ids, a, b) => upTo(supabase.from("rdo_workforce").select("id, work_id, collaborator_id, report_date, present, worked_hours, entry_time, exit_time, break_minutes, split_from_id, position_id, collaborators(position_id), rdos(shift)").in("work_id", ids), "report_date").order("id").range(a, b)),
    supabase.from("work_progress").select("*").in("work_id", allIds).order("month"),
    byWorks<any>(allIds, (ids, a, b) => {
      const q = supabase.from("work_entries").select("*").eq("sync_cancelled", false).in("work_id", ids);
      return (until ? q.or(`category.eq.faturamento,entry_date.lte.${until}`) : q).order("entry_date", { ascending: false }).order("id").range(a, b);
    }),
    // Fretes dos clientes (principal ou extra; Suzano Local só se algum cliente é a Suzano)
    clientIds.length
      ? fetchAll<any>((a, b) => upTo(supabase.from("vehicle_schedules").select(`id, ${VS_COLS}`)
          .or(`client_id.in.(${clientIds.join(",")}),extra_client_ids.ov.{${clientIds.join(",")}}${anySuzano ? ",is_suzano_local.eq.true" : ""}`), "schedule_date").order("id").range(a, b))
      : Promise.resolve([] as any[]),
    byWorks<any>(scope, (ids, a, b) => supabase.from("schedule_work_vt").select("schedule_id, work_id, pays_vt").in("work_id", ids).order("schedule_id").order("work_id").range(a, b)),
    byWorks<any>(scope, (ids, a, b) => supabase.from("schedule_work_travel").select("schedule_id, work_id, pays_bonus").in("work_id", ids).order("schedule_id").order("work_id").range(a, b)),
    clientIds.length
      ? fetchAll<any>((a, b) => supabase.from("appointments").select("id, client_id, collaborator_id, scheduled_date, completed_date, status, pays_transport_voucher").eq("type", "integracao").in("client_id", clientIds).order("id").range(a, b))
      : Promise.resolve([] as any[]),
    clientNames.length
      ? fetchAll<any>((a, b) => supabase.from("daily_status_entries").select("id, schedule_id, box_key, collaborator_id, daily_schedules(schedule_date)").in("box_key", clientNames.map((n) => `integracao:${n}`)).order("id").range(a, b)).then((rows) => withIntegrationTravel(rows, clientNames.map((n) => `integracao:${n}`)))
      : Promise.resolve([] as any[]),
    byWorks<any>(scope, (ids, a, b) => upTo(supabase.from("rdos").select("id, work_id, report_date").in("work_id", ids), "report_date").order("id").range(a, b)),
    clientIds.length ? supabase.from("result_support_allocations").select("client_id, collaborator_id").in("client_id", clientIds) : Promise.resolve({ data: [], error: null }),
    clientIds.length
      ? fetchAll<any>((a, b) => upTo(supabase.from("integration_service_choices").select("client_id, collaborator_id, schedule_date, work_id").in("client_id", clientIds), "schedule_date").order("schedule_date").order("collaborator_id").order("client_id").range(a, b))
      : Promise.resolve([] as any[]),
    until ? hhRdoAfter(allIds, until) : Promise.resolve(undefined),
  ]);
  const allDrivers = vsDriverIds(clientIds.flatMap((id) => vs.filter((v) => vsTouchesClient(v, id, isSuzanoName(clientById.get(id)?.name)))));
  const driverVsAll = allDrivers.length
    ? await fetchAll<any>((a, b) => upTo(supabase.from("vehicle_schedules").select(`id, ${VS_COLS}`)
        .or(`driver_id.in.(${allDrivers.join(",")}),extra_driver_ids.ov.{${allDrivers.join(",")}}`), "schedule_date").order("id").range(a, b))
    : [];
  // Só ids de cliente reais (os fretes usam marcadores como __external__, que quebram o filtro).
  const passengerClients = [...new Set([...clientIds, ...vsClientIds(driverVsAll)])].filter((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id))).sort();
  const passengersAll = passengerClients.length
    ? (await Promise.all(chunks(passengerClients).map((part) => fetchAll<any>((a, b) => upTo(supabase.from("transport_passengers").select("id, client_id, schedule_date, collaborator_id, vehicle_schedule_id").in("client_id", part), "schedule_date").order("id").range(a, b))))).flat()
    : [];
  for (const r of [progress, support] as any[]) if (r.error) throw r.error;
  return {
    siblingRows: (must(siblingRows as any) ?? []) as any[], clientRows: (must(clientRows as any) ?? []) as any[], clientHolRows: ((clientHolRows as any)?.data ?? []) as any[],
    allocs, rdoWf, progress: ((progress as any).data ?? []) as any[], entries, vs, workVt, workTravel, integAppts, integBoxes, rdos,
    support: ((support as any).data ?? []) as any[], integChoices, rdoAfter, driverVsAll, passengersAll,
  };
}

/** Leitura do ano nas telas do financeiro: vai até 31/03 do ano seguinte, para o ajuste do fluxo de caixa (lib/cash-shift.ts)
 * trazer para dezembro o gasto de janeiro a março de serviço já concluído. Mesma data em todas as telas = mesmo cache. */
export const financeUntil = (year: string | number) => `${Number(year) + 1}-03-31`;

/**
 * Equivalente em lote de loadWorkData(batch.work, batch.ids, false, shared, opts) para todos os lotes.
 * opts.until = último dia do último mês pedido: escala, RDO, Transporte e custos lidos só até ele (faturamento e
 * andamento inteiros, como em loadWorkData).
 */
/** shared pode chegar como promessa: as leituras do lote começam sem esperar as 13 leituras de loadResultShared, que só
 * são usadas na montagem no fim (antes o lote inteiro esperava por elas). Mesmo resultado. */
export async function loadFinanceRaws(batches: FinanceBatch[], sharedIn: Shared | PromiseLike<Shared>, opts: { until?: string | undefined } = {}): Promise<Map<string, any>> {
  const out = new Map<string, any>();
  const sharedP = Promise.resolve(sharedIn);
  sharedP.catch(() => undefined); // o erro aparece no await abaixo
  if (!batches.length) return out;
  const until = opts.until;
  const allIds = [...new Set(batches.flatMap((b) => b.ids))];
  const clientIds = [...new Set(batches.map((b) => b.work.client_id).filter(Boolean))] as string[];
  const generatedP = Promise.resolve(supabase.rpc("generate_recurring_entries", { _work_ids: allIds }));
  const trainingP = loadTrainingDays(allIds);
  trainingP.catch(() => undefined); // o erro aparece no await abaixo
  const rows = (await financeRowsBulk(generatedP, allIds, clientIds, until)) ?? (await financeRowsByTable(generatedP, batches, allIds, clientIds, until));
  const { siblingRows, clientRows, clientHolRows, allocs, rdoWf, progress, entries, vs, workVt, workTravel, integAppts, integBoxes, rdos, support, integChoices, rdoAfter, driverVsAll, passengersAll } = rows;
  const clientHolBy = groupBy(clientHolRows, (r) => r.client_id);
  const siblingsByClient = groupBy(siblingRows, (r) => r.client_id);
  const clientById = new Map(clientRows.map((c) => [c.id, c]));
  // Prêmio motorista: todas as linhas dos motoristas que aparecem nos fretes de cada cliente (soma do dia por motorista).
  const vsByClient = new Map<string, any[]>();
  for (const id of clientIds) vsByClient.set(id, vs.filter((v) => vsTouchesClient(v, id, isSuzanoName(clientById.get(id)?.name))));
  const driverVsBy = new Map<string, any[]>();
  for (const [id, list] of vsByClient) { const ds = new Set(vsDriverIds(list)); driverVsBy.set(id, ds.size ? driverVsAll.filter((v) => vsOfDrivers(v, ds)) : []); }

  // Remove colunas auxiliares (id/client_id/box_key) para manter o formato de loadWorkData
  const strip = <T extends Record<string, any>>(rows: T[], keys: string[]) => rows.map((r) => { const o: any = { ...r }; for (const k of keys) delete o[k]; return o; });
  const allocBy = groupBy(strip(allocs, ["id"]), (r) => r.work_id);
  const rdoWfBy = groupBy(strip(rdoWf, ["id"]), (r) => r.work_id);
  const sibRdoBy = groupBy(strip(rdoWf, ["id", "position_id", "collaborators"]), (r) => r.work_id);
  const progressBy = groupBy(progress, (r) => r.work_id);
  const entriesBy = groupBy(entries, (r) => r.work_id);
  const vtBy = groupBy(workVt, (r) => r.work_id);
  const travelBy = groupBy(workTravel, (r) => r.work_id);
  const apptBy = groupBy(strip(integAppts, ["id"]), (r) => (r as any).client_id);
  const boxBy = groupBy(integBoxes, (r) => r.box_key);
  const rdosBy = groupBy(strip(rdos, ["id"]), (r) => r.work_id);
  const supportBy = groupBy(support, (r) => r.client_id);
  const choiceBy = groupBy(integChoices, (r) => (r as any).client_id);

  const [shared, trainingDays] = await Promise.all([sharedP, trainingP]);
  for (const batch of batches) {
    const w = batch.work, workIds = batch.ids;
    const siblings = w.client_id ? (siblingsByClient.get(w.client_id) ?? []) : [];
    const sibIds: string[] = siblings.map((x: any) => x.id);
    const near = [...new Set([...workIds, ...sibIds])];
    const nearSet = new Set(near);
    const client = w.client_id ? (clientById.get(w.client_id) ?? null) : null;
    const clientOut = client ? (({ id: _id, ...rest }: any) => rest)(client) : null;
    // Mesmo conjunto que a leitura de loadWorkData (fretes do cliente; Suzano Local só para a Suzano), sem duplicar linhas
    const vsRows = w.client_id ? strip(vsByClient.get(w.client_id) ?? [], ["id"]) : [];
    const driverRows = w.client_id ? strip(driverVsBy.get(w.client_id) ?? [], ["id"]) : [];
    const pClients = w.client_id ? new Set(vsClientIds(driverVsBy.get(w.client_id) ?? [], [w.client_id])) : new Set<string>();
    const passengers = strip(passengersAll.filter((p) => pClients.has(p.client_id)), ["id"]);
    const raw = {
      clientRdos: pick(rdosBy, near),
      otherClientRdos: shared.allRdoWorkforce.filter((r: any) => !nearSet.has(r.work_id)),
      supportIds: w.client_id ? (supportBy.get(w.client_id) ?? []).map((r: any) => r.collaborator_id) : [],
      allocs: pick(allocBy, workIds),
      sibAllocs: sibIds.length ? pick(allocBy, sibIds) : [],
      sibRdo: sibIds.length ? pick(sibRdoBy, sibIds) : [],
      integAppts: w.client_id ? strip(apptBy.get(w.client_id) ?? [], ["client_id"]) : [],
      integBoxes: client?.name ? strip(boxBy.get(`integracao:${client.name}`) ?? [], ["id", "box_key", "schedule_id"]) : [],
      integChoices: w.client_id ? strip(choiceBy.get(w.client_id) ?? [], ["client_id"]) : [],
      rdoWf: pick(rdoWfBy, workIds),
      progress: pick(progressBy, workIds).sort((a: any, b: any) => (a.month < b.month ? -1 : a.month > b.month ? 1 : 0)),
      entries: activeFinancialEntries(pick(entriesBy, workIds).sort((a: any, b: any) => (a.entry_date === b.entry_date ? (a.id < b.id ? -1 : 1) : a.entry_date < b.entry_date ? 1 : -1))).map((e: any) =>
        e.category === "faturamento" && e.competence_month && e.competence_month !== String(e.entry_date).slice(0, 7)
          ? { ...e, doc_date: e.entry_date, entry_date: `${e.competence_month}-01` }
          : e,
      ),
      people: shared.people,
      mirrorDays: (shared as any).mirrorDays ?? [],
      trainingDays: workIds.includes(SIDE_WORK_ID) ? trainingDays : [],
      monthlyIds: siblings.filter((x: any) => x.monthly_enabled).map((x: any) => x.id as string),
      nightIds: siblings.filter((x: any) => x.night_shift).map((x: any) => x.id as string),
      siblingCount: Math.max(1, siblings.length || 1),
      vs: vsRows,
      driverVs: driverRows,
      passengers,
      industryIds: shared.industryIds,
      ...(rdoAfter ? { rdoAfter: rdoAfter.filter((id) => workIds.includes(id)) } : {}),
      client: clientOut,
      workVt: pick(vtBy, near),
      workTravelRows: pick(travelBy, near),
      clientWorkTravelRows: pick(travelBy, near),
      noVtRows: shared.noVtRows,
      leaves: shared.leaves,
      daysOff: shared.daysOff,
      apptDays: (shared as any).apptDays ?? [],
      vacations: shared.vacations,
      lodgingStays: shared.lodgingStays,
      clientHolidays: w.client_id ? clientHolBy.get(w.client_id) ?? [] : [],
      vtRules: shared.vtRules.data ?? [],
      dbRules: shared.dbRules.data ?? [],
      tbRules: shared.tbRules.data ?? [],
      cityDist: shared.cityDist.data ?? [],
    };
    for (const id of workIds) out.set(id, sliceResultRaw(raw, id));
  }
  return out;
}

export type FinanceDetailRow = { label: string; value: number; note?: string };
export type FinanceLine = {
  work: any; billed: number; tax: number; mo: number; transport: number; materials: number;
  margin: number; progress: number; monthPct: number | null; total: { margin: number; pct: number | null }; full: any; raw: any;
  /** Fluxo de caixa (09/12): receita realizada nos meses (pedido × avanço do andamento, a mesma receita do Resultados)
   *  e o faturado por competência, para o "realizado a faturar". */
  realized: number; compBilled: number;
  /** Ajuste do fluxo de caixa: custo que entra (+) ou sai (−) do período (lib/cash-shift.ts). */
  cashShift?: number;
  /** Horas de MO nos meses escolhidos (normais = até 8 h em dia útil; extras = acima disso, sábado, domingo e feriado). */
  hours: { normal: number; extra: number };
  /** MO de CLT por mês escolhido (sem PJ e sem lançamentos), para a linha e a conferência da folha real. */
  moClt?: Record<string, number>;
  /** Linhas de "Pessoal fora de serviço": de onde vem o valor (popup ao clicar). */
  detail?: FinanceDetailRow[];
  /** Observações do período (lib/finance-notes.ts): o que um leitor do relatório perguntaria sobre a linha. */
  notes?: string[];
  /** MO de CLT por pessoa e folha que paga o dia ("colaborador|AAAA-MM", ciclo 26–25); não vai para o cache do dashboard. */
  moPerson?: Record<string, number>;
};

// Cálculo pesado (buildBase) guardado por serviço: o "full" não depende dos meses escolhidos e o
// acumulado só do último mês; trocar o filtro reaproveita o que já foi calculado.
const baseCache = new WeakMap<object, { holidays: string[]; allWorks: any[]; full: any; upto: Map<string, any> }>();
function cachedBase(w: any, raw: any, holidays: string[], allWorks: any[]) {
  let c = baseCache.get(raw);
  if (!c || c.holidays !== holidays || c.allWorks !== allWorks) {
    c = { holidays, allWorks, full: buildBase(w, raw, "", "", { isAll: false, workIds: [w.id], holidays, allWorks }), upto: new Map() };
    baseCache.set(raw, c);
  }
  return c;
}

function financeLineOf(w: any, raw: any, sel: Set<string>, lastYm: string, holidays: string[], allWorks: any[]): FinanceLine | null {
  const c = cachedBase(w, raw, holidays, allWorks);
  const full = c.full;
  if (!full) return null;
  let mo = 0, transport = 0, materials = 0, compBilled = 0, billed = 0;
  let realized = 0;
  const moClt: Record<string, number> = {};
  const moPerson: Record<string, number> = {};
  for (const [k, v] of (full.laborCltPersonCycle ?? new Map()) as Map<string, number>) {
    const ym = k.slice(-7);
    if (!sel.has(ym)) continue;
    moPerson[k] = v;
  }
  (full.rows as any[]).forEach((r, i) => {
    if (!sel.has(r.ym)) return;
    mo += r.labor; transport += r.transport;
    if (r.laborClt) moClt[r.ym] = r.laborClt;
    // Receita acumulada do mês − a do mês anterior = o realizado no mês.
    realized += Number(r.revenue ?? 0) - Number(full.rows[i - 1]?.revenue ?? 0);
  });
  const hours = { normal: 0, extra: 0 };
  for (const [k, h] of (full.laborHoursYm ?? new Map()) as Map<string, { normal: number; extra: number }>) if (sel.has(k)) { hours.normal += h.normal; hours.extra += h.extra; }
  for (const e of raw.entries as any[]) {
    const v = Number(e.amount);
    // Valor faturado exibido pelo mês do lançamento; margem pela competência
    if (e.category === "faturamento" && sel.has(String(e.doc_date ?? e.entry_date).slice(0, 7))) billed += v;
    if (!sel.has(e.entry_date.slice(0, 7))) continue;
    if (e.category === "faturamento") compBilled += v;
    else if (e.category === "mao_obra") mo += v;
    else if (e.category === "terceiros") transport += v;
    else if (["materiais", "ferramentas", "andaimes"].includes(e.category)) materials += v;
  }
  // 29/12: a margem é pela receita realizada no período (pedido × andamento), não pela nota emitida; imposto pelo
  // Lucro Real do serviço (taxRateOf). Assim Realizado − Despesas (imposto, MO, transporte, materiais) = Margem.
  const rate = taxRateOf(w);
  const tax = realized * rate;
  const margin = realized - tax - mo - transport - materials;
  const hasOrder = (Array.isArray(w.orders) ? w.orders : []).some((o: any) => o?.date && sel.has(String(o.date).slice(0, 7)));
  const cashShift = cashShiftOf(w, full.rows, (ym) => sel.has(ym));
  if (!billed && !compBilled && !mo && !transport && !materials && !hasOrder && !cashShift && Math.abs(realized) < 0.005) return null;
  const progress = progressUntil(w, full, lastYm);
  // Margem acumulada: todo o histórico até o último mês. Serviço mensal (28/12): só a do período escolhido, pelo realizado.
  let total: FinanceLine["total"];
  if (w.monthly_enabled) {
    total = { margin, pct: marginPercent(margin, realized) };
  } else {
    let upto = c.upto.get(lastYm);
    if (upto === undefined) {
      upto = buildBase(w, raw, "", lastYm, { isAll: false, workIds: [w.id], holidays, allWorks, accumulated: true }) ?? full;
      c.upto.set(lastYm, upto);
    }
    total = totalMargin(w, upto);
  }
  const monthPct = marginPercent(margin, realized);
  let billedRevenue = 0;
  (full.rows as any[]).forEach((r, i) => { if (sel.has(r.ym)) billedRevenue += Math.max(0, Number(r.billedRevenue ?? 0) - Number(full.rows[i - 1]?.billedRevenue ?? 0)); });
  const notes = financeNotes(w, raw, { realized, billed, mo, transport, materials, margin, pct: monthPct, billedRevenue }, (ym) => sel.has(ym), SP_TODAY.format(new Date()));
  return { work: w, billed, tax, mo, transport, materials, margin, progress, monthPct, total, full, raw, hours, realized, compBilled, cashShift, moClt, moPerson, notes };
}

/**
 * Histórico de 2026 antes do sistema (finance_backfill, 16/12): faturamento das planilhas (VENDAS SERVIÇOS e DADOS 2026,
 * só o que falta além dos lançamentos), MO do efetivo do WhatsApp, transporte das escalações de carros e materiais dos
 * relatórios de compras, por cliente e mês. Vira uma linha "Histórico" por cliente, sem serviço, só para o resultado do ano.
 */
export type FinanceBackfillRow = { ym: string; client_id: string | null; client_name: string; category: string; amount: number | string };
export const HIST_LINE_NAME = "Histórico (planilhas)";
export async function loadFinanceBackfill(year: string): Promise<FinanceBackfillRow[]> {
  const { data, error } = await supabase.from("finance_backfill" as never).select("ym, client_id, client_name, category, amount").gte("ym", `${year}-01`).lte("ym", `${year}-12`);
  if (error) return []; // sem permissão (só admin) ou tabela ausente: segue sem histórico
  return (data ?? []) as FinanceBackfillRow[];
}
/** Linha sem serviço por trás (histórico das planilhas ou a linha da folha real): sem detalhe ao clicar, vai por último. */
export const isHistLine = (l: { work?: any } | null | undefined) => !!(l?.work?.hist || l?.work?.payroll);
function histPairs(rows: FinanceBackfillRow[] | undefined, sel: Set<string>): [any, FinanceLine][] {
  const by = new Map<string, { w: any; fat: number; mo: number; transport: number; materials: number }>();
  for (const r of rows ?? []) {
    if (!sel.has(r.ym)) continue;
    const key = r.client_id ?? `n:${r.client_name}`;
    let g = by.get(key);
    if (!g) {
      g = { w: { id: `hist:${key}`, hist: true, name: HIST_LINE_NAME, client_id: r.client_id, client: r.client_name, clients: { name: r.client_name }, orders: [], order_value: 0 }, fat: 0, mo: 0, transport: 0, materials: 0 };
      by.set(key, g);
    }
    const v = Number(r.amount) || 0;
    if (r.category === "faturamento") g.fat += v;
    else if (r.category === "mao_obra") g.mo += v;
    else if (r.category === "transporte") g.transport += v;
    else if (r.category === "materiais") g.materials += v;
  }
  return [...by.values()].map(({ w, fat, mo, transport, materials }) => {
    const margin = fat * (1 - FIN_TAX) - mo - transport - materials;
    const pct = marginPercent(margin, fat);
    // Sem andamento: o realizado é o próprio faturado (fluxo de caixa = margem).
    return [w, { work: w, billed: fat, tax: fat * FIN_TAX, mo, transport, materials, margin, progress: 100, monthPct: pct, total: { margin, pct }, full: null, raw: { entries: [] }, realized: fat, compBilled: fat, hours: { normal: 0, extra: 0 } }];
  });
}

/**
 * Folha real (0357; regra de 22/12/2026): férias, 13º, rescisões, INSS, FGTS, feriados e comissões estão diluídos no valor
 * da hora de cada pessoa. À parte, num grupo sem faturamento do Fechamento, ficam só os custos de quem não estava em serviço:
 * - afastamentos e atestados pagos pela empresa (extrato da folha);
 * - horas pagas sem serviço = custo das horas da folha do mês − MO de CLT lançada nos serviços no mês do calendário, para o
 *   total do mês fechar com a folha (a conferência por pessoa no Comparativo usa o ciclo 26–25, que a folha paga);
 * - treinamentos, ASOs e segurança do trabalho (serviço fixo SIDE_WORK_ID, migração 0364): compras e a MO dos dias de ASO
 *   e treinamento (loadTrainingDays), que por isso sai de "Horas pagas sem serviço".
 */
/** split (0415, payroll_side_split): por tipo, o valor bruto da folha (atestado, afastamento) ou o custo dos dias da
 *  Programação (folga, licenca, medico) no mês. */
export type PayrollMonthRow = { ym: string; calc: string; file_name: string | null; file_modified: string | null; imported_at: string; totals: Partial<PayrollTotals>; checks: { proventos?: number; parsed?: number } | null; split?: Record<string, number> | undefined;
  /** Mês sem folha lida: só as estimativas pelos dias da Programação (0416); a conferência da folha ignora. */
  est?: boolean };
export const PAYROLL_GROUP = "payroll";
export const PAYROLL_GROUP_NAME = "PESSOAL FORA DE SERVIÇO";
export const PAYROLL_LINE_NAME = "Horas pagas sem serviço";
// Atestados e afastamentos numa linha só (30/12, pedido do usuário); do afastamento, só os 15 primeiros dias (depois é o INSS).
export const PAYROLL_SICK_NAME = "Atestados e afastamentos (15 primeiros dias)";
export const SIDE_PARTS = [["aso", "ASOs"], ["treinamento", "Treinamentos"], ["sst", "Segurança do trabalho"]] as const;
export async function loadPayrollMonths(year: string): Promise<PayrollMonthRow[]> {
  const [{ data, error }, split] = await Promise.all([
    supabase.from("payroll_months" as never).select("ym, calc, file_name, file_modified, imported_at, totals, checks").gte("ym", `${year}-01`).lte("ym", `${year}-12`),
    supabase.rpc("payroll_side_split" as never, { p_year: year } as never),
  ]);
  if (error) return []; // só admin lê
  const by = new Map<string, Record<string, number>>();
  for (const r of ((split.error ? [] : split.data) ?? []) as { ym: string; kind: string; amount: number | string }[]) by.set(r.ym, { ...(by.get(r.ym) ?? {}), [r.kind]: Number(r.amount) || 0 });
  const rows = ((data ?? []) as PayrollMonthRow[]).map((m) => ({ ...m, split: by.get(m.ym) }));
  const have = new Set(rows.map((m) => m.ym));
  for (const [ym, split] of by) if (!have.has(ym)) rows.push({ ym, calc: "", file_name: null, file_modified: null, imported_at: "", totals: {}, checks: null, split, est: true });
  return rows;
}
export const isPayrollLine = (l: { work?: any } | null | undefined) => !!l?.work?.payroll;
/** MO de CLT lançada nos serviços por mês do calendário, somando todas as linhas. */
export function moCltByMonth(lines: FinanceLine[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const l of lines) for (const [ym, v] of Object.entries(l.moClt ?? {})) out.set(ym, (out.get(ym) ?? 0) + v);
  return out;
}
const brlNote = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
function payrollPairs(months: PayrollMonthRow[] | undefined, pairs: [any, FinanceLine][], sel: Set<string>): [any, FinanceLine][] {
  const ms = (months ?? []).filter((m) => sel.has(m.ym));
  if (!ms.length) return [];
  const mLabel = (ym: string) => `${ym.slice(5)}/${ym.slice(0, 4)}`;
  const line = (id: string, name: string, value: (m: PayrollMonthRow) => number, rows: (m: PayrollMonthRow) => FinanceDetailRow[]): [any, FinanceLine] => {
    const mo = ms.reduce((a, m) => a + value(m), 0);
    const detail = ms.flatMap((m) => rows(m).filter((r) => Math.abs(r.value) >= 0.005).map((r) => ({ ...r, label: `${mLabel(m.ym)} · ${r.label}` })));
    const w = { id, payroll: true, name, client_id: null, client: PAYROLL_GROUP_NAME, clients: { name: PAYROLL_GROUP_NAME }, orders: [], order_value: 0, months: ms.map((m) => m.ym) };
    return [w, { work: w, billed: 0, tax: 0, mo, transport: 0, materials: 0, margin: -mo, progress: 100, monthPct: null, total: { margin: -mo, pct: null }, full: null, raw: { entries: [] }, realized: 0, compBilled: 0, hours: { normal: 0, extra: 0 }, moClt: {}, detail }];
  };
  const sys = moCltByMonth(pairs.map(([, l]) => l));
  // Mês lido na conta antiga (totals.v < 2), só até ser relido no Comparativo: usa o total, para nada sumir das telas.
  const hoursCost = (m: PayrollMonthRow) => Number(m.totals?.v ?? 1) >= 2 ? Number(m.totals?.workCost ?? 0) : Number(m.totals?.total ?? 0) - Number(m.totals?.afastamentos ?? 0);
  // Pago pela empresa a quem estava doente: a folha não separa atestado de afastamento; quem também teve dias pelo INSS
  // no mês é afastamento (a empresa paga só os 15 primeiros dias), os demais são atestados. Sem a divisão, tudo atestado.
  // Mês sem folha lida: estimativa pelos dias da Programação × custo da hora da última folha da pessoa; sem "horas pagas
  // sem serviço" (não há folha para fechar). Quando a folha do mês entra, valem os valores dela.
  const sp = (m: PayrollMonthRow, k: string) => Number(m.split?.[k] ?? 0);
  const awayPart = (m: PayrollMonthRow) => { const a = Math.max(0, m.split?.["afastamento"] ?? 0), s = Math.max(0, m.split?.["atestado"] ?? 0); return a + s > 0 ? a / (a + s) : 0; };
  // Licenças e consultas médicas (dias da Programação × custo da hora da pessoa na folha) entram junto com os atestados e
  // saem de "Horas pagas sem serviço" (no máximo o que ela tem), para o mês continuar fechando com a folha.
  // Folga não é paga ao funcionário: não entra em linha nenhuma (30/12).
  const rest = (m: PayrollMonthRow) => (m.est ? 0 : hoursCost(m) - (sys.get(m.ym) ?? 0));
  const leave = (m: PayrollMonthRow) => { const v = sp(m, "licenca") + sp(m, "medico"); return m.est ? v : Math.min(v, Math.max(0, rest(m))); };
  // Só as linhas com valor (30/12): mês sem folha não mostra "Horas pagas sem serviço", mês sem afastamento não mostra a linha.
  const paidSick = (m: PayrollMonthRow) => Number(m.totals?.afastamentos ?? 0);
  return [
    line("payroll-sick", PAYROLL_SICK_NAME, (m) => (m.est ? sp(m, "est_atestado") + sp(m, "est_afastamento") : paidSick(m)) + leave(m), (m) => m.est ? [
      { label: "atestados lançados no sistema", value: sp(m, "est_atestado"), note: "Folha do mês ainda não lida: dias dos atestados lançados × custo da hora da pessoa na última folha. Troca pelo valor da folha quando ela entrar." },
      { label: "afastamentos lançados no sistema (15 primeiros dias)", value: sp(m, "est_afastamento"), note: "Folha do mês ainda não lida: só os 15 primeiros dias de cada afastamento × custo da hora da pessoa na última folha. Depois disso quem paga é o INSS." },
      { label: "licenças e consultas médicas", value: leave(m), note: "Dias marcados na Programação × jornada do dia × custo da hora da pessoa." },
    ] : [
      { label: "atestados pagos na folha", value: paidSick(m) * (1 - awayPart(m)), note: `A folha pagou ${brlNote(paidSick(m))} a quem estava doente; ${Math.round((1 - awayPart(m)) * 100)}% é de quem não foi para o INSS (atestado).` },
      { label: "afastamentos pagos na folha (15 primeiros dias)", value: paidSick(m) * awayPart(m), note: `${Math.round(awayPart(m) * 100)}% do pago a quem estava doente é de quem também teve dias pelo INSS: a empresa paga só os 15 primeiros dias.` },
      { label: "licenças e consultas médicas", value: leave(m), note: "Dias marcados na Programação × jornada do dia × custo da hora da pessoa na folha. Sai de \"Horas pagas sem serviço\"." },
    ]),
    line("payroll", PAYROLL_LINE_NAME, (m) => (m.est ? 0 : rest(m) - leave(m)), (m) => m.est ? [] : [
      { label: "custo das horas na folha", value: hoursCost(m), note: "Salários, encargos e benefícios das horas pagas no mês (sem o que foi pago a doentes)." },
      { label: "mão de obra já lançada nos serviços", value: -(sys.get(m.ym) ?? 0), note: "Horas de RDO e escala que o sistema colocou em cada serviço." },
      { label: "licenças e consultas (linha Atestados)", value: -leave(m) },
    ]),
  ].filter(([, l]) => Math.abs(l.mo) >= 0.005);
}

/**
 * Serviço fixo do ADM (SIDE_WORK_ID) em três linhas: ASOs, Treinamentos e Segurança do trabalho. As compras vão pelo
 * começo da descrição do lançamento; a MO dos dias de ASO e treinamento, pela parte de cada pessoa em cada tipo de dia.
 */
function sidePairs(w: any, l: FinanceLine, sel: Set<string>): [any, FinanceLine][] {
  const kindOf = (d: string) => (/^\s*ASO/i.test(d) ? "aso" : /^\s*Seguran/i.test(d) ? "sst" : "treinamento");
  const buy: Record<string, number> = { aso: 0, treinamento: 0, sst: 0 };
  const bought: Record<string, FinanceDetailRow[]> = { aso: [], treinamento: [], sst: [] };
  for (const e of (l.raw?.entries ?? []) as any[]) if (e.category !== "faturamento" && sel.has(String(e.entry_date).slice(0, 7))) {
    const k = kindOf(String(e.description ?? ""));
    buy[k]! += Number(e.amount) || 0;
    bought[k]!.push({ label: `${String(e.entry_date).slice(8, 10)}/${String(e.entry_date).slice(5, 7)} · ${String(e.description ?? "Lançamento").trim() || "Lançamento"}`, value: Number(e.amount) || 0 });
  }
  const days = new Map<string, { aso: number; all: number }>();
  for (const t of (l.raw?.trainingDays ?? []) as { id: string; date: string; kind?: string }[]) {
    if (!sel.has(t.date.slice(0, 7))) continue;
    const d = days.get(t.id) ?? { aso: 0, all: 0 };
    d.all += 1; if (t.kind === "aso") d.aso += 1;
    days.set(t.id, d);
  }
  let asoW = 0, allW = 0;
  for (const [k, v] of Object.entries(l.moPerson ?? {})) { const d = days.get(k.slice(0, -8)); if (d?.all) { asoW += v * (d.aso / d.all); allW += v; } }
  if (!allW) for (const d of days.values()) { asoW += d.aso; allW += d.all; }
  const others = l.mo + l.transport + l.materials - buy["aso"]! - buy["treinamento"]! - buy["sst"]!; // MO dos dias (motor)
  const cost: Record<string, number> = { aso: buy["aso"]! + (allW ? others * (asoW / allW) : 0), treinamento: buy["treinamento"]! + (allW ? others * (1 - asoW / allW) : others), sst: buy["sst"]! };
  return SIDE_PARTS.filter(([k]) => Math.abs(cost[k]!) >= 0.005).map(([k, name], i) => {
    const pw = { id: `side:${k}`, payroll: true, side: true, name, client_id: null, client: PAYROLL_GROUP_NAME, clients: { name: PAYROLL_GROUP_NAME }, orders: [], order_value: 0 };
    const mo = cost[k]!;
    const nDays = k === "sst" ? 0 : [...days.values()].reduce((a, d) => a + (k === "aso" ? d.aso : d.all - d.aso), 0);
    const detail: FinanceDetailRow[] = [
      { label: `Mão de obra dos dias de ${k === "aso" ? "ASO" : "treinamento e integração"} (${nDays} dia(s)-pessoa)`, value: mo - buy[k]!, note: "Jornada do dia × custo da hora de cada pessoa, nos dias agendados em que ela não estava em RDO de serviço." },
      ...bought[k]!.sort((a, b) => b.value - a.value),
    ].filter((r) => Math.abs(r.value) >= 0.005);
    // moClt e moPerson ficam só na 1ª parte: são somados no total (conferência da folha), nunca por linha.
    return [pw, { work: pw, billed: 0, tax: 0, mo, transport: 0, materials: 0, margin: -mo, progress: 100, monthPct: null, total: { margin: -mo, pct: null }, full: null, raw: { entries: [] }, realized: 0, compBilled: 0, hours: i ? { normal: 0, extra: 0 } : l.hours, moClt: i ? {} : l.moClt, moPerson: i ? {} : l.moPerson, detail }] as [any, FinanceLine];
  });
}
/** Troca a linha do serviço fixo do ADM pelas três partes dela. */
const withSideParts = (pairs: [any, FinanceLine][], sel: Set<string>) => pairs.flatMap((p) => (p[0].id === SIDE_WORK_ID ? sidePairs(p[0], p[1], sel) : [p]));

type FinanceGroup = { key: string; name: string; lines: FinanceLine[] };
function groupLines(pairs: [any, FinanceLine][]): FinanceGroup[] {
  const by = new Map<string, FinanceGroup>();
  for (const [w, line] of pairs) {
    const key = w.payroll || w.id === SIDE_WORK_ID ? PAYROLL_GROUP : w.client_id ?? `n:${w.client ?? "Sem cliente"}`;
    const g = by.get(key) ?? { key, name: key === PAYROLL_GROUP ? PAYROLL_GROUP_NAME : w.clients?.name ?? w.client ?? "Sem cliente", lines: [] as FinanceLine[] };
    g.lines.push(line);
    by.set(key, g);
  }
  for (const g of by.values()) g.lines.sort((a, b) => Number(isHistLine(a)) - Number(isHistLine(b)));
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** Linhas do Fechamento por cliente (mesma regra que estava na página). */
export function buildFinanceGroups(list: any[], rawByWork: Map<string, any>, yms: string[], year: string, holidays: string[], allWorks: any[], hist?: FinanceBackfillRow[], payroll?: PayrollMonthRow[]) {
  const sel = new Set(yms);
  const lastYm = yms[yms.length - 1] ?? `${year}-12`;
  const pairs: [any, FinanceLine][] = [];
  for (const w of list) {
    const raw = rawByWork.get(w.id);
    if (!raw) continue;
    const line = financeLineOf(w, raw, sel, lastYm, holidays, allWorks);
    if (line) pairs.push([w, line]);
  }
  pairs.push(...histPairs(hist, sel));
  pairs.push(...payrollPairs(payroll, pairs, sel));
  return groupLines(withSideParts(pairs, sel));
}

/** Mesmo resultado de buildFinanceGroups, mas em pedaços de ~12 ms, devolvendo a vez ao navegador
 *  entre eles para a tela (e o menu) nunca travarem. Retorna null se cancelado. */
export async function buildFinanceGroupsAsync(list: any[], rawByWork: Map<string, any>, yms: string[], year: string, holidays: string[], allWorks: any[], isCancelled: () => boolean, hist?: FinanceBackfillRow[], payroll?: PayrollMonthRow[]) {
  const sel = new Set(yms);
  const lastYm = yms[yms.length - 1] ?? `${year}-12`;
  const pairs: [any, FinanceLine][] = [];
  let t0 = performance.now();
  for (const w of list) {
    if (performance.now() - t0 > 12) {
      await yieldToMain();
      if (isCancelled()) return null;
      t0 = performance.now();
    }
    const raw = rawByWork.get(w.id);
    if (!raw) continue;
    const line = financeLineOf(w, raw, sel, lastYm, holidays, allWorks);
    if (line) pairs.push([w, line]);
  }
  pairs.push(...histPairs(hist, sel));
  pairs.push(...payrollPairs(payroll, pairs, sel));
  return groupLines(withSideParts(pairs, sel));
}
