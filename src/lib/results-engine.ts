import { resultHours, resultAbsenceCheck, marginPercent, supportDailyWeights, supportShare, supportWeightsFor, rdoByPersonDay, splitShare } from "./result-labor";
import { bulkRpc } from "@/lib/bulk-rpc";
import { withIntegrationTravel } from "@/lib/integration-travel";
import { RATE_HISTORY_EMBED, rateOn } from "@/lib/rate-history";
import { laborYm, PAYROLL_HOURLY_EMBED, payrollRates } from "@/lib/payroll-cost";
import { integrationTravelOn } from "@/lib/schedule-box-benefits";
import { isResultMonth, monthlyByHH, monthlyByOrders } from "./result-period";
import { activeFinancialEntries } from "./billing-sync";
import { supabase } from "@/integrations/supabase/client";
import { billedUntil, contractValueFraction } from "@/lib/contract";
import { resplitClient } from "@/lib/resplit";
import { laborCost, nightHours, plannedHours, ENCARGOS, standardHours, SATURDAY_100_FROM } from "@/lib/labor-cost";
import { buildDistanceLookup } from "@/lib/city-distance";
import { buildTransport, driverBonusFor, travelOnFor, vtForDay, type PassengerRow } from "@/lib/transport-rules";
import { driverBonusDays, freightShares, type BonusDay, type BonusFreight } from "@/lib/driver-bonus";
import { holidaysForClient, type ClientHoliday } from "@/lib/holidays";
import { effectiveCity, lodgingBlocksBenefits, lodgingBlocksVtAlways, lodgingIndex, type LodgingStay } from "@/lib/lodging";
import { fetchAll } from "./fetch-all";
import { SIDE_WORK_ID } from "./purchase-policy";

/** Motor de cálculo de Resultados — usado pela página Resultados e pelo Financeiro (mesma lógica). */
// Imposto pelo Lucro Real (29/12/2026, no lugar dos 18,5%): PIS 1,65% + COFINS 7,6% + ISS das notas do serviço
// (works.iss_rate, migração 0402: média das notas dele; sem nota, a do cliente; Indústria = 0). IRPJ e CSLL são sobre o lucro, fora daqui.
export const PIS_COFINS = 0.0925;
export const DEFAULT_ISS = 0.03;
/** Alíquota de quem não tem serviço por trás (histórico das planilhas, somas sem serviço). */
export const TAX_RATE = PIS_COFINS + DEFAULT_ISS;
export const taxRateOf = (w: { iss_rate?: number | string | null } | null | undefined) => {
  const v = w?.iss_rate;
  const iss = v == null || v === "" || !Number.isFinite(Number(v)) ? DEFAULT_ISS : Number(v);
  return PIS_COFINS + iss;
};
export const KM_RATE = 1.35;
export const DEFAULT_HOURS = 8;
export const ITEMS = [
  { key: "mo", label: "Mão de obra" },
  { key: "transporte", label: "Transporte" },
  { key: "ferramentas", label: "Ferramentas" },
  { key: "materiais", label: "Materiais" },
  { key: "andaimes", label: "Andaimes" },
] as const;
export type ItemKey = (typeof ITEMS)[number]["key"];
export const entryItem = (cat: string): ItemKey | null =>
  cat === "mao_obra" ? "mo" : cat === "terceiros" ? "transporte" : cat === "ferramentas" || cat === "materiais" || cat === "andaimes" ? cat : null;
export const monthLabel = (ym: string) => {
  const [y, m] = ym.split("-");
  return `${m}/${y}`;
};
export const monthEnd = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return `${ym}-${String(new Date(y!, m!, 0).getDate()).padStart(2, "0")}`;
};
/**
 * Fração do mês dentro do período escolhido por dias (Resultados): dias do mês entre fromDate e toDate ÷ dias do mês.
 * Sem datas (ou mês inteiro dentro do período) = 1. Faturamento, andamento e pedidos de um mês parcial entram por essa fração.
 */
export function monthShare(ym: string, fromDate?: string | null, toDate?: string | null): number {
  if (!fromDate && !toDate) return 1;
  const first = `${ym}-01`, last = monthEnd(ym);
  const a = fromDate && fromDate > first ? fromDate : first;
  const b = toDate && toDate < last ? toDate : last;
  if (a > b) return 0;
  const days = (x: string, y: string) => Math.round((Date.parse(`${y}T12:00:00Z`) - Date.parse(`${x}T12:00:00Z`)) / 86_400_000) + 1;
  return days(a, b) / days(first, last);
}

export { fetchAll };

const RESPLIT_AT = new Map<string, number>();

/** Query-scoped shared inputs: no singleton cache across users or requests. */
export async function loadResultShared(): Promise<Awaited<ReturnType<typeof loadResultSharedByTable>>> {
  const r = await bulkRpc<any>("finance_shared_rows");
  if (!r) return loadResultSharedByTable();
  const ok = (data: any[]) => ({ data, error: null }) as any;
  return {
    people: r.people, noVtRows: r.noVtRows, leaves: r.leaves, vtRules: ok(r.vtRules), dbRules: ok(r.dbRules), tbRules: ok(r.tbRules), cityDist: ok(r.cityDist),
    allRdoWorkforce: r.rdoWorkforce, daysOff: r.daysOff, vacations: r.vacations, lodgingStays: r.lodgingStays, industryIds: r.industryIds,
    apptDays: apptDaysOf(r.appts), mirrorDays: r.mirrorDays as MirrorDay[],
  };
}
/** Leitura antiga, tabela por tabela (reserva da finance_shared_rows). */
async function loadResultSharedByTable() {
  const mirrorDaysP = loadMirrorDays();
  const [people, noVtRows, leaves, vtRules, dbRules, tbRules, cityDist, allRdoWorkforce, daysOff, vacations, lodgingStays, industryIds, apptDays] = await Promise.all([
    fetchAll<any>((a, b) => supabase.from("collaborators").select(PEOPLE_COLS).order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("daily_status_entries").select("schedule_id, collaborator_id, daily_schedules(schedule_date)").in("box_key", ["folga", "ferias", "afastado", "falta", "atestado", "medico", "interjornada", "licenca", "abono"]).order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("medical_leaves").select("collaborator_id, start_date, end_date").order("id").range(a, b)),
    supabase.from("transport_voucher_rules").select("*").eq("active", true),
    supabase.from("driver_bonus_rules").select("*").eq("active", true),
    supabase.from("travel_bonus_rules").select("*").eq("active", true),
    supabase.from("city_distances").select("city_a, city_b, km"),
    fetchAll<any>((a, b) => supabase.from("rdo_workforce").select("work_id, collaborator_id, report_date").order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("days_off").select("collaborator_id, date, end_date").order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("vacations").select("collaborator_id, start_date, end_date").order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("lodging_stays").select("collaborator_id, lodging, start_date, end_date").order("id").range(a, b)).catch(() => [] as any[]),
    loadIndustryIds(),
    loadApptDays(),
  ]);
  for (const result of [vtRules, dbRules, tbRules, cityDist]) if (result.error) throw result.error;
  const mirrorDays = await mirrorDaysP;
  return { people, noVtRows, leaves, vtRules, dbRules, tbRules, cityDist, allRdoWorkforce, daysOff, vacations, lodgingStays, industryIds, apptDays, mirrorDays };
}

/**
 * Horas reais do espelho de ponto (22/12/2026, pedido do usuário): dias "trabalho" com minutos dos espelhos importados
 * (Remuneração › Comparativo; timesheet_mirror_days). No custo de mão de obra a pessoa/dia com espelho usa essas horas
 * (normais + extras) no lugar das do RDO; a divisão entre serviços no mesmo dia continua pela do RDO/escala.
 */
export type MirrorDay = { collaborator_id: string; work_date: string; minutes: number };
export async function loadMirrorDays(): Promise<MirrorDay[]> {
  const rows = await fetchAll<any>((a, b) =>
    supabase.from("timesheet_mirror_days")
      .select("id, work_date, normal_min, extra_min, holiday_min, timesheet_mirrors!inner(collaborator_id)")
      .eq("day_kind", "trabalho").not("timesheet_mirrors.collaborator_id", "is", null)
      .order("id").range(a, b),
  ).catch(() => [] as any[]);
  return rows
    .map((r: any) => ({ collaborator_id: r.timesheet_mirrors?.collaborator_id as string, work_date: String(r.work_date).slice(0, 10), minutes: Number(r.normal_min ?? 0) + Number(r.extra_min ?? 0) + Number(r.holiday_min ?? 0) }))
    .filter((r) => r.collaborator_id && r.minutes > 0);
}
const MIRROR_MAPS = new WeakMap<object, Map<string, number>>();
/** colaborador|data → horas do espelho (dois espelhos no mesmo dia: o maior). */
export function mirrorHoursMap(days: MirrorDay[] | null | undefined): Map<string, number> {
  if (!days) return new Map();
  const hit = MIRROR_MAPS.get(days);
  if (hit) return hit;
  const m = new Map<string, number>();
  for (const d of days) {
    const k = `${d.collaborator_id}|${d.work_date}`;
    m.set(k, Math.max(m.get(k) ?? 0, d.minutes / 60));
  }
  MIRROR_MAPS.set(days, m);
  return m;
}

/** Horas de uma pessoa num serviço do cliente: [serviço, mês, horas, colaborador]. */
export type IntegHour = [string, string, number, string];
type IntegBucket = { total: number; byWork: Map<string, number> };
export type IntegIndex = { all: Map<string, IntegBucket>; person: Map<string, IntegBucket>; family: Map<string, IntegBucket> };
/** Família do cargo: sem o nível (N1–N4); tudo que é de andaime vira "andaime". */
export function positionFamily(name?: string | null): string {
  const n = String(name ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+n\s*\d+\s*$/, "").trim();
  return n.includes("andaime") ? "andaime" : n;
}
export function integIndexOf(rows: IntegHour[], famOf: (id: string) => string): IntegIndex {
  const ix: IntegIndex = { all: new Map(), person: new Map(), family: new Map() };
  const add = (map: Map<string, IntegBucket>, key: string, wid: string, h: number) => {
    let b = map.get(key);
    if (!b) map.set(key, (b = { total: 0, byWork: new Map() }));
    b.total += h;
    b.byWork.set(wid, (b.byWork.get(wid) ?? 0) + h);
  };
  for (const [wid, m, h, id] of rows) {
    add(ix.all, m, wid, h);
    add(ix.person, `${id}|${m}`, wid, h);
    const fam = famOf(id);
    if (fam) add(ix.family, `${fam}|${m}`, wid, h);
  }
  return ix;
}
/** Parte da integração de uma pessoa que cabe aos serviços `mine` no mês. */
export function integShare(ix: IntegIndex, id: string, fam: string, month: string, mine: Set<string>): number {
  const p = ix.person.get(`${id}|${month}`), f = fam ? ix.family.get(`${fam}|${month}`) : undefined;
  const b = p && p.total > 0 ? p : f && f.total > 0 ? f : ix.all.get(month);
  if (!b || !(b.total > 0)) return 0;
  let h = 0;
  for (const [wid, v] of b.byWork) if (mine.has(wid)) h += v;
  return h / b.total;
}
/** A partir do ciclo de 26/11/2026: dia com ASO, treinamento ou integração agendado não conta como dia no serviço da escala. */
export const APPT_DAYS_FROM = "2026-11-26";
/** Dias (colaborador|data) com ASO, treinamento ou integração (não cancelados), como os quadros da Programação. */
export async function loadApptDays(): Promise<string[]> {
  const rows = await fetchAll<any>((a, b) => supabase.from("appointments").select("collaborator_id, scheduled_date, status")
    .in("type", ["aso", "treinamento", "integracao"]).gte("scheduled_date", APPT_DAYS_FROM).order("id").range(a, b));
  return apptDaysOf(rows);
}
function apptDaysOf(rows: any[]): string[] {
  return rows.filter((r) => r.collaborator_id && r.scheduled_date && r.status !== "cancelado").map((r) => `${r.collaborator_id}|${String(r.scheduled_date).slice(0, 10)}`);
}

/** Dia de ASO ou treinamento cobrado no serviço fixo do ADM (SIDE_WORK_ID). */
export type TrainingDay = { id: string; date: string; kind?: "aso" | "treinamento" };
/**
 * Dias (até hoje) em que a pessoa estava escalada para ASO ou treinamento, desde APPT_DAYS_FROM (antes, o dia ainda conta
 * no serviço da escala). Fora: cancelado, antes da admissão (exame admissional), dia com presença em RDO (a MO já está no
 * serviço) e dia de integração (custo do cliente).
 */
export function trainingDaysOf(appts: any[], rdoPresent: ReadonlySet<string>, today: string): TrainingDay[] {
  const key = (r: any) => `${r.collaborator_id}|${String(r.scheduled_date).slice(0, 10)}`;
  const live = appts.filter((r) => r.collaborator_id && r.scheduled_date && r.status !== "cancelado");
  const integ = new Set(live.filter((r) => r.type === "integracao").map(key));
  const out = new Map<string, TrainingDay>();
  for (const r of live) {
    const k = key(r), date = k.slice(-10);
    if ((r.type !== "aso" && r.type !== "treinamento") || date < APPT_DAYS_FROM || date > today || integ.has(k) || rdoPresent.has(k)) continue;
    if (r.collaborators?.hire_date && String(r.collaborators.hire_date).slice(0, 10) > date) continue;
    // Dia com os dois: fica como treinamento (o ASO costuma tomar só parte do dia).
    if (out.get(k)?.kind !== "treinamento") out.set(k, { id: r.collaborator_id, date, kind: r.type });
  }
  return [...out.values()].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}
/** Só lê quando o serviço fixo do ADM está no cálculo; nos demais, nada. */
export async function loadTrainingDays(workIds: readonly string[]): Promise<TrainingDay[]> {
  if (!workIds.includes(SIDE_WORK_ID)) return [];
  const today = SP_DAY.format(new Date());
  const appts = await fetchAll<any>((a, b) => supabase.from("appointments").select("type, collaborator_id, scheduled_date, status, collaborators(hire_date)")
    .in("type", ["aso", "treinamento", "integracao"]).gte("scheduled_date", APPT_DAYS_FROM).lte("scheduled_date", today).order("id").range(a, b));
  const ids = [...new Set(appts.map((r) => r.collaborator_id).filter(Boolean))] as string[];
  const parts: string[][] = [];
  for (let i = 0; i < ids.length; i += 150) parts.push(ids.slice(i, i + 150));
  const rdo = (await Promise.all(parts.map((part) => fetchAll<any>((a, b) => supabase.from("rdo_workforce").select("collaborator_id, report_date")
    .eq("present", true).in("collaborator_id", part).gte("report_date", APPT_DAYS_FROM).lte("report_date", today).order("id").range(a, b))))).flat();
  return trainingDaysOf(appts, new Set(rdo.map((r) => `${r.collaborator_id}|${String(r.report_date).slice(0, 10)}`)), today);
}

const PEOPLE_COLS = `id, position_id, salary, ${RATE_HISTORY_EMBED}, ${PAYROLL_HOURLY_EMBED}, full_name, contract_type, no_overtime_premium, city, vt_enabled, vt_always_full, travel_bonus_enabled, positions(name)`;

/** Clientes Indústria (frete extra com local digitado = viagem fora, sem prêmio motorista). */
export async function loadIndustryIds(): Promise<string[]> {
  const { data, error } = await supabase.from("clients").select("id").ilike("name", "%ind_stria%");
  if (error) throw error;
  return ((data ?? []) as any[]).map((c) => c.id as string).sort();
}

/** Serviços HH (dos ids pedidos) com RDO depois de `until`: para eles o corte "até o último RDO" não se aplica. */
export async function hhRdoAfter(workIds: string[], until: string): Promise<string[]> {
  const out: string[] = [];
  if (!workIds.length) return out;
  const { data: hh, error: e } = await supabase.from("works").select("id").in("id", workIds).eq("hh_enabled", true);
  if (e) throw e;
  for (const id of ((hh ?? []) as any[]).map((w) => w.id as string).sort()) {
    const { data, error } = await supabase.from("rdo_workforce").select("work_id").eq("work_id", id).gt("report_date", until).range(0, 0);
    if (error) throw error;
    if (data?.length) out.push(id);
  }
  return out;
}

/** Colunas da Transporte usadas pelos Resultados (fretes principal e extras, prêmio motorista). */
export const VS_COLS = "schedule_date, km, trips, extra_km, client_id, work_id, driver_id, driver_bonus, is_suzano_local, is_external, is_maintenance, external_place, place_toll, extra_client_ids, extra_driver_ids, extra_work_ids, extra_places, vehicles(km_rate, plate, assign_by_work), collaborators(full_name)";
export const isSuzanoName = (name: string | null | undefined) => /suzano/i.test(String(name ?? ""));
/** Linha da Transporte com frete para o cliente: principal, extra ou Suzano Local (só para a Suzano). */
export const vsTouchesClient = (v: any, clientId: string, suzano: boolean) =>
  v.client_id === clientId || ((v.extra_client_ids ?? []) as string[]).includes(clientId) || (suzano && v.is_suzano_local === true);
/** Motoristas das linhas (principal e fretes extras). */
export const vsDriverIds = (rows: any[]) => [...new Set(rows.flatMap((v) => [v.driver_id, ...((v.extra_driver_ids ?? []) as string[])]).filter(Boolean))].sort() as string[];
export const vsOfDrivers = (v: any, drivers: Set<string>) => (!!v.driver_id && drivers.has(v.driver_id)) || ((v.extra_driver_ids ?? []) as string[]).some((d) => !!d && drivers.has(d));
/** Clientes das linhas (principal e extras), para ler o transporte montado deles. */
export const vsClientIds = (rows: any[], extra: (string | null | undefined)[] = []) =>
  [...new Set([...extra, ...rows.flatMap((v) => [v.client_id, ...((v.extra_client_ids ?? []) as string[])])].filter(Boolean))].sort() as string[];

export function sliceResultRaw(raw: any, workId: string) {
  return { ...raw, clientWorkTravelRows: raw.clientWorkTravelRows ?? raw.workTravelRows, allocs: raw.allocs.filter((r: any) => r.work_id === workId), rdoWf: raw.rdoWf.filter((r: any) => r.work_id === workId), progress: raw.progress.filter((r: any) => r.work_id === workId), entries: raw.entries.filter((r: any) => r.work_id === workId), workTravelRows: raw.workTravelRows.filter((r: any) => r.work_id === workId) };
}

/** Dados comuns a todos os serviços (como loadResultShared), sem o rdo_workforce inteiro: a página Resultados guarda isto
 * em cache entre serviços; o RDO das pessoas em outros clientes continua lido só para quem aparece no serviço. */
export type ResultSharedInput = Omit<Awaited<ReturnType<typeof loadResultShared>>, "allRdoWorkforce"> & { allRdoWorkforce?: any[] | null };
export async function loadResultSharedLite(): Promise<ResultSharedInput> {
  const mirrorDaysP = loadMirrorDays();
  const [people, noVtRows, leaves, vtRules, dbRules, tbRules, cityDist, daysOff, vacations, lodgingStays, industryIds, apptDays] = await Promise.all([
    fetchAll<any>((a, b) => supabase.from("collaborators").select(PEOPLE_COLS).order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("daily_status_entries").select("schedule_id, collaborator_id, daily_schedules(schedule_date)").in("box_key", ["folga", "ferias", "afastado", "falta", "atestado", "medico", "interjornada", "licenca", "abono"]).order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("medical_leaves").select("collaborator_id, start_date, end_date").order("id").range(a, b)),
    supabase.from("transport_voucher_rules").select("*").eq("active", true),
    supabase.from("driver_bonus_rules").select("*").eq("active", true),
    supabase.from("travel_bonus_rules").select("*").eq("active", true),
    supabase.from("city_distances").select("city_a, city_b, km"),
    fetchAll<any>((a, b) => supabase.from("days_off").select("collaborator_id, date, end_date").order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("vacations").select("collaborator_id, start_date, end_date").order("id").range(a, b)),
    fetchAll<any>((a, b) => supabase.from("lodging_stays").select("collaborator_id, lodging, start_date, end_date").order("id").range(a, b)).catch(() => [] as any[]),
    loadIndustryIds(),
    loadApptDays(),
  ]);
  for (const result of [vtRules, dbRules, tbRules, cityDist]) if (result.error) throw result.error;
  return { people, noVtRows, leaves, vtRules, dbRules, tbRules, cityDist, allRdoWorkforce: null, daysOff, vacations, lodgingStays, industryIds, apptDays, mirrorDays: await mirrorDaysP };
}

/** Carrega os dados brutos de um serviço (ou de vários, em "Todos os serviços"). */
/**
 * opts.until (AAAA-MM-DD): último dia que interessa (fim do período pedido). Lê escala, RDO, Transporte e custos só até
 * esse dia (o andamento é acumulado: o começo nunca é cortado). Faturamento e andamento (% conclusão) continuam inteiros
 * porque definem o corte de contrato/andamento. Sem until, a leitura é a de sempre.
 *
 * Leituras em paralelo (01/12): só os lançamentos (work_entries) esperam as recorrências e o rateio, que são as únicas
 * gravações (e só em work_entries); cada consulta começa assim que chega o que ela precisa (cliente, serviços irmãos,
 * motoristas). `shared` pode vir como promessa (cache da página). As consultas e o resultado são os mesmos de antes.
 */
export async function loadWorkData(work: any, workIds: string[], canWrite: boolean, shared?: ResultSharedInput | Promise<ResultSharedInput>, opts: { until?: string | undefined } = {}): Promise<any> {
      const w = work;
      const until = opts.until;
      const upTo = (q: any, col: string) => (until ? q.lte(col, until) : q);
      const allocCols = (base: string) => (until ? base.replace("daily_schedules(schedule_date)", "daily_schedules!inner(schedule_date)") : base);
      const allocUpTo = (q: any) => upTo(q, "daily_schedules.schedule_date");
      const sharedP = shared ? Promise.resolve(shared) : null;
      const prep = (async () => {
        const generated = await supabase.rpc("generate_recurring_entries", { _work_ids: workIds });
        if (generated.error) throw generated.error;
        // Rateios vigentes: refaz pelas horas atuais (inclui serviços novos com horas no mês)
        if (canWrite && w.client_id && Date.now() - (RESPLIT_AT.get(w.client_id) ?? 0) > 5 * 60_000) {
          RESPLIT_AT.set(w.client_id, Date.now());
          const { data: sib } = await supabase.from("works").select("id").eq("client_id", w.client_id);
          await resplitClient((sib ?? []).map((x) => x.id)).catch(() => false);
        }
      })();
      const allocsP = fetchAll<any>((a, b) =>
        allocUpTo(supabase.from("daily_allocations").select(allocCols("work_id, collaborator_id, schedule_id, driver, vt_override, travel_bonus_override, daily_schedules(schedule_date)")).in("work_id", workIds)).order("id").range(a, b),
      );
      const rdoWfP = fetchAll<any>((a, b) =>
        upTo(supabase.from("rdo_workforce").select("work_id, collaborator_id, report_date, present, worked_hours, entry_time, exit_time, break_minutes, split_from_id, position_id, collaborators(position_id), rdos(shift)").in("work_id", workIds), "report_date").order("id").range(a, b),
      );
      const progressP: Promise<any> = Promise.resolve(supabase.from("work_progress").select("*").in("work_id", workIds).order("month"));
      // Faturamento sempre inteiro (corte do contrato); os demais lançamentos só até o fim do período.
      // Só esta leitura espera as recorrências/rateio (que gravam em work_entries).
      const entriesP = prep.then(() => fetchAll<any>((a, b) => {
        const q = supabase.from("work_entries").select("*").eq("sync_cancelled", false).in("work_id", workIds);
        return (until ? q.or(`category.eq.faturamento,entry_date.lte.${until}`) : q).order("entry_date", { ascending: false }).order("id").range(a, b);
      }));
      const peopleP = sharedP ? sharedP.then((s) => s.people) : fetchAll<any>((a, b) => supabase.from("collaborators").select(PEOPLE_COLS).order("id").range(a, b));
      const siblingsP: Promise<any> = w.client_id ? Promise.resolve(supabase.from("works").select("id, monthly_enabled, night_shift").eq("client_id", w.client_id)) : Promise.resolve({ data: [] as any[] });
      const clientP: Promise<any> = w.client_id
        ? Promise.resolve(supabase.from("clients").select("name, has_toll, toll_amount, city, distance_km, needs_transport_voucher").eq("id", w.client_id).maybeSingle())
        : Promise.resolve({ data: null as any });
      const sibIdsP = siblingsP.then((s) => ((s as any).data ?? []).map((x: any) => x.id) as string[]);
      const clientNameP = clientP.then((c) => (c as any).data?.name as string | undefined);
      // VT é marcado por cliente na Programação: lê de todos os serviços do cliente
      const workVtP = sibIdsP.then((sibIds) => fetchAll<any>((a, b) => supabase.from("schedule_work_vt").select("schedule_id, work_id, pays_vt").in("work_id", [...new Set([...workIds, ...sibIds])]).order("id").range(a, b)));
      const workTravelRowsP = sibIdsP.then((sibIds) => fetchAll<any>((a, b) => supabase.from("schedule_work_travel").select("schedule_id, work_id, pays_bonus").in("work_id", [...new Set([...workIds, ...sibIds])]).order("id").range(a, b)));
      const noVtRowsP = sharedP ? sharedP.then((s) => s.noVtRows) : fetchAll<any>((a, b) =>
        supabase.from("daily_status_entries").select("schedule_id, collaborator_id, daily_schedules(schedule_date)")
          .in("box_key", ["folga", "ferias", "afastado", "falta", "atestado", "medico", "interjornada", "licenca", "abono"]).order("id").range(a, b),
      );
      const leavesP = sharedP ? sharedP.then((s) => s.leaves) : fetchAll<any>((a, b) => supabase.from("medical_leaves").select("collaborator_id, start_date, end_date").order("id").range(a, b));
      const vtRulesP: Promise<any> = sharedP ? sharedP.then((s) => s.vtRules) : Promise.resolve(supabase.from("transport_voucher_rules").select("*").eq("active", true));
      const dbRulesP: Promise<any> = sharedP ? sharedP.then((s) => s.dbRules) : Promise.resolve(supabase.from("driver_bonus_rules").select("*").eq("active", true));
      const tbRulesP: Promise<any> = sharedP ? sharedP.then((s) => s.tbRules) : Promise.resolve(supabase.from("travel_bonus_rules").select("*").eq("active", true));
      const cityDistP: Promise<any> = sharedP ? sharedP.then((s) => s.cityDist) : Promise.resolve(supabase.from("city_distances").select("city_a, city_b, km"));
      const daysOffP = sharedP ? sharedP.then((s) => s.daysOff) : fetchAll<any>((a, b) => supabase.from("days_off").select("collaborator_id, date, end_date").order("id").range(a, b));
      const vacationsP = sharedP ? sharedP.then((s) => s.vacations) : fetchAll<any>((a, b) => supabase.from("vacations").select("collaborator_id, start_date, end_date").order("id").range(a, b));
      // Transporte: fretes do cliente (principal ou extra; Suzano Local só para a Suzano) e, para o Prêmio Motorista,
      // todas as linhas dos motoristas deles no período (o prêmio do dia é pela soma dos fretes de cada motorista).
      const vsP = clientNameP.then((clientName) => w.client_id
        ? fetchAll<any>((a, b) => upTo(supabase.from("vehicle_schedules").select(VS_COLS)
            .or(`client_id.eq.${w.client_id},extra_client_ids.cs.{${w.client_id}}${isSuzanoName(clientName) ? ",is_suzano_local.eq.true" : ""}`), "schedule_date").order("schedule_date").range(a, b))
        : ([] as any[]));
      const driverVsP = vsP.then((vs) => {
        const vsDrivers = vsDriverIds(vs);
        return vsDrivers.length
          ? fetchAll<any>((a, b) => upTo(supabase.from("vehicle_schedules").select(VS_COLS)
              .or(`driver_id.in.(${vsDrivers.join(",")}),extra_driver_ids.ov.{${vsDrivers.join(",")}}`), "schedule_date").order("schedule_date").range(a, b))
          : ([] as any[]);
      });
      const passengersP = driverVsP.then((driverVs) => {
        const passengerClients = w.client_id ? vsClientIds(driverVs, [w.client_id]).filter((id: string) => /^[0-9a-f-]{36}$/i.test(String(id))) : [];
        return passengerClients.length
          ? fetchAll<PassengerRow>((a, b) => upTo(supabase.from("transport_passengers").select("client_id, schedule_date, collaborator_id, vehicle_schedule_id").in("client_id", passengerClients), "schedule_date").order("schedule_date").range(a, b))
          : ([] as PassengerRow[]);
      });
      const industryIdsP: Promise<string[]> = sharedP ? sharedP.then((s) => s.industryIds ?? loadIndustryIds()) : loadIndustryIds();
      // HH com RDO depois do período: o corte "até o último RDO" fica no fim do período (como lendo tudo).
      const rdoAfterP = until ? hhRdoAfter(workIds, until) : Promise.resolve(undefined);
      const sibAllocsP = sibIdsP.then((sibIds) => sibIds.length
        ? fetchAll<any>((a, b) =>
            allocUpTo(supabase.from("daily_allocations").select(allocCols("work_id, collaborator_id, schedule_id, driver, vt_override, travel_bonus_override, daily_schedules(schedule_date)")).in("work_id", sibIds)).order("id").range(a, b),
          )
        : ([] as any[]));
      const sibRdoP = sibIdsP.then((sibIds) => sibIds.length
        ? fetchAll<any>((a, b) =>
            upTo(supabase.from("rdo_workforce").select("work_id, collaborator_id, report_date, present, worked_hours, entry_time, exit_time, break_minutes, split_from_id, rdos(shift)").in("work_id", sibIds), "report_date").order("id").range(a, b),
          )
        : ([] as any[]));
      const integApptsP = w.client_id
        ? fetchAll<any>((a, b) =>
            supabase.from("appointments").select("collaborator_id, scheduled_date, completed_date, status, pays_transport_voucher").eq("type", "integracao").eq("client_id", w.client_id!).order("id").range(a, b),
          )
        : Promise.resolve([] as any[]);
      const integBoxesP = clientNameP.then((clientName) => clientName
        ? fetchAll<any>((a, b) =>
            supabase.from("daily_status_entries").select("schedule_id, box_key, collaborator_id, daily_schedules(schedule_date)").eq("box_key", `integracao:${clientName}`).order("id").range(a, b),
          ).then((rows) => withIntegrationTravel(rows, [`integracao:${clientName}`]).then((r) => r.map(({ schedule_id: _s, box_key: _k, ...x }: any) => x)))
        : ([] as any[]));
      const clientRdosP = sibIdsP.then((sibIds) => fetchAll<any>((a, b) => upTo(supabase.from("rdos").select("work_id, report_date").in("work_id", [...new Set([...workIds, ...sibIds])]), "report_date").order("id").range(a, b)));
      const supportRowsP: Promise<any> = w.client_id ? Promise.resolve(supabase.from("result_support_allocations").select("collaborator_id").eq("client_id", w.client_id)) : Promise.resolve({ data: [] });
      const allRdoWorkforceP: Promise<any[] | null> = sharedP ? sharedP.then((s) => s.allRdoWorkforce ?? null) : Promise.resolve(null);
      // Integração lançada num serviço (aba Serviços): esse serviço arca com o dia todo; sem linha = rateio.
      const integChoicesP = w.client_id
        ? fetchAll<any>((a, b) => upTo(supabase.from("integration_service_choices").select("collaborator_id, schedule_date, work_id").eq("client_id", w.client_id!), "schedule_date").order("schedule_date").order("collaborator_id").range(a, b))
        : Promise.resolve([] as any[]);
      // RDO das mesmas pessoas em outros clientes (dia dividido): sem o lote do Financeiro, lê só quem aparece neste
      // cliente, em vez da tabela rdo_workforce inteira (blocos de 150 pessoas em paralelo, na mesma ordem).
      const otherRdoP = allRdoWorkforceP.then(async (allRdoWorkforce) => {
        if (allRdoWorkforce) return allRdoWorkforce;
        const [allocs, rdoWf, sibAllocs, sibRdo] = await Promise.all([allocsP, rdoWfP, sibAllocsP, sibRdoP]);
        const ids = [...new Set([...allocs, ...rdoWf, ...sibAllocs, ...sibRdo].map((r: any) => r.collaborator_id).filter(Boolean))] as string[];
        const parts: string[][] = [];
        for (let i = 0; i < ids.length; i += 150) parts.push(ids.slice(i, i + 150));
        const lists = await Promise.all(parts.map((part) => fetchAll<any>((a, b) => upTo(supabase.from("rdo_workforce").select("work_id, collaborator_id, report_date").in("collaborator_id", part), "report_date").order("id").range(a, b))));
        return lists.flat();
      });
      // Alojamentos (regras de VT e prêmio viagem: lib/lodging.ts).
      // Feriados por cliente (exceções de Configurações › Feriados): ajustam a lista geral no custo de mão de obra.
      const clientHolidaysP: Promise<any[]> = w.client_id
        ? Promise.resolve(supabase.from("client_holidays").select("client_id, date, is_holiday, name").eq("client_id", w.client_id)).then((r: any) => r.data ?? [])
        : Promise.resolve([]);
      const lodgingStaysP: Promise<any[]> = sharedP
        ? sharedP.then((s) => s.lodgingStays)
        : fetchAll<any>((a, b) => supabase.from("lodging_stays").select("collaborator_id, lodging, start_date, end_date").order("id").range(a, b)).catch(() => [] as any[]);
      const [
        allocs, rdoWf, progress, entries, people, siblings, client,
        workVt, workTravelRows, noVtRows, leaves, vtRules, dbRules, tbRules, cityDist, daysOff, vacations,
        vs, driverVs, passengers, industryIds, rdoAfter,
        sibAllocs, sibRdo, integAppts, integBoxes, clientRdos, supportRows, otherRdo, integChoices,
        clientHolidays, lodgingStays, sibIds, apptDays, mirrorDays, trainingDays,
      ] = await Promise.all([
        allocsP, rdoWfP, progressP, entriesP, peopleP, siblingsP, clientP,
        workVtP, workTravelRowsP, noVtRowsP, leavesP, vtRulesP, dbRulesP, tbRulesP, cityDistP, daysOffP, vacationsP,
        vsP, driverVsP, passengersP, industryIdsP, rdoAfterP,
        sibAllocsP, sibRdoP, integApptsP, integBoxesP, clientRdosP, supportRowsP, otherRdoP, integChoicesP,
        clientHolidaysP, lodgingStaysP, sibIdsP,
        sharedP ? sharedP.then((s: any) => s.apptDays ?? loadApptDays()) : loadApptDays(),
        sharedP ? sharedP.then((s: any) => s.mirrorDays ?? loadMirrorDays()) : loadMirrorDays(),
        loadTrainingDays(workIds),
      ]);
      const supportResult = supportRows as { data: { collaborator_id: string }[] | null; error?: unknown };
      if (supportResult.error) throw supportResult.error;
      return {
        apptDays,
        mirrorDays,
        trainingDays,
        clientHolidays,
        clientRdos, otherClientRdos: ((own) => otherRdo.filter((r: any) => !own.has(r.work_id)))(new Set<string>([...workIds, ...sibIds])), supportIds: (supportResult.data ?? []).map((r) => r.collaborator_id),
        allocs,
        sibAllocs,
        sibRdo,
        integAppts,
        integBoxes,
        integChoices,
        rdoWf,
        progress: progress.data ?? [],
        // Faturamento com mês de competência: cálculos usam a competência; doc_date guarda a data real
        entries: activeFinancialEntries(entries).map((e: any) =>
          e.category === "faturamento" && e.competence_month && e.competence_month !== String(e.entry_date).slice(0, 7)
            ? { ...e, doc_date: e.entry_date, entry_date: `${e.competence_month}-01` }
            : e,
        ),
        people,
        monthlyIds: (((siblings as any).data ?? []) as any[]).filter((x) => x.monthly_enabled).map((x) => x.id as string),
        nightIds: (((siblings as any).data ?? []) as any[]).filter((x) => x.night_shift).map((x) => x.id as string),
        siblingCount: Math.max(1, (siblings as any).data?.length ?? 1),
        vs,
        driverVs,
        passengers,
        industryIds,
        ...(rdoAfter ? { rdoAfter } : {}),
        client: (client as any).data,
        workVt,
        workTravelRows,
        clientWorkTravelRows: workTravelRows,
        noVtRows,
        leaves,
        daysOff,
        vacations,
        lodgingStays,
        vtRules: vtRules.data ?? [],
        dbRules: dbRules.data ?? [],
        tbRules: tbRules.data ?? [],
        cityDist: cityDist.data ?? [],
      };
}

/** fromDate/toDate (AAAA-MM-DD): período por dias da aba Resultados. Sem eles o cálculo é por mês inteiro, como sempre. */
export type BaseOpts = { isAll: boolean; workIds: string[]; holidays: string[]; allWorks: any[]; selectedMonths?: readonly string[]; accumulated?: boolean; fromDate?: string | undefined; toDate?: string | undefined;
  /** Hoje (AAAA-MM-DD, horário de Brasília); só para testes. Pedido de serviço mensal com data depois de hoje não é receita. */
  today?: string };

/** Contrato: work_id → último dia do mês do último faturamento (custos depois disso não entram). */
export function contractCutoffs(work: any, entries: any[], isAll: boolean, allWorks?: any[]) {
  const contracts = new Set<string>(
    isAll ? (allWorks ?? []).filter((x: any) => x.contract_enabled).map((x: any) => x.id) : work?.contract_enabled ? [work.id] : [],
  );
  const last = new Map<string, string>();
  for (const e of entries ?? []) {
    if (e.category !== "faturamento" || !contracts.has(e.work_id)) continue;
    const ym = String(e.entry_date).slice(0, 7);
    if (ym > (last.get(e.work_id) ?? "")) last.set(e.work_id, ym);
  }
  return new Map([...last].map(([k, ym]) => [k, monthEnd(ym)]));
}

/** Cálculo base (custos realizados, andamento, receita e margem por mês). */
/**
 * Contexto do cliente reaproveitado entre os serviços do mesmo cliente (Fechamento calcula
 * vários serviços com os mesmos dados do cliente, 2× cada). Só é usado quando os RDOs do
 * serviço já estão, um a um e sem ambiguidade, entre os RDOs do cliente — aí as horas por
 * pessoa/dia, o rateio de apoio e a base da integração são exatamente os mesmos. Senão o
 * cálculo segue o caminho original.
 */
type ClientCtx = {
  byAlloc?: { appt: unknown; mirror: unknown; hours: Map<any, number>; absent: Map<any, boolean> };
  deps: unknown[];
  rdoKey: Map<string, any>;
  /** A linha de RDO do cliente de cada "serviço|pessoa|dia" (a última, quando repetida). */
  tripleRow: Map<string, any>;
  workRdoDays: Set<string>;
  elsewhere: Set<string>;
  absent: (id: string, date: string) => boolean;
  tripleCount: Map<string, number>;
  pairCount: Map<string, number>;
  weights?: Map<string, Map<string, number>>;
  integHours?: IntegHour[];
  /** Índice de integHours: soma do cliente por mês e as linhas de cada serviço, na ordem original das somas. */
  integIndex?: { of: unknown; ix: IntegIndex };
  /** Pessoa|dia das escalações sem RDO próprio que entram em integHours e têm RDO em mais de um serviço. */
  integMulti?: Set<string>;
  /**
   * "colaborador|dia" com horas por escala em algum serviço do cliente (não cobra a integração de novo): `present` pelo
   * RDO do cliente; `multi` = os dias com escalação em que a pessoa tem RDO em mais de um serviço.
   */
  labor?: { present: Set<string>; multi: Set<string> };
  /** O contexto visto por cada serviço (pela lista de RDOs dele): a conferência é feita uma vez por serviço. */
  uses?: WeakMap<any[], ClientUse | null>;
  /** Escalações em dia dividido entre serviços (RDO com parts): só elas podem render MO a outro serviço. */
  splitRows?: any[];
  /** O que depende do período (corte, início e meses escolhidos), guardado por período. */
  plans?: Map<string, ClientPlan>;
  /** Máximo de pessoas de cada serviço em dia dividido, pela escala inteira do cliente. */
  maxSplit?: Map<string, number>;
};
/**
 * Dados do cliente já recortados pelo período: os mesmos para todos os serviços do cliente (um cliente chega a ter mais
 * de cem serviços, e cada um refazia estas passagens pela escala inteira do cliente, duas vezes).
 */
type ClientPlan = {
  deps: unknown[];
  /** Escalações do cliente dentro do período, na ordem lida. */
  sibAllocs: any[];
  /** Serviço → último dia com escalação no período (para saber se o corte do próprio serviço tira alguma linha). */
  lastAlloc: Map<string, string>;
  vs: any[];
  days?: ClientDays;
  bonus?: { day: BonusDay<any>; freight: BonusFreight<any>; amount: number }[];
  /** Fretes do cliente no período (o principal e os extras de cada linha da Transporte), na ordem lida. */
  freights?: { client: string | undefined; suzano: boolean; toll: number; list: ClientFreight[] };
};
type ClientFreight = { v: any; km: number; trips: number; kmCost: number; toll: number; workId: string | null };
/** Uma passagem pelas escalações do cliente no período: tudo o que não depende do serviço calculado. */
type ClientDays = {
  dayWorks: Map<string, Map<string, number>>;
  sibWorkSet: Set<string>;
  maxSplit: Map<string, number>;
  dayTotal: Map<string, number>;
  dayHoursTotal: Map<string, number>;
  /** Escalações com dia e sem ausência (na ordem lida), o dia e as horas de cada uma. */
  rows: any[]; dts: string[]; hrs: number[];
  /** Posições, em rows, das linhas de cada serviço (fora o apoio) e das pessoas de apoio. */
  own: Map<string, number[]>; sup: number[];
  /** Posições por dia e, só para pessoa com RDO em mais de um serviço no dia, por "pessoa|dia". */
  index?: { byDay: Map<string, number[]>; byKey: Map<string, number[]> };
};
const MAX_PLANS = 32;
function clientPlan(ctx: ClientCtx, raw: any, key: string, okDate: (dt?: string | null) => boolean): ClientPlan {
  const plans = (ctx.plans ??= new Map<string, ClientPlan>());
  const deps = [raw.apptDays, raw.mirrorDays, raw.vs, raw.driverVs, raw.dbRules, raw.industryIds, raw.passengers, raw.people];
  const hit = plans.get(key);
  if (hit && sameDeps(hit.deps, deps)) return hit;
  const sibAllocs = (raw.sibAllocs as any[]).filter((a) => okDate(a.daily_schedules?.schedule_date));
  const lastAlloc = new Map<string, string>();
  for (const a of sibAllocs) {
    const dt = a.daily_schedules?.schedule_date as string | undefined;
    if (!dt || !a.work_id) continue;
    const day = dt.slice(0, 10);
    if (day > (lastAlloc.get(a.work_id) ?? "")) lastAlloc.set(a.work_id, day);
  }
  const plan: ClientPlan = { deps, sibAllocs, lastAlloc, vs: (raw.vs as any[]).filter((v) => okDate(v.schedule_date)) };
  plans.delete(key);
  plans.set(key, plan);
  if (plans.size > MAX_PLANS) plans.delete(plans.keys().next().value as string);
  return plan;
}
/** Junta duas listas crescentes de posições numa só, crescente. */
function mergeAscending(a: number[], b: number[]): number[] {
  if (!b.length) return a;
  if (!a.length) return b;
  const out: number[] = [];
  let i = 0, j = 0;
  while (i < a.length && j < b.length) out.push(a[i]! <= b[j]! ? a[i++]! : b[j++]!);
  while (i < a.length) out.push(a[i++]!);
  while (j < b.length) out.push(b[j++]!);
  return out;
}
const CLIENT_CTX = new WeakMap<object, ClientCtx>();
/** Só para testes: desliga o reaproveitamento para comparar com o caminho original. */
export const clientContextCache = { enabled: true };
const ABSENCE_FN = new WeakMap<object, { deps: unknown[]; fn: (id: string, date: string) => boolean }>();
const sameDeps = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]);
function absenceFor(raw: any) {
  const deps = [raw.daysOff, raw.vacations, raw.leaves, raw.noVtRows];
  const key = raw.noVtRows ?? raw;
  const hit = ABSENCE_FN.get(key);
  if (hit && sameDeps(hit.deps, deps)) return hit.fn;
  const fn = resultAbsenceCheck(raw);
  ABSENCE_FN.set(key, { deps, fn });
  return fn;
}
/**
 * O contexto do cliente visto por um serviço. `ov` = dias em que a pessoa tem RDO em mais de um serviço do cliente (sem o
 * dia dividido) e, para este serviço, vale o RDO dele no lugar do último do cliente. `multi` = há algum dia assim.
 */
type ClientUse = { ctx: ClientCtx; multi: boolean; ov: Map<string, any> | null; weights?: Map<string, Map<string, number>> };
function clientContext(raw: any): ClientUse | null {
  const sibRdo: any[] = raw.sibRdo ?? [];
  if (!clientContextCache.enabled || !raw.sibAllocs || !sibRdo.length) return null;
  const deps = [sibRdo, raw.clientRdos, raw.otherClientRdos, raw.supportIds, raw.daysOff, raw.vacations, raw.leaves, raw.noVtRows];
  let ctx = CLIENT_CTX.get(raw.sibAllocs);
  if (!ctx || !sameDeps(ctx.deps, deps)) {
    const tripleCount = new Map<string, number>();
    const tripleRow = new Map<string, any>();
    const pairCount = new Map<string, number>();
    for (const r of sibRdo) {
      const t = `${r.work_id}|${r.collaborator_id}|${r.report_date}`;
      tripleCount.set(t, (tripleCount.get(t) ?? 0) + 1);
      tripleRow.set(t, r);
      if (r.collaborator_id) { const k = `${r.collaborator_id}|${r.report_date}`; pairCount.set(k, (pairCount.get(k) ?? 0) + 1); }
    }
    ctx = {
      deps, tripleCount, tripleRow, pairCount,
      rdoKey: rdoByPersonDay(sibRdo),
      workRdoDays: new Set<string>([...(raw.clientRdos ?? []), ...sibRdo].map((r: any) => `${r.work_id}|${String(r.report_date).slice(0, 10)}`)),
      elsewhere: elsewhereIndex(raw.otherClientRdos ?? NONE),
      absent: absenceFor(raw),
    };
    CLIENT_CTX.set(raw.sibAllocs, ctx);
  }
  const rdoWf: any[] = raw.rdoWf ?? NONE;
  const uses = (ctx.uses ??= new WeakMap<any[], ClientUse | null>());
  const known = uses.get(rdoWf);
  if (known !== undefined) return known;
  const use = clientUse(ctx, rdoWf);
  uses.set(rdoWf, use);
  return use;
}
function clientUse(ctx: ClientCtx, rdoWf: any[]): ClientUse | null {
  // Cada RDO do serviço precisa ser exatamente um RDO do cliente (mesmo serviço, pessoa e dia, sem duplicata)
  let multi = false;
  let ov: Map<string, any> | null = null;
  for (const r of rdoWf) {
    const t = `${r.work_id}|${r.collaborator_id}|${r.report_date}`;
    if (ctx.tripleCount.get(t) !== 1) return null;
    if (!r.collaborator_id) continue;
    const k = `${r.collaborator_id}|${r.report_date}`;
    if (ctx.pairCount.get(k) === 1) continue;
    // A pessoa tem RDO em mais de um serviço do cliente nesse dia. No cálculo original, o RDO do próprio serviço vale
    // no lugar do último lido no cliente; com o dia dividido (parts), a linha somada é a mesma para todos.
    multi = true;
    const base = ctx.rdoKey.get(k);
    const mine = ctx.tripleRow.get(t);
    if (base !== mine && !base?.parts) (ov ??= new Map<string, any>()).set(k, mine);
  }
  return { ctx, multi, ov };
}

/** Mês anterior (AAAA-MM). */
export function prevMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/**
 * Receita pelo faturado dos serviços não mensais (sem Contrato/HH) que ainda não têm andamento lançado.
 * at(ym) = soma, nesses serviços, do faturado até ym: antes do período (raw, inteiro) + dentro do período
 * (d.entries, já filtrado por período/meses e proporcional aos dias). Com base=true conta só o anterior ao período.
 * O serviço sai da soma a partir do primeiro mês com andamento, quando a receita passa a ser pedido × andamento.
 */
function billedFallback(work: any, raw: any, d: any, works: any[], pStart: string, share: (ym: string) => number) {
  const ok = new Set(works.filter((w: any) => w && !w.monthly_enabled && !w.contract_enabled && !w.hh_enabled).map((w: any) => w.id as string));
  if (!ok.size) return { at: () => 0 };
  const single = works.length === 1 ? (work?.id as string | undefined) : undefined;
  const wid = (x: any) => (x.work_id ?? single) as string | undefined;
  const firstProg = new Map<string, string>();
  for (const p of d.progress ?? []) {
    const id = wid(p), ym = String(p.month).slice(0, 7);
    if (id && (!firstProg.has(id) || ym < firstProg.get(id)!)) firstProg.set(id, ym);
  }
  const bills: { id: string; ym: string; v: number }[] = [];
  const bill = (e: any) => e.category === "faturamento" && ok.has(wid(e) ?? "");
  if (pStart) for (const e of raw.entries ?? []) if (bill(e) && String(e.entry_date).slice(0, 7) < pStart) bills.push({ id: wid(e)!, ym: String(e.entry_date).slice(0, 7), v: Number(e.amount) || 0 });
  for (const e of d.entries ?? []) if (bill(e) && (!pStart || String(e.entry_date).slice(0, 7) >= pStart)) bills.push({ id: wid(e)!, ym: String(e.entry_date).slice(0, 7), v: (Number(e.amount) || 0) * share(String(e.entry_date).slice(0, 7)) });
  return {
    at: (ym: string, base = false) => bills.reduce((a, b) => {
      if (b.ym > ym || (base && pStart && b.ym >= pStart)) return a;
      const f = firstProg.get(b.id);
      return f && f <= ym ? a : a + b.v;
    }, 0),
  };
}

/** Índice montado uma vez por lista lida (a mesma lista serve a todos os serviços do lote) e descartado junto com ela. Só leitura. */
const once = <V,>(make: (rows: any[]) => V) => { const memo = new WeakMap<any[], V>(); return (rows: any[]): V => { let v = memo.get(rows); if (v === undefined) { v = make(rows); memo.set(rows, v); } return v; }; };
const NONE: any[] = [];
const NO_INDEX: number[] = [];
const SP_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });
const peopleIndex = once((people) => ({
  rate: new Map<string, number>(people.map((p) => [p.id, Number(p.salary ?? 0)])),
  person: new Map<string, any>(people.map((p) => [p.id, p])),
  pj: new Set<string>(people.filter((p) => p.contract_type === "pj").map((p) => p.id)),
  noPrem: new Set<string>(people.filter((p) => p.no_overtime_premium).map((p) => p.id)),
  payRate: payrollRates(people, rateOn),
}));
const transportIndex = once((rows) => buildTransport(rows as PassengerRow[]));
const staysIndex = once((rows) => lodgingIndex(rows as LodgingStay[]));
const cityIndex = once((rows) => buildDistanceLookup(rows));
const apptIndex = once((rows) => new Set<string>(rows));
const noVtIndex = once((rows) => new Set<string>(rows.map((r) => `${r.schedule_id}|${r.collaborator_id}`)));
/** "colaborador|dia" com RDO em outro cliente; a lista é a mesma para todos os serviços do cliente. Só leitura. */
const elsewhereIndex = once((rows) => new Set<string>(rows.map((r) => `${r.collaborator_id}|${r.report_date}`)));
const workVtIndex = once((rows) => new Map<string, boolean>(rows.map((r) => [`${r.schedule_id}|${r.work_id}`, r.pays_vt])));
const workTravelIndex = once((rows) => new Map<string, boolean>(rows.map((v) => [`${v.schedule_id}|${v.work_id}`, v.pays_bonus])));
const namesIndex = once((people) => new Map<string, string>(people.map((p) => [p.id, p.full_name])));
const leavesIndex = once((rows) => { const by = new Map<string, any[]>(); for (const l of rows) { const list = by.get(l.collaborator_id); if (list) list.push(l); else by.set(l.collaborator_id, [l]); } return by; });

export function buildBase(work: any, raw: any, fromMonth: string, untilMonth: string, opts: BaseOpts) {
  if (!work || !raw) return null;
  const { isAll, workIds } = opts;
    // Fechamento: do início da obra até o último dia do mês selecionado
    let cut = untilMonth ? monthEnd(untilMonth) : "9999-12-31";
    // Período por dias: custos só até o último dia escolhido
    if (opts.toDate && opts.toDate < cut) cut = opts.toDate;
    const share = (ym: string) => monthShare(ym, opts.fromDate, opts.toDate);
    // Os cortes de custo abaixo (HH: último RDO; contrato: último faturamento; demais: último andamento) nunca param antes de
    // hoje (28/12, pedido do usuário): dia que já passou custa, com RDO ou, sem RDO, pelas horas padrão da escala. Eles só
    // seguram a escala futura.
    const todayCut = opts.today ?? SP_DAY.format(new Date());
    const untilToday = (dt: string) => (dt > todayCut ? dt : todayCut);
    if (!isAll && (work as any).hh_enabled) {
      const rdoEnd = raw.rdoWf.reduce((m: string, r: any) => (r.report_date > m ? r.report_date : m), "");
      const lastRdo = rdoEnd && untilToday(rdoEnd);
      // Leitura cortada no fim do período (loadWorkData until) com RDO depois dele: o último RDO real é posterior.
      if (lastRdo && lastRdo < cut && !(raw.rdoAfter ?? []).includes(work.id)) cut = lastRdo;
    }
    // Com mês inicial: só o que estiver dentro do período; sem mês inicial: desde o começo da obra
    const from = opts.fromDate ?? (fromMonth ? `${fromMonth}-01` : "");
    // Mesma regra de sempre (dia ≤ corte, dia ≥ início, mês entre os escolhidos), sem recortar o texto três vezes por linha.
    const anyMonth = !opts.selectedMonths?.length;
    const okDate = (dt?: string | null) => {
      if (!dt) return true;
      const day = dt.length === 10 ? dt : dt.slice(0, 10);
      return day <= cut && day >= from && (anyMonth || isResultMonth(dt.slice(0, 7), "", "", opts.selectedMonths));
    };
    // Faturamento é por mês (competência cai no dia 01): entra o mês do período, proporcional aos dias escolhidos.
    const byDays = !!(opts.fromDate || opts.toDate);
    const okBillMonth = (dt?: string | null) => !byDays ? okDate(dt) : !dt || (isResultMonth(dt.slice(0, 7), fromMonth, untilMonth, opts.selectedMonths) && dt.slice(0, 7) <= cut.slice(0, 7) && share(dt.slice(0, 7)) > 0);
    // Contrato: fim do mês do último faturamento do serviço (ou hoje, o que for depois)
    const contractCut = contractCutoffs(work, raw.entries, isAll, opts.allWorks);
    for (const [k, dt] of contractCut) contractCut.set(k, untilToday(dt));
    // Demais serviços: dia do último andamento (% conclusão) apontado (ou hoje, o que for depois)
    {
      const byId = new Map<string, any>((isAll ? opts.allWorks ?? [] : [work]).map((x: any) => [x.id, x]));
      const lastProg = new Map<string, string>();
      for (const p of raw.progress ?? []) {
        const dt = String(p.month).slice(0, 10);
        if (untilMonth && dt > monthEnd(untilMonth)) continue;
        const w = byId.get(p.work_id);
        if (!w || w.contract_enabled || w.hh_enabled || w.monthly_enabled || contractCut.has(p.work_id)) continue;
        if (dt > (lastProg.get(p.work_id) ?? "")) lastProg.set(p.work_id, dt);
      }
      for (const [k, dt] of lastProg) contractCut.set(k, untilToday(dt));
    }
    const okW = (wid: string | null | undefined, dt?: string | null) => {
      if (!okDate(dt)) return false;
      const c = wid ? contractCut.get(wid) : undefined;
      return !c || !dt || dt.slice(0, 10) <= c;
    };
    // Horas vêm do RDO de qualquer serviço do cliente (um RDO pode cobrir a equipe toda)
    const use = clientContext(raw);
    const ctx = use ? use.ctx : null;
    // Dias em que, para este serviço, vale o RDO dele e não o último do cliente (pessoa em dois RDOs no dia).
    const ov = use ? use.ov : null;
    // Horas e ausência de cada escalação: a mesma linha é consultada várias vezes no cálculo e em todos os serviços do
    // cliente; guardadas por linha (no contexto do cliente quando ele vale; senão só neste cálculo).
    const cacheOk = ctx && (!ctx.byAlloc || (ctx.byAlloc.appt === raw.apptDays && ctx.byAlloc.mirror === raw.mirrorDays));
    // Um serviço só (Financeiro, Resultados por serviço, Frota): o corte por contrato/andamento vale só para as linhas dele,
    // e o recorte do cliente no período é o mesmo para todos os serviços do cliente (plano guardado no contexto).
    const single = !isAll && workIds.length === 1 && workIds[0] === work.id;
    const plan = ctx && cacheOk && single ? clientPlan(ctx, raw, `${cut}|${from}|${opts.selectedMonths?.join(",") ?? ""}`, okDate) : null;
    const ownCut = single ? contractCut.get(work.id) : undefined;
    // true = o corte do próprio serviço não tira nenhuma escalação dele: a lista do cliente é a do plano, sem cópia.
    const sharedList = !!plan && (!ownCut || (plan.lastAlloc.get(work.id) ?? "") <= ownCut);
    // As horas por dia do cliente só são as guardadas quando nenhum RDO deste serviço troca as horas de alguém.
    const sharedDays = sharedList && !ov;
    const d = {
      ...raw,
      allocs: raw.allocs.filter((a: any) => okW(a.work_id, a.daily_schedules?.schedule_date)),
      sibAllocs: (sharedList ? plan!.sibAllocs
        : plan ? plan.sibAllocs.filter((a: any) => { if (a.work_id !== work.id) return true; const dt = a.daily_schedules?.schedule_date as string | undefined; return !dt || dt.slice(0, 10) <= ownCut!; })
        : raw.sibAllocs.filter((a: any) => okW(a.work_id, a.daily_schedules?.schedule_date))) as any[],
      rdoWf: raw.rdoWf.filter((r: any) => okW(r.work_id, r.report_date)),
      // sibRdo fica como veio (ninguém lê d.sibRdo: as contas usam raw.sibRdo, sem recorte de período).
      // Carros "Suzano Local" (sem cliente) entram só nos serviços da Suzano
      // Linhas da Transporte no período; o serviço de cada frete (principal ou extra) é conferido frete a frete.
      vs: (plan ? plan.vs : raw.vs.filter((v: any) => okDate(v.schedule_date))) as any[],
      entries: raw.entries.filter((e: any) => e.category === "faturamento" ? okBillMonth(e.entry_date) : okW(e.work_id, e.entry_date)),
      progress: raw.progress.filter((p: any) => !untilMonth || String(p.month).slice(0, 7) <= untilMonth),
    };
    const idSet = new Set(workIds);
    const { rate, person, pj, noPrem, payRate } = peopleIndex(d.people);
    /** Valor hora do colaborador na data (histórico: valor 210h desde 16/12/2026). */
    const rateAt = (id: string, date: string) => rateOn(person.get(id), date);
    const enc = (id: string) => (pj.has(id) ? 1 : ENCARGOS);
    // Custo por hora equivalente pela folha (payroll-cost.ts): o real do extrato lido ou, sem extrato ainda, o
    // provisório só de folha e encargos (refeição, EPI, transporte e VT já entram pelo valor exato). Sem o × 2,6.
    const realHourly = (id: string, date: string) => payRate(id, date, pj.has(id), opts.holidays as string[] | undefined);
    const rdoBase = ctx?.rdoKey ?? rdoByPersonDay([...(raw.sibRdo ?? []), ...raw.rdoWf]);
    let rdoKey = rdoBase;
    if (ov) { rdoKey = new Map(rdoBase); for (const [k, r] of ov) rdoKey.set(k, r); }
    const workRdoDays = ctx?.workRdoDays ?? new Set<string>([...(raw.clientRdos ?? []), ...(raw.sibRdo ?? []), ...raw.rdoWf].map((r: any) => `${r.work_id}|${String(r.report_date).slice(0, 10)}`));
    const elsewhere = ctx?.elsewhere ?? elsewhereIndex(raw.otherClientRdos ?? NONE);
    const absent = ctx?.absent ?? absenceFor(raw);
    // Dia com ASO, treinamento ou integração (quadro na Programação) e fora de RDO: não é dia no serviço da escala.
    const apptDay = apptIndex(raw.apptDays ?? NONE);
    // Horas reais do espelho de ponto, quando já importado: valem no lugar das do RDO (só em dia que já contaria horas).
    const mirrorH = mirrorHoursMap(raw.mirrorDays);
    const hoursWith = (rdo: Map<string, any>, key: string, workId: string) => {
      const [id = "", date = ""] = key.split("|");
      const h = resultHours(rdo.get(key), workRdoDays.has(`${workId}|${date}`) || apptDay.has(key), elsewhere.has(key), absent(id, date), date);
      return h > 0 && mirrorH.has(key) ? mirrorH.get(key)! : h;
    };
    const byAlloc = cacheOk ? (ctx.byAlloc ??= { appt: raw.apptDays, mirror: raw.mirrorDays, hours: new Map(), absent: new Map() }) : { hours: new Map<any, number>(), absent: new Map<any, boolean>() };
    // Horas guardadas por linha: sempre pelo RDO do cliente (valem para qualquer serviço dele).
    const sharedHours = (a: any, date: string) => { let v = byAlloc.hours.get(a); if (v === undefined) { v = hoursWith(rdoBase, `${a.collaborator_id}|${date}`, a.work_id); byAlloc.hours.set(a, v); } return v; };
    // Nos dias em que vale o RDO deste serviço, as horas são só deste cálculo (não vão para o que é guardado).
    const ovPeople = ov ? new Set<string>([...ov.values()].map((r) => r.collaborator_id as string)) : null;
    const ovHours = new Map<any, number>();
    const hoursA = !ov || !ovPeople ? sharedHours : (a: any, date: string) => {
      if (ovPeople.has(a.collaborator_id)) {
        const key = `${a.collaborator_id}|${date}`;
        if (ov.has(key)) { let v = ovHours.get(a); if (v === undefined) { v = hoursWith(rdoKey, key, a.work_id); ovHours.set(a, v); } return v; }
      }
      return sharedHours(a, date);
    };
    const absentA = (a: any, date: string) => { let v = byAlloc.absent.get(a); if (v === undefined) { v = absent(a.collaborator_id, date); byAlloc.absent.set(a, v); } return v; };
    const supportIds = new Set<string>(raw.supportIds ?? []);
    // Só o apoio usa os pesos: cliente sem pessoa de apoio não precisa calculá-los.
    // Pessoa com RDO em mais de um serviço no dia: nos pesos vale o RDO deste serviço, então eles são deste serviço (guardados com ele).
    const ownWeights = () => supportDailyWeights(raw.sibAllocs ?? [], [...(raw.sibRdo ?? []), ...raw.rdoWf], raw.clientRdos ?? [], supportIds, raw.otherClientRdos ?? [], absent);
    const weights = !supportIds.size ? new Map<string, Map<string, number>>() : !use ? ownWeights() : use.multi ? (use.weights ??= ownWeights())
      : (use.ctx.weights ??= supportDailyWeights(raw.sibAllocs ?? [], raw.sibRdo ?? [], raw.clientRdos ?? [], supportIds, raw.otherClientRdos ?? [], absent));
    const sourceAllocs: any[] = !supportIds.size ? d.allocs : [...d.allocs, ...(raw.sibAllocs ?? []).filter((a: any) => supportIds.has(a.collaborator_id) && !idSet.has(a.work_id) && okDate(a.daily_schedules?.schedule_date))];
    const fraction = (a: any, dt: string) => supportIds.has(a.collaborator_id) ? supportShare(weights, dt, a.work_id, idSet) : 1;
    const missingRdo: { id: string; workId: string; date: string; name: string; hours: number; removedHours: number; removedCost: number }[] = [];
    const missingSeen = new Set<string>();
    const supportNoActivity: { id: string; date: string; workId: string }[] = [];
    // laborClt: parte da MO que é de CLT (sem PJ), para a conferência com a folha real.
    const monthly = new Map<string, { labor: number; laborClt: number; transport: number; entries: number; billing: number }>();
    const bump = (ym: string, k: "labor" | "laborClt" | "transport" | "entries" | "billing", v: number) => {
      const m = monthly.get(ym) ?? { labor: 0, laborClt: 0, transport: 0, entries: 0, billing: 0 };
      m[k] += v;
      monthly.set(ym, m);
    };
    const seen = new Set<string>();
    const laborBy = new Map<string, { days: number; hours: number; cost: number }>();
    const laborHours = { normal: 0, extra: 0 };
    // Mesmas horas, por mês (dashboard do Financeiro soma só os meses escolhidos).
    const laborHoursYm = new Map<string, { normal: number; extra: number }>();
    // Só para exibir (dashboard dos Resultados): horas por dia (normais, extras 60% em dia útil/sábado, 100% domingo/feriado e sábado desde 16/12/2026)
    // e pessoas com horas no dia. Não entra em nenhum cálculo.
    const laborHoursDay = new Map<string, { normal: number; he60: number; he100: number; people: Set<string> }>();
    const addHoursYm = (date: string, normal: number, extra: number) => { const k = date.slice(0, 7); const h = laborHoursYm.get(k) ?? { normal: 0, extra: 0 }; h.normal += normal; h.extra += extra; laborHoursYm.set(k, h); };
    // MO de CLT por pessoa e mês ("colaborador|AAAA-MM"): conferência com a folha real (custo × horas pagas).
    const laborCltPersonYm = new Map<string, number>();
    // A mesma MO pela folha que paga o dia (ciclo 26–25), para a conferência por pessoa no Comparativo.
    const laborCltPersonCycle = new Map<string, number>();
    // Folhas (ciclos) que pagaram as horas de cada pessoa neste cálculo, para abrir o demonstrativo da hora.
    const laborCycles = new Map<string, Set<string>>();
    const addCltPerson = (id: string, date: string, v: number) => { const k = `${id}|${date.slice(0, 7)}`; laborCltPersonYm.set(k, (laborCltPersonYm.get(k) ?? 0) + v); const c = `${id}|${laborYm(date)}`; laborCltPersonCycle.set(c, (laborCltPersonCycle.get(c) ?? 0) + v); };
    const addCycle = (id: string, date: string) => { if (pj.has(id)) return; const s = laborCycles.get(id) ?? new Set<string>(); s.add(laborYm(date)); laborCycles.set(id, s); };
    const addLabor = (id: string, hours: number, cost: number, frac = 1) => {
      const l = laborBy.get(id) ?? { days: 0, hours: 0, cost: 0 };
      l.days += frac;
      l.hours += hours * frac;
      l.cost += cost * frac;
      laborBy.set(id, l);
    };
    const nightWorks = new Set<string>([...((d.nightIds ?? []) as string[]), ...((opts.allWorks ?? []) as any[]).filter((x) => x.night_shift).map((x) => x.id), ...(work?.night_shift ? [work.id] : [])]);
    const hol = new Set<string>(holidaysForClient((opts.holidays ?? []) as string[], work?.client_id, (d.clientHolidays ?? []) as ClientHoliday[]));
    // Rateio: dia sem divisão na aba Serviços (todos num só serviço) ou pessoa do RDO sem escalação
    // → custo dividido pela média de pessoas por serviço nos dias já divididos. Ao dividir, o rateio sai.
    // Uma passagem pelas escalações do cliente no período (pessoas e horas por dia, serviços por dia). Não depende do
    // serviço calculado: com o plano do cliente valendo, é feita uma vez por cliente e período.
    const clientDaysOf = (list: any[], hoursFor: (a: any, date: string) => number): ClientDays => {
      const dayWorks = new Map<string, Map<string, number>>();
      const sibWorkSet = new Set<string>();
      const dayTotal = new Map<string, number>(), dayHoursTotal = new Map<string, number>();
      const rows: any[] = [], dts: string[] = [], hrs: number[] = [];
      const own = new Map<string, number[]>(), sup: number[] = [];
      for (const a of list) {
        sibWorkSet.add(a.work_id);
        const dt = a.daily_schedules?.schedule_date as string | undefined;
        if (!dt || absentA(a, dt)) continue;
        const m = dayWorks.get(dt) ?? new Map<string, number>();
        m.set(a.work_id, (m.get(a.work_id) ?? 0) + 1);
        dayWorks.set(dt, m);
        dayTotal.set(dt, (dayTotal.get(dt) ?? 0) + 1);
        const h = hoursFor(a, dt);
        dayHoursTotal.set(dt, (dayHoursTotal.get(dt) ?? 0) + h);
        if (supportIds.has(a.collaborator_id)) sup.push(rows.length);
        else { const l = own.get(a.work_id); if (l) l.push(rows.length); else own.set(a.work_id, [rows.length]); }
        rows.push(a); dts.push(dt); hrs.push(h);
      }
      const maxSplit = new Map<string, number>();
      for (const m of dayWorks.values()) if (m.size >= 2) for (const [w, n] of m) maxSplit.set(w, Math.max(maxSplit.get(w) ?? 0, n));
      return { dayWorks, sibWorkSet, maxSplit, dayTotal, dayHoursTotal, rows, dts, hrs, own, sup };
    };
    // O que é guardado usa sempre as horas pelo RDO do cliente (valem para qualquer serviço dele).
    const cd = sharedList ? (plan!.days ??= clientDaysOf(plan!.sibAllocs, sharedHours)) : clientDaysOf(d.sibAllocs ?? [], hoursA);
    const { dayWorks, dayTotal } = cd;
    // Máximo de cada serviço em dia dividido: pela escala inteira do cliente, não só pela do período (30/12). Com o período
    // de um mês só, um único dia dividido 1 a 1 fazia todo dia de equipe grande do serviço sair da conta dele (Três
    // Corações, dezembro: os domingos de limpeza sumiam da MO em Resultados e ficavam no Financeiro, que lê tudo).
    const maxSplitOf = () => {
      const days = new Map<string, Map<string, number>>();
      for (const a of (raw.sibAllocs ?? []) as any[]) {
        const dt = a.daily_schedules?.schedule_date as string | undefined;
        if (!dt || absentA(a, dt)) continue;
        const m = days.get(dt) ?? new Map<string, number>();
        m.set(a.work_id, (m.get(a.work_id) ?? 0) + 1);
        days.set(dt, m);
      }
      const out = new Map<string, number>();
      for (const m of days.values()) if (m.size >= 2) for (const [w, n] of m) out.set(w, Math.max(out.get(w) ?? 0, n));
      return out;
    };
    const maxSplit = ctx && cacheOk ? (ctx.maxSplit ??= maxSplitOf()) : maxSplitOf();
    let dayHoursTotal = cd.dayHoursTotal;
    // Horas que mudam neste serviço (dia em que vale o RDO dele): só essas linhas e os dias delas são refeitos, na mesma
    // ordem de soma; o restante vem do que está guardado.
    let hoursOv: Map<number, number> | null = null;
    if (sharedList && ov) {
      let ix = cd.index;
      if (!ix) {
        ix = cd.index = { byDay: new Map<string, number[]>(), byKey: new Map<string, number[]>() };
        for (let i = 0; i < cd.rows.length; i++) {
          const dt = cd.dts[i]!;
          const l = ix.byDay.get(dt);
          if (l) l.push(i); else ix.byDay.set(dt, [i]);
          const k = `${cd.rows[i].collaborator_id}|${dt}`;
          if ((ctx!.pairCount.get(k) ?? 0) > 1) { const lk = ix.byKey.get(k); if (lk) lk.push(i); else ix.byKey.set(k, [i]); }
        }
      }
      const dirty = new Set<string>();
      for (const k of ov.keys()) for (const i of ix.byKey.get(k) ?? NO_INDEX) {
        const h = hoursA(cd.rows[i], cd.dts[i]!);
        if (h !== cd.hrs[i]) { (hoursOv ??= new Map<number, number>()).set(i, h); dirty.add(cd.dts[i]!); }
      }
      if (hoursOv) {
        dayHoursTotal = new Map(cd.dayHoursTotal);
        for (const dt of dirty) {
          let sum = 0;
          for (const i of ix.byDay.get(dt)!) sum += hoursOv.get(i) ?? cd.hrs[i]!;
          dayHoursTotal.set(dt, sum);
        }
      }
    }
    // Dia sem divisão (equipe inteira num só serviço, acima do máximo que esse serviço tem em dias divididos):
    // entra só no total do cliente (todos os serviços), nunca num serviço específico.
    let wholeClient = true;
    for (const w of cd.sibWorkSet) if (!idSet.has(w)) { wholeClient = false; break; }
    const unsplit = (dt: string) => {
      if (wholeClient || !maxSplit.size) return false;
      const m = dayWorks.get(dt);
      if (!m || m.size !== 1) return false;
      const [w, n] = [...m][0]!;
      // Só equipe geral não dividida (ex.: Indústria): bem acima do máximo do serviço e com equipe grande.
      // Variações normais de equipe (ex.: Três Corações) continuam contando no serviço.
      const max = maxSplit.get(w) ?? Infinity;
      return n >= 10 && n > max * 2;
    };
    const charge = (id: string, date: string, hours: number, frac: number) => {
      if (frac <= 0) return;
      const r = rdoKey.get(`${id}|${date}`);
      const isNight = r?.present && (r.rdos?.shift === "night" || nightWorks.has(r.work_id));
      const nh = isNight ? nightHours(r.entry_time?.slice(0, 5), r.exit_time?.slice(0, 5), r.break_minutes ?? 60) : 0;
      const real = realHourly(id, date);
      const cost = real != null ? laborCost(hours, real, true, date, hol, nh, noPrem.has(id)) : laborCost(hours, rateAt(id, date), pj.has(id), date, hol, nh, noPrem.has(id));
      const weekend = new Date(`${date}T12:00:00Z`).getUTCDay();
      const normal = weekend === 0 || weekend === 6 || hol.has(date) ? 0 : Math.min(hours, standardHours(date));
      laborHours.normal += normal * frac;
      laborHours.extra += (hours - normal) * frac;
      addHoursYm(date, normal * frac, (hours - normal) * frac);
      const hd = laborHoursDay.get(date) ?? { normal: 0, he60: 0, he100: 0, people: new Set<string>() };
      hd.normal += normal * frac;
      if (weekend === 0 || hol.has(date) || (weekend === 6 && date >= SATURDAY_100_FROM)) hd.he100 += (hours - normal) * frac; else hd.he60 += (hours - normal) * frac;
      hd.people.add(id);
      laborHoursDay.set(date, hd);
      addLabor(id, hours, cost, frac);
      addCycle(id, date);
      bump(date.slice(0, 7), "labor", cost * frac);
      if (!pj.has(id)) { bump(date.slice(0, 7), "laborClt", cost * frac); addCltPerson(id, date, cost * frac); }
    };
    // Dia dividido entre serviços do cliente (RDO): a MO do dia é rateada pelas horas de cada trecho, inclusive para o
    // serviço que recebeu a pessoa sem ela estar escalada nele.
    // Só linha de dia dividido (RDO com parts) pode passar no filtro abaixo; com o contexto do cliente elas ficam guardadas.
    const splitCandidates = () => ((raw.sibAllocs ?? []) as any[]).filter((a) => {
      const dt = a.daily_schedules?.schedule_date;
      return !!dt && !supportIds.has(a.collaborator_id) && !!rdoKey.get(`${a.collaborator_id}|${dt}`)?.parts;
    });
    const splitIn = (ctx ? (ctx.splitRows ??= splitCandidates()) : ((raw.sibAllocs ?? []) as any[])).filter((a: any) => {
      const dt = a.daily_schedules?.schedule_date;
      if (!dt || idSet.has(a.work_id) || supportIds.has(a.collaborator_id) || !okDate(dt)) return false;
      return (splitShare(rdoKey.get(`${a.collaborator_id}|${dt}`), idSet) ?? 0) > 0;
    });
    const laborFrac = (a: any, dt: string) => supportIds.has(a.collaborator_id) ? fraction(a, dt) : splitShare(rdoKey.get(`${a.collaborator_id}|${dt}`), idSet) ?? 1;
    for (const a of [...sourceAllocs, ...splitIn]) {
      const date = a.daily_schedules?.schedule_date as string | undefined;
      if (!date || absentA(a, date) || (!supportIds.has(a.collaborator_id) && unsplit(date))) continue;
      const key = `${a.collaborator_id}|${date}`;
      if (!rdoKey.has(key) && !elsewhere.has(key) && !apptDay.has(key) && workRdoDays.has(`${a.work_id}|${date}`) && idSet.has(a.work_id) && !missingSeen.has(key)) {
        missingSeen.add(key);
        missingRdo.push({ id: a.collaborator_id, workId: a.work_id, date, name: person.get(a.collaborator_id)?.full_name ?? "—", hours: 0, removedHours: plannedHours(date), removedCost: laborCost(plannedHours(date), rateAt(a.collaborator_id, date), pj.has(a.collaborator_id), date, hol, 0, noPrem.has(a.collaborator_id)) });
      }
      if (seen.has(key)) continue;
      seen.add(key);
      if (supportIds.has(a.collaborator_id) && !supportWeightsFor(weights, date)?.size && idSet.has(a.work_id)) supportNoActivity.push({ id: a.collaborator_id, date, workId: a.work_id });
      const hours = hoursA(a, date);
      if (hours > 0) charge(a.collaborator_id, date, hours, laborFrac(a, date));
    }
    // Serviço fixo do ADM: dia de ASO ou treinamento de cada pessoa, pela jornada normal (9 h de segunda a quinta, 8 h na
    // sexta e no fim de semana) ou pelas horas do espelho, quando já importado. Ausência cadastrada não conta.
    if (idSet.has(SIDE_WORK_ID)) for (const t of (raw.trainingDays ?? NONE) as TrainingDay[]) {
      const key = `${t.id}|${t.date}`;
      if (!okW(SIDE_WORK_ID, t.date) || seen.has(key) || absent(t.id, t.date)) continue;
      seen.add(key);
      const dow = new Date(`${t.date}T12:00:00Z`).getUTCDay();
      charge(t.id, t.date, mirrorH.get(key) ?? (dow === 0 || dow === 6 ? DEFAULT_HOURS : standardHours(t.date)), 1);
    }
    // Pessoa presente no RDO sem escalação em nenhum serviço do cliente: não gera MO em serviço algum
    const toll = d.client?.has_toll ? Number(d.client.toll_amount ?? 0) : 0;
    const transportRows: { date: string; km: number; trips: number; kmCost: number; toll: number; share: number; mine: number; total: number; direct: boolean; byHours?: boolean }[] = [];
    // Pessoas e horas do cliente no dia (dayTotal, dayHoursTotal) vêm da passagem acima. Aqui, só a parte do serviço:
    // as linhas dele e as do apoio, na mesma ordem em que eram somadas (as outras linhas somavam zero).
    const dayMine = new Map<string, number>();
    // Caminhão só com cliente: rateio pelas horas trabalhadas nos serviços do cliente no dia.
    const dayHoursMine = new Map<string, number>();
    const addMine = (i: number) => {
      const a = cd.rows[i], dt = cd.dts[i]!;
      // Apoio conta para o serviço pelo mesmo rateio da MO dele (supportShare), não pelo serviço da escalação.
      const mineFrac = supportIds.has(a.collaborator_id) ? supportShare(weights, dt, a.work_id, idSet) : idSet.has(a.work_id) ? 1 : 0;
      if (!mineFrac) return;
      dayMine.set(dt, (dayMine.get(dt) ?? 0) + mineFrac);
      dayHoursMine.set(dt, (dayHoursMine.get(dt) ?? 0) + (hoursOv?.get(i) ?? cd.hrs[i]!) * mineFrac);
    };
    if (single) for (const i of mergeAscending(cd.own.get(work.id) ?? NO_INDEX, cd.sup)) addMine(i);
    else for (let i = 0; i < cd.rows.length; i++) addMine(i);
    // Fretes deste cliente: o principal (client_id, ou Suzano Local na Suzano) e os extras (extra_client_ids) com o km de
    // cada um como na Frota (dayKm: principal = km × 2 × viagens; extras = extra_km dividido entre eles).
    const clientX: string | undefined = (work as any)?.client_id ?? undefined;
    const suzanoX = isSuzanoName(d.client?.name);
    const mainMine = (v: any) => (v.is_suzano_local ? suzanoX : !clientX || v.client_id === clientX);
    // Os fretes do cliente não dependem do serviço calculado: com o plano do cliente, são montados uma vez por período.
    const freightsOf = (list: any[]) => {
      const freights: ClientFreight[] = [];
      for (const v of list) {
        const rateKm = Number(v.vehicles?.km_rate ?? KM_RATE);
        if (mainMine(v) && !v.is_maintenance) {
          const trips = Number(v.trips ?? 1);
          freights.push({ v, km: Number(v.km ?? 0), trips, kmCost: Number(v.km ?? 0) * 2 * trips * rateKm, toll: v.is_suzano_local ? 0 : (v.place_toll != null ? Number(v.place_toll) : toll) * 2 * trips, workId: v.work_id ?? null });
        }
        const extras: string[] = v.extra_client_ids ?? [];
        if (clientX) extras.forEach((c, i) => {
          if (c !== clientX) return;
          const km = Number(v.extra_km ?? 0) / extras.length;
          // Local Indústria digitado (viagem fora) não leva o pedágio do cliente.
          const ownToll = (v.extra_places?.[i] ?? "").trim() ? 0 : toll * 2;
          freights.push({ v, km, trips: 1, kmCost: km * rateKm, toll: ownToll, workId: v.extra_work_ids?.[i] || null });
        });
      }
      return freights;
    };
    const planFreights = plan?.freights;
    const freights = !plan ? freightsOf(d.vs)
      : (planFreights && planFreights.client === clientX && planFreights.suzano === suzanoX && planFreights.toll === toll ? planFreights
        : (plan.freights = { client: clientX, suzano: suzanoX, toll, list: freightsOf(plan.vs) })).list;
    for (const f of freights) {
      const v = f.v;
      const date = v.schedule_date as string;
      if (!okW(f.workId, date) || (f.workId && !idSet.has(f.workId))) continue;
      if (unsplit(date)) continue;
      const byHours = !f.workId && !!v.vehicles?.assign_by_work && (dayHoursTotal.get(date) ?? 0) > 0;
      const total = byHours ? dayHoursTotal.get(date)! : dayTotal.get(date) ?? 0;
      const mine = byHours ? dayHoursMine.get(date) ?? 0 : dayMine.get(date) ?? 0;
      const share = f.workId ? f.kmCost + f.toll : total > 0 ? ((f.kmCost + f.toll) * mine) / total : 0;
      if (!share) continue;
      transportRows.push({ date, km: f.km, trips: f.trips, kmCost: f.kmCost, toll: f.toll, share, mine, total, direct: !!f.workId, byHours });
      bump(date.slice(0, 7), "transport", share);
    }
    // Transporte montado na aba Serviços (VT e prêmio motorista), como no Fechamento.
    const builtTransport = transportIndex(raw.passengers ?? NONE);
    // VT dos colaboradores escalados neste serviço entra no transporte da obra
    // Alojados: Americana na Suzano = sem VT e sem prêmio; senão VT/prêmio pela cidade do alojamento.
    const lodgingAt = staysIndex(d.lodgingStays ?? NONE);
    const lodgingBlocked = (id: string, date: string) => lodgingBlocksBenefits(lodgingAt(id, date), d.client?.name);
    const vtNever = (id: string, date: string) => lodgingBlocksVtAlways(lodgingAt(id, date), person.get(id)?.positions?.name);
    const homeCityOf = (id: string, date: string) => effectiveCity(person.get(id)?.city, lodgingAt(id, date));
    // Marcação de VT da obra no dia (schedule_id|work_id), como no Fechamento; sem linha = padrão do cliente.
    const workVt = workVtIndex((d.workVt ?? NONE) as any[]);
    const leavesBy = leavesIndex(d.leaves ?? NONE);
    const noVt = noVtIndex(d.noVtRows ?? NONE);
    const vtDay = (driver: boolean) =>
      (d.vtRules ?? []).reduce((sum: number, r: any) => {
        if (driver && !r.applies_to_drivers) return sum;
        if (!driver && !r.applies_to_collaborators) return sum;
        if (r.calculation_type === "fixed_monthly") return sum;
        return sum + Number(r.amount) * (r.calculation_type === "round_trip" ? 2 : 1);
      }, 0);
    const vtByDate = new Map<string, { people: number; cost: number }>();
    for (const a of sourceAllocs) {
      const date = a.daily_schedules?.schedule_date as string | undefined;
      if (!date || absentA(a, date) || (!rdoKey.has(`${a.collaborator_id}|${date}`) && hoursA(a, date) <= 0) || (!supportIds.has(a.collaborator_id) && unsplit(date)) || noVt.has(`${a.schedule_id}|${a.collaborator_id}`)) continue;
      if ((leavesBy.get(a.collaborator_id) ?? []).some((l: any) => l.start_date <= date && l.end_date >= date)) continue;
      const p = person.get(a.collaborator_id);
      // Regra única do VT (transport-rules vtForDay), a mesma do Fechamento.
      const pays = vtForDay({
        vtEnabled: p?.vt_enabled, lodgingBlocks: lodgingBlocked(a.collaborator_id, date), vtNever: vtNever(a.collaborator_id, date), alwaysFull: p?.vt_always_full,
        workMark: workVt.get(`${a.schedule_id}|${a.work_id}`), clientDefault: d.client?.needs_transport_voucher, homeCity: homeCityOf(a.collaborator_id, date),
        override: a.vt_override, transport: builtTransport, clientId: clientX, date, collaboratorId: a.collaborator_id,
      });
      if (!pays) continue;
      const cost = vtDay(!!a.driver) * fraction(a, date);
      if (!cost) continue;
      const v = vtByDate.get(date) ?? { people: 0, cost: 0 };
      v.people += 1;
      v.cost += cost;
      vtByDate.set(date, v);
      bump(date.slice(0, 7), "transport", cost);
    }
    // Integração no cliente: dia de integração (seg–qui 9h, sex 8h) × valor hora × encargos + VT + prêmio viagem,
    // rateado entre os serviços do cliente pelas horas trabalhadas (RDO). Se na aba Serviços a pessoa foi lançada
    // num serviço (integration_service_choices), esse serviço arca com 100% do dia e os demais com nada.
    const integTravel = new Map<string, number>();
    const integChoice = new Map<string, string>(((raw as any).integChoices ?? []).map((c: any) => [`${c.collaborator_id}|${String(c.schedule_date).slice(0, 10)}`, c.work_id as string]));
    {
      // Rateio por mês entre todos os serviços com efetivo no mês (inclui concluídos).
      // Base: todos os serviços do cliente com pessoas escaladas (RDO; sem RDO = 8h por escalação). O apoio
      // (result_support_allocations) fica fora da base: a escalação dele não é atividade do serviço (21/12).
      // Horas por mês e serviço (mesma ordem de soma do cálculo original), reaproveitadas por cliente
      const computeHours = (hoursFor: (a: any, date: string) => number, multiKeys?: Set<string>) => {
        const order: IntegHour[] = [];
        const seen = new Set<string>();
        for (const r of raw.sibRdo ?? []) {
          if (!r.report_date || !r.collaborator_id || supportIds.has(r.collaborator_id)) continue;
          seen.add(`${r.work_id}|${r.collaborator_id}|${r.report_date}`);
          if (r.present && !absent(r.collaborator_id, r.report_date)) order.push([r.work_id, String(r.report_date).slice(0, 7), Number(r.worked_hours ?? 0), r.collaborator_id]);
        }
        for (const a of raw.sibAllocs ?? []) {
          const dt = a.daily_schedules?.schedule_date as string | undefined;
          if (!dt || !a.work_id || supportIds.has(a.collaborator_id) || seen.has(`${a.work_id}|${a.collaborator_id}|${dt}`)) continue;
          order.push([a.work_id, dt.slice(0, 7), hoursFor(a, dt), a.collaborator_id]);
          if (multiKeys) { const k = `${a.collaborator_id}|${dt}`; if ((ctx!.pairCount.get(k) ?? 0) > 1) multiKeys.add(k); }
        }
        return order;
      };
      let hoursData: IntegHour[];
      if (!ctx) hoursData = computeHours(hoursA);
      else {
        // Guardado pelo RDO do cliente. Só é refeito para o serviço cujo RDO troca as horas de alguma dessas escalações.
        if (!ctx.integHours || !ctx.integMulti) { const multiKeys = new Set<string>(); ctx.integHours = computeHours(sharedHours, multiKeys); ctx.integMulti = multiKeys; }
        let own = false;
        if (ov) for (const k of ov.keys()) if (ctx.integMulti.has(k)) { own = true; break; }
        hoursData = own ? computeHours(hoursA) : ctx.integHours;
      }
      // De quem é a integração decide para onde ela vai (29/12): serviços em que a própria pessoa teve horas no mês;
      // sem horas dela, os que usaram a mesma função (família do cargo); sem isso, todos os do cliente (regra antiga).
      const famOf = (id: string) => positionFamily(person.get(id)?.positions?.name);
      let ix: IntegIndex;
      if (ctx && hoursData === ctx.integHours) {
        if (ctx.integIndex?.of !== hoursData) ctx.integIndex = { of: hoursData, ix: integIndexOf(hoursData, famOf) };
        ix = ctx.integIndex.ix;
      } else ix = integIndexOf(hoursData, famOf);
      const shareOf = (id: string, date: string) => integShare(ix, id, famOf(id), date.slice(0, 7), idSet);
      const days = new Map<string, { id: string; date: string; paysVt: boolean; travel?: boolean | null }>();
      for (const a of raw.integAppts ?? []) {
        if (a.status === "cancelado" || a.status === "cancelled" || a.status === "canceled") continue;
        const dt = String(a.completed_date ?? a.scheduled_date ?? "").slice(0, 10);
        if (dt && okDate(dt)) days.set(`${a.collaborator_id}|${dt}`, { id: a.collaborator_id, date: dt, paysVt: a.pays_transport_voucher !== false });
      }
      for (const e of raw.integBoxes ?? []) {
        const dt = e.daily_schedules?.schedule_date as string | undefined;
        if (!dt || !okDate(dt)) continue;
        const k = `${e.collaborator_id}|${dt}`;
        const prev = days.get(k);
        // A bolinha de prêmio viagem da pessoa no quadro vale também para o dia que veio do agendamento.
        days.set(k, prev ? { ...prev, travel: e.travel ?? null } : { id: e.collaborator_id, date: dt, paysVt: true, travel: e.travel ?? null });
      }
      const rIn = (r: any, km: number) => km >= Number(r.minimum_distance ?? 0) && km <= (r.maximum_distance === null ? Infinity : Number(r.maximum_distance));
      const distF = cityIndex(d.cityDist ?? NONE);
      const vtCost = vtDay(false);
      // Desde 26/11/2026: integração no dia em que a pessoa já tem horas por escala num serviço do cliente (ex.: lançada
      // no RDO) não é cobrada de novo pelo rateio da integração.
      const laborDays = (rdo: Map<string, any>, pairs: Map<string, number> | null) => {
        const present = new Set<string>(), multi = new Set<string>();
        for (const a of raw.sibAllocs ?? []) {
          const dt = a.daily_schedules?.schedule_date as string | undefined;
          if (!dt || dt < APPT_DAYS_FROM || absentA(a, dt)) continue;
          const k = `${a.collaborator_id}|${dt}`;
          if (rdo.get(k)?.present) present.add(k);
          if (pairs && (pairs.get(k) ?? 0) > 1) multi.add(k);
        }
        return { present, multi };
      };
      // Guardado pelo RDO do cliente; no dia em que vale o RDO deste serviço, conta a presença dele.
      const labor = ctx ? (ctx.labor ??= laborDays(rdoBase, ctx.pairCount)) : laborDays(rdoKey, null);
      const laborDay = { has: (k: string) => { const mine = ov?.get(k); return mine ? labor.multi.has(k) && !!mine.present : labor.present.has(k); } };
      for (const { id, date, paysVt, travel } of days.values()) {
        if (absent(id, date) || laborDay.has(`${id}|${date}`)) continue;
        const wd = new Date(`${date}T12:00:00`).getDay();
        const hours = wd >= 1 && wd <= 4 ? 9 : 8;
        const chosenWork = integChoice.get(`${id}|${date}`);
        const shareF = chosenWork ? (idSet.has(chosenWork) ? 1 : 0) : shareOf(id, date);
        if (!shareF) continue;
        const mo = hours * (realHourly(id, date) ?? rateAt(id, date) * enc(id)) * shareF;
        const p = person.get(id);
        const blockedL = lodgingBlocked(id, date);
        const vt = !paysVt || p?.vt_enabled === false || blockedL || vtNever(id, date) ? 0 : vtCost * shareF;
        const dist = distF(homeCityOf(id, date), d.client?.city ?? (work as any).city, Number(d.client?.distance_km ?? (work as any).distance_km ?? 0));
        const clientKm = Number(d.client?.distance_km ?? (work as any).distance_km ?? 0);
        const travelOn = integrationTravelOn(travel, clientKm, (km) => (d.tbRules ?? []).some((x: any) => rIn(x, km)));
        const tb = p?.travel_bonus_enabled === false || blockedL || !travelOn ? 0
          : (d.tbRules ?? []).filter((x: any) => rIn(x, dist)).reduce((s: number, x: any) => s + Number(x.bonus_amount) * (x.calculation_type === "round_trip" ? 2 : 1), 0) * shareF;
        if (mo) { laborHours.normal += hours * shareF; addHoursYm(date, hours * shareF, 0); addLabor(id, hours * shareF, mo); addCycle(id, date); bump(date.slice(0, 7), "labor", mo); if (!pj.has(id)) { bump(date.slice(0, 7), "laborClt", mo); addCltPerson(id, date, mo); } }
        if (vt) {
          const v = vtByDate.get(date) ?? { people: 0, cost: 0 };
          v.cost += vt;
          v.people += 1;
          vtByDate.set(date, v);
          bump(date.slice(0, 7), "transport", vt);
        }
        if (tb) { integTravel.set(date, (integTravel.get(date) ?? 0) + tb); bump(date.slice(0, 7), "transport", tb); }
      }
    }
    const vtRows = [...vtByDate.entries()].map(([date, v]) => ({ date, ...v })).sort((x, y) => x.date.localeCompare(y.date));
    const vtTotal = vtRows.reduce((s, r) => s + r.cost, 0);
    // Prêmio motorista (lib/driver-bonus.ts, mesma regra do Fechamento): 1 por motorista por dia pela soma do km de ida
    // de todos os fretes dele no dia; o valor do dia é dividido entre os fretes pelo km e cada frete deste cliente
    // entra como o veículo (serviço escolhido = direto; senão rateio por pessoas). Fixo mensal não entra aqui.
    const inRule = (r: any, km: number) => km >= Number(r.minimum_distance ?? 0) && km <= (r.maximum_distance === null ? Infinity : Number(r.maximum_distance));
    const driverRows: { date: string; driver: string; plate: string; km: number; amount: number; share: number }[] = [];
    {
      // Prêmio de cada frete dos motoristas do cliente no período: não depende do serviço (guardado no plano do cliente).
      const bonusShares = () => {
        const industry = new Set<string>(raw.industryIds ?? []);
        const bonusRows = ((raw.driverVs ?? raw.vs) as any[]).filter((v) => okDate(v.schedule_date));
        const days = driverBonusDays(bonusRows, (d.dbRules ?? []) as any[], {
          isIndustry: (c) => !!c && industry.has(c),
          eligible: (f) => !absent(f.driverId, f.date)
            && driverBonusFor(builtTransport, { client_id: f.clientId, schedule_date: f.date, driver_id: f.driverId, driver_bonus: !!f.schedule.driver_bonus }, pj.has(f.driverId)),
        });
        const out: { day: BonusDay<any>; freight: BonusFreight<any>; amount: number }[] = [];
        for (const day of days) {
          if (!day.amount) continue;
          for (const { freight, amount } of freightShares(day)) out.push({ day, freight, amount });
        }
        return out;
      };
      const mineFreight = (f: BonusFreight<any>) => (f.index === 0 ? mainMine(f.schedule) : !!clientX && f.clientId === clientX);
      for (const { day, freight: f, amount } of plan ? (plan.bonus ??= bonusShares()) : bonusShares()) {
        if (!mineFreight(f) || !okW(f.workId, f.date) || (f.workId && !idSet.has(f.workId))) continue;
        const total = dayTotal.get(f.date) ?? 0;
        const mine = dayMine.get(f.date) ?? 0;
        const share = f.workId ? amount : total > 0 ? (amount * mine) / total : 0;
        if (!share) continue;
        driverRows.push({ date: f.date, driver: person.get(f.driverId)?.full_name ?? f.schedule.collaborators?.full_name ?? "—", plate: f.schedule.vehicles?.plate ?? "—", km: day.km, amount: day.amount, share });
        bump(f.date.slice(0, 7), "transport", share);
      }
    }
    const driverTotal = driverRows.reduce((s, r) => s + r.share, 0);
    // Prêmio viagem: distância cidade do colaborador → cidade da obra, regras da aba Prêmio de Viagem
    const distFor = cityIndex(d.cityDist ?? NONE);
    const travelByDate = new Map<string, { people: number; cost: number }>();
    const travelSeen = new Set<string>();
    const travelWorkMap = workTravelIndex((raw.clientWorkTravelRows ?? d.workTravelRows ?? NONE) as any[]);
    for (const a of sourceAllocs) {
      const date = a.daily_schedules?.schedule_date as string | undefined;
      if (!date || absentA(a, date) || noVt.has(`${a.schedule_id}|${a.collaborator_id}`)) continue;
      const key = `${a.collaborator_id}|${date}`;
      if (travelSeen.has(key)) continue;
      travelSeen.add(key);
      const r = rdoKey.get(key);
      if ((r && !r.present) || (!r && hoursA(a, date) <= 0)) continue;
      const p = person.get(a.collaborator_id);
      // Prêmio viagem (transport-rules travelOnFor), a mesma regra do Fechamento e da Programação.
      const travelOn = travelOnFor({
        enabled: p?.travel_bonus_enabled, override: a.travel_bonus_override, lodgingBlocks: lodgingBlocked(a.collaborator_id, date),
        workMark: travelWorkMap.get(`${a.schedule_id}|${a.work_id}`), workDefault: (d.tbRules ?? []).some((x: any) => inRule(x, Number(d.client?.distance_km ?? (work as any).distance_km ?? 0))),
      });
      if (!travelOn) continue;
      const dist = distFor(homeCityOf(a.collaborator_id, date), d.client?.city ?? (work as any).city, Number(d.client?.distance_km ?? (work as any).distance_km ?? 0));
      const cost = (d.tbRules ?? []).filter((x: any) => inRule(x, dist)).reduce((s: number, x: any) => s + Number(x.bonus_amount) * (x.calculation_type === "round_trip" ? 2 : 1), 0) * fraction(a, date);
      if (!cost) continue;
      const t = travelByDate.get(date) ?? { people: 0, cost: 0 };
      t.people += 1;
      t.cost += cost;
      travelByDate.set(date, t);
      bump(date.slice(0, 7), "transport", cost);
    }
    for (const [date, c] of integTravel) {
      const t = travelByDate.get(date) ?? { people: 0, cost: 0 };
      t.cost += c;
      travelByDate.set(date, t);
    }
    const travelRows = [...travelByDate.entries()].map(([date, v]) => ({ date, ...v })).sort((x, y) => x.date.localeCompare(y.date));
    const travelTotal = travelRows.reduce((s, r) => s + r.cost, 0);
    driverRows.sort((a, b) => a.date.localeCompare(b.date));
    for (const e of d.entries) {
      // Faturamento de mês parcial (período por dias) entra proporcional aos dias; sem datas, share = 1.
      bump(e.entry_date.slice(0, 7), e.category === "faturamento" ? "billing" : "entries", Number(e.amount) * (e.category === "faturamento" ? share(e.entry_date.slice(0, 7)) : 1));
    }
    let progMap = new Map<string, number>(d.progress.map((p: any) => [String(p.month).slice(0, 7), Number(p.percent)]));
    if (!isAll && (work as any).contract_enabled) {
      // Contrato: andamento mensal automático = faturado acumulado ÷ valor do pedido (parcelas podem ter valores diferentes)
      const bills = [...new Set<string>(d.entries.filter((e: any) => e.category === "faturamento").map((e: any) => e.entry_date.slice(0, 7) as string))].sort();
      progMap = new Map();
      for (const ym of bills) {
        const b = billedUntil(d.entries, ym);
        progMap.set(ym, contractValueFraction(b.amount, Number(work.order_value ?? 0), b.months, Number((work as any).contract_months ?? 12)) * 100);
      }
    }
    // HH, dia escalado sem RDO (28/12): a receita usa as mesmas horas padrão do custo (provisório até o RDO entrar), com a
    // função do último RDO da pessoa no serviço ou, sem nenhum, a do cadastro. Quem ficou fora de um RDO existente = 0.
    const addPlannedHH = (wid: string, rates: Record<string, number>, byYm: Map<string, number>) => {
      const lastFn = new Map<string, { date: string; pid: string }>();
      for (const r of raw.rdoWf as any[]) {
        const pid = r.position_id ?? r.collaborators?.position_id;
        if (r.work_id === wid && r.present && pid && r.report_date >= (lastFn.get(r.collaborator_id)?.date ?? "")) lastFn.set(r.collaborator_id, { date: r.report_date, pid });
      }
      const done = new Set<string>();
      for (const a of raw.allocs as any[]) {
        const date = a.daily_schedules?.schedule_date as string | undefined;
        if (a.work_id !== wid || !date || date > cut || date > todayCut) continue;
        const key = `${a.collaborator_id}|${date}`;
        if (done.has(key) || rdoKey.has(key) || absentA(a, date) || hoursA(a, date) <= 0) continue;
        done.add(key);
        const v = plannedHours(date) * Number(rates[lastFn.get(a.collaborator_id)?.pid ?? person.get(a.collaborator_id)?.position_id ?? "none"] ?? 0);
        if (v) byYm.set(date.slice(0, 7), (byYm.get(date.slice(0, 7)) ?? 0) + v);
      }
    };
    if (!isAll && (work as any).hh_enabled) {
      // HH: andamento automático = valor HH acumulado dos RDOs (horas × valor hora cobrado) ÷ valor total do pedido
      const rates = ((work as any).hh_rates ?? {}) as Record<string, number>;
      const ord = Number(work.order_value ?? 0);
      const byYm = new Map<string, number>();
      for (const r of raw.rdoWf as any[]) {
        if (!r.present || r.report_date > cut) continue;
        const pid = r.position_id ?? r.collaborators?.position_id ?? "none";
        const ym = r.report_date.slice(0, 7);
        byYm.set(ym, (byYm.get(ym) ?? 0) + Number(r.worked_hours ?? 0) * Number(rates[pid] ?? 0));
      }
      addPlannedHH(work.id, rates, byYm);
      progMap = new Map();
      let acc = 0;
      for (const ym of [...byYm.keys()].sort()) {
        acc += byYm.get(ym)!;
        progMap.set(ym, ord ? Math.min(100, (acc / ord) * 100) : 0);
      }
    }
    if (isAll) {
      // Andamento geral = média ponderada pelo valor do pedido de cada serviço
      const ow: Record<string, number> = (work as any)._orders ?? {};
      const totalOrder = Object.values(ow).reduce((a, b) => a + b, 0);
      // Serviços Contrato: andamento vem dos faturamentos (não da tabela manual)
      const ctWorks = new Map<string, number>(
        (opts.allWorks ?? []).filter((x: any) => workIds.includes(x.id) && x.contract_enabled).map((x: any) => [x.id, Number(x.contract_months ?? 12)]),
      );
      // Serviços HH: andamento automático = valor HH acumulado dos RDOs ÷ pedido
      const hhWorks = new Map<string, any>((opts.allWorks ?? []).filter((x: any) => workIds.includes(x.id) && x.hh_enabled && !x.contract_enabled).map((x: any) => [x.id, x]));
      const progEv: { ym: string; id: string; pc: number }[] = d.progress
        .filter((p: any) => !ctWorks.has(p.work_id) && !hhWorks.has(p.work_id))
        .map((p: any) => ({ ym: String(p.month).slice(0, 7), id: p.work_id, pc: Number(p.percent) }));
      for (const [id, months] of ctWorks) {
        const bills = [...new Set<string>(d.entries.filter((e: any) => e.work_id === id && e.category === "faturamento").map((e: any) => e.entry_date.slice(0, 7) as string))].sort();
        const ord = Number(ow[id] ?? (opts.allWorks ?? []).find((x: any) => x.id === id)?.order_value ?? 0);
        for (const ym of bills) {
          const b = billedUntil(d.entries, ym, id);
          progEv.push({ ym, id, pc: contractValueFraction(b.amount, ord, b.months, months) * 100 });
        }
      }
      for (const [id, hw] of hhWorks) {
        const rates = (hw.hh_rates ?? {}) as Record<string, number>;
        const ord = Number(ow[id] ?? hw.order_value ?? 0);
        const byYm = new Map<string, number>();
        for (const r of raw.rdoWf as any[]) {
          if (r.work_id !== id || !r.present || r.report_date > cut) continue;
          const pid = r.position_id ?? r.collaborators?.position_id ?? "none";
          byYm.set(r.report_date.slice(0, 7), (byYm.get(r.report_date.slice(0, 7)) ?? 0) + Number(r.worked_hours ?? 0) * Number(rates[pid] ?? 0));
        }
        addPlannedHH(id, rates, byYm);
        let acc = 0;
        for (const ym of [...byYm.keys()].sort()) { acc += byYm.get(ym)!; progEv.push({ ym, id, pc: ord ? Math.min(100, (acc / ord) * 100) : 0 }); }
      }
      progEv.sort((a, b) => a.ym.localeCompare(b.ym));
      const pm = [...new Set(progEv.map((p) => p.ym))];
      const lastBy = new Map<string, number>();
      progMap = new Map();
      for (const ym of pm) {
        progEv.filter((p) => p.ym === ym).forEach((p) => lastBy.set(p.id, p.pc));
        const val = totalOrder
          ? [...lastBy.entries()].reduce((a, [id, pc]) => a + pc * (ow[id] ?? 0), 0) / totalOrder
          : [...lastBy.values()].reduce((a, b) => a + b, 0) / Math.max(1, workIds.length);
        progMap.set(ym, val);
      }
    }
    const groupedWorks = isAll ? opts.allWorks.filter((w) => workIds.includes(w.id)) : [];
    const monthlyWork = isAll ? groupedWorks.length > 0 && groupedWorks.every(monthlyByOrders) : monthlyByOrders(work);
    const hhMonthly = !isAll && monthlyByHH(work);
    const orderMonths = monthlyWork ? ((Array.isArray(work.orders) ? work.orders : []) as any[]).filter((o) => o?.date && (!untilMonth || String(o.date).slice(0, 7) <= untilMonth)).map((o) => String(o.date).slice(0, 7)) : [];
    if (monthlyWork) for (const ym of [...monthly.keys(), ...orderMonths]) progMap.set(ym, 100);
    const months = [...new Set([...monthly.keys(), ...progMap.keys()])].filter((ym) => isResultMonth(ym, fromMonth, "", opts.selectedMonths)).sort();
    // Valor do pedido: sempre o informado em Dados do Cliente (HH ou não)
    // Pedidos mensais no período; por dias, o mês parcial entra proporcional (monthShare).
    // Mensal (21/12): na receita (realizado), só os pedidos com data até hoje; o pedido da semana que ainda não foi
    // feita não tem MO nem transporte. O total do pedido (orçado) continua com todos.
    const today = opts.today ?? SP_DAY.format(new Date());
    const ordersUntil = (until: string, upTo?: string) => byDays
      ? ((Array.isArray(work.orders) ? work.orders : []) as any[])
          .filter((o) => o?.date && (!upTo || String(o.date).slice(0, 10) <= upTo) && isResultMonth(String(o.date).slice(0, 7), fromMonth, until, opts.selectedMonths))
          .reduce((sum, o) => sum + Number(o.value ?? 0) * share(String(o.date).slice(0, 7)), 0)
      : monthlyOrderRevenue(work, fromMonth, until, opts.selectedMonths, upTo);
    // Mensal (29/12): mês com nota e sem pedido datado nele (ex.: locação que seguiu sem pedido novo) = o faturado do mês.
    const orderYms = new Set(orderMonths);
    const nfOnly = (until: string) => {
      let v = 0;
      for (const [ym, m] of monthly) if (m.billing && !orderYms.has(ym) && isResultMonth(ym, fromMonth, until, opts.selectedMonths)) v += m.billing;
      return v;
    };
    let order = monthlyWork ? ordersUntil(untilMonth) + nfOnly(untilMonth) : Number(work.order_value ?? 0);
    const biRaw = ((work as any).budget_items ?? {}) as Record<string, number>;
    const bdiOn = hhMonthly || (!isAll && Number(biRaw["bdi"] ?? 0) === 1);
    const budget = bdiOn ? order * BDI_RATE : Number(work.budget_cost ?? 0);
    const taxRate = taxRateOf(work as any);
    const budgetMarginPct = order ? ((order - order * taxRate - budget) / order) * 100 : 0;
    // Com mês inicial: receita só do avanço dentro do período (desconta o andamento anterior)
    const pStart = fromMonth || "";
    const basePct = pStart ? [...progMap.entries()].filter(([ym]) => ym < pStart).sort(([a], [b]) => a.localeCompare(b)).pop()?.[1] ?? 0 : 0;
    // Serviço não mensal faturado sem andamento lançado: a receita é o faturado até o andamento aparecer
    // (acumulado; quando o andamento entra, a receita volta a ser pedido × andamento, sem duplicar).
    const fb = billedFallback(work, raw, d, isAll ? (opts.allWorks ?? []).filter((x: any) => workIds.includes(x.id)) : [work], pStart, share);
    const fbBase = pStart ? fb.at(prevMonth(pStart), true) : 0;
    let accCost = 0;
    let lastPct = basePct;
    let accBilling = 0;
    let accAdvance = 0; // avanço do período; por dias, o avanço do mês parcial entra proporcional
    const rows = months.map((ym) => {
      const m = monthly.get(ym) ?? { labor: 0, laborClt: 0, transport: 0, entries: 0, billing: 0 };
      accCost += m.labor + m.transport + m.entries;
      accBilling += m.billing;
      const prev = lastPct;
      if (progMap.has(ym)) lastPct = progMap.get(ym)!;
      accAdvance += (lastPct - prev) * share(ym);
      const fbNow = monthlyWork ? 0 : fb.at(ym, false);
      const revenue = monthlyWork
        ? ordersUntil(ym, today) + nfOnly(ym)
        : Math.max(0, (byDays ? (order * Math.max(0, accAdvance)) / 100 : (order * Math.max(0, lastPct - basePct)) / 100) + fbNow - fbBase);
      const margin = revenue - revenue * taxRate - accCost;
      const marginPct = marginPercent(margin, revenue);
      return {
        ym,
        label: monthLabel(ym),
        progress: lastPct,
        advance: lastPct - prev,
        revenue,
        cost: accCost,
        monthCost: m.labor + m.transport + m.entries,
        labor: m.labor,
        laborClt: m.laborClt,
        monthBilling: m.billing,
        transport: m.transport,
        others: m.entries,
        margin,
        marginPct,
        consumed: budget ? (accCost / budget) * 100 : 0,
        budgetMarginPct,
        billing: accBilling,
        /** Parte da receita que veio do faturado (serviço sem andamento lançado até este mês). */
        billedRevenue: Math.max(0, fbNow - fbBase),
      };
    });
    const last = rows[rows.length - 1];
    // HH + Mensal: o pedido do período é o HH realizado nele; o orçado (BDI) é calculado sobre esse valor.
    if (hhMonthly) order = last?.revenue ?? 0;
    const tot = { labor: 0, transport: 0, others: 0 };
    rows.forEach((r) => {
      tot.labor += r.labor;
      tot.transport += r.transport;
      tot.others += r.others;
    });
    const real: Record<ItemKey, number> = { mo: tot.labor, transporte: tot.transport, ferramentas: 0, materiais: 0, andaimes: 0 };
    const perMonth = new Map<string, Record<ItemKey, number>>();
    rows.forEach((r) => perMonth.set(r.ym, { mo: r.labor, transporte: r.transport, ferramentas: 0, materiais: 0, andaimes: 0 }));
    for (const e of d.entries) {
      const k = entryItem(e.category);
      if (!k) continue;
      real[k] += Number(e.amount);
      const pm = perMonth.get(e.entry_date.slice(0, 7));
      if (pm) pm[k] += Number(e.amount);
    }
    const monthBars = rows.map((r) => {
      const pm = perMonth.get(r.ym)!;
      return { label: r.label, ...pm, materiais: pm.materiais + pm.ferramentas + pm.andaimes, faturamento: r.monthBilling };
    });
    // Custos BDI ativos: orçado recalculado automaticamente sobre o pedido atual
    const bi = bdiOn ? bdiBudget(order, real, biRaw) : biRaw;
    const items = ITEMS.map((it) => {
      const b = Number(bi[it.key] ?? 0);
      const r = real[it.key];
      return { key: it.key, label: it.label, budget: b, real: r, used: b ? (r / b) * 100 : r ? 100 : 0 };
    });
    let budgetOut = budget;
    let budgetMarginOut = budgetMarginPct;
    if (!isAll && (work as any).hh_enabled) {
      // HH: materiais e ferramentas não entram no custo orçado
      for (const it of items) if (it.key === "materiais" || it.key === "ferramentas") it.budget = 0;
      if (bdiOn) {
        // BDI: o total orçado continua pedido × BDI (margem orçada ~23%), repartido entre os itens restantes
        const rest = items.reduce((a, i) => a + i.budget, 0);
        if (rest > 0) for (const it of items) it.budget = Math.round(((it.budget * order * BDI_RATE) / rest) * 100) / 100;
      }
      for (const it of items) it.used = it.budget ? (it.real / it.budget) * 100 : it.real ? 100 : 0;
      budgetOut = items.reduce((a, i) => a + i.budget, 0);
      budgetMarginOut = order ? ((order - order * taxRate - budgetOut) / order) * 100 : 0;
      for (const r of rows) { r.consumed = budgetOut ? (r.cost / budgetOut) * 100 : 0; r.budgetMarginPct = budgetMarginOut; }
    }
    const dates = [
      ...d.allocs.filter((a: any) => !absent(a.collaborator_id, a.daily_schedules?.schedule_date ?? "")).map((a: any) => a.daily_schedules?.schedule_date).filter(Boolean),
      ...d.rdoWf.filter((r: any) => !absent(r.collaborator_id, r.report_date)).map((r: any) => r.report_date),
    ].sort() as string[];
    const first = dates[0];
    const lastDay = dates[dates.length - 1];
    const days = first && lastDay ? Math.round((Date.parse(lastDay) - Date.parse(first)) / 86400000) + 1 : 0;
    const names = namesIndex(d.people);
    const laborRows = [...laborBy.entries()]
      .map(([id, l]) => ({ id, name: `${names.get(id) ?? "—"}${pj.has(id) ? " (PJ)" : ""}`, rate: rate.get(id) ?? 0, cycles: [...(laborCycles.get(id) ?? [])].sort(), ...l }))
      .sort((a, b) => b.cost - a.cost);
    transportRows.sort((a, b) => a.date.localeCompare(b.date));
    const billingCount = d.entries.filter((e: any) => e.category === "faturamento").length;
    return { entries: d.entries as any[], missingRdo, supportNoActivity, rows, last, order, budget: budgetOut, budgetMarginPct: budgetMarginOut, tot, items, monthBars, first, lastDay, days, laborRows, laborHours, laborHoursYm, laborCltPersonYm, laborCltPersonCycle, laborHoursDay, transportRows, vtRows, vtTotal, driverRows, driverTotal, travelRows, travelTotal, siblingCount: d.siblingCount, billingCount, billingMonths: d.entries.filter((e: any) => e.category === "faturamento").map((e: any) => e.entry_date.slice(0, 7)) as string[] };
}

export const BDI_RATE = 0.5885;
export const BDI_DEFAULT_WEIGHTS: Record<string, number> = { mo: 40, transporte: 20, ferramentas: 10, materiais: 30, andaimes: 0 };
/** Share of the split driven by the real costs of the work (rest follows the work's weights). */
export const BDI_REAL_SHARE = 0.75;
/** Custos BDI dinâmico: total = pedido × 0,5885 (fixo). Ponto de partida = pesos da obra (saved.weights,
 * padrão 40/20/10/30); com custos realizados, 25% segue os pesos e 75% o realizado. */
export function bdiBudget(order: number, realIn: Partial<Record<string, number>>, saved?: Record<string, any>): Record<string, number> {
  // Item zerado manualmente com BDI ativo fica fora do orçado (não é redistribuído)
  const zeroed = new Set(["mo", "transporte", "ferramentas", "materiais"].filter((k) => saved && saved[k] != null && Number(saved[k]) === 0));
  const real = Object.fromEntries(ITEMS.map((it) => [it.key, Math.max(0, Number(realIn[it.key] ?? 0) || 0)])) as Record<string, number>;
  const custom = saved?.["weights"] && typeof saved["weights"] === "object" ? (saved["weights"] as Record<string, number>) : null;
  const w: Record<string, number> = Object.fromEntries(ITEMS.map((it) => [it.key, Math.max(0, Number(custom?.[it.key] ?? BDI_DEFAULT_WEIGHTS[it.key]) || 0)]));
  if (!custom && (real["andaimes"] ?? 0) > 0 && !(real["ferramentas"] ?? 0)) { w["andaimes"] = w["ferramentas"]!; w["ferramentas"] = 0; }
  for (const k of zeroed) w[k] = 0;
  const baseSum = ITEMS.reduce((a, it) => a + w[it.key]!, 0) || 1;
  const realTotal = ITEMS.reduce((a, it) => a + (zeroed.has(it.key) ? 0 : real[it.key] ?? 0), 0);
  const share: Record<string, number> = {};
  for (const it of ITEMS) {
    const b = w[it.key]! / baseSum;
    const r = realTotal > 0 && !zeroed.has(it.key) ? (real[it.key] ?? 0) / realTotal : b;
    share[it.key] = realTotal > 0 ? (1 - BDI_REAL_SHARE) * b + BDI_REAL_SHARE * r : b;
  }
  const total = order * BDI_RATE;
  return Object.fromEntries(ITEMS.map((it) => [it.key, zeroed.has(it.key) ? 0 : Math.round(total * share[it.key]! * 100) / 100]));
}

/** Custos orçados ajustados como em Resultados (Faturamento Parcial, Mensal). */
export function adjustedItems(work: any, base: NonNullable<ReturnType<typeof buildBase>>, raw: any) {
  void raw;
  let items = base.items.map((i) => ({ ...i }));
  if (work.contract_enabled) {
    const b = billedUntil(base.entries, "9999-12");
    const f = contractValueFraction(b.amount, Number(work.order_value ?? 0), b.months, Number(work.contract_months ?? 12));
    items = items.map((i) => ({ ...i, budget: i.budget * f }));
  }
  if (monthlyByOrders(work)) {
    const total = ((Array.isArray(work.orders) ? work.orders : []) as any[]).reduce((a, o) => a + Number(o.value ?? 0), 0);
    const bb = bdiBudget(total, Object.fromEntries(items.map((i) => [i.key, i.real])), { weights: work.budget_items?.weights });
    items = items.map((i) => ({ ...i, budget: bb[i.key] ?? 0 }));
  }
  return items.map((i) => ({ ...i, used: i.budget ? (i.real / i.budget) * 100 : i.real ? 100 : 0 }));
}

/** Margem total (acumulada) como em Resultados. */
export function totalMargin(work: any, full: NonNullable<ReturnType<typeof buildBase>>) {
  if (!full.last) return { margin: 0, pct: 0 };
  if (monthlyByOrders(work)) {
    const lastMonth = full.last.ym;
    const list = ((Array.isArray(work.orders) ? work.orders : []) as any[]).filter((o) => o.date && String(o.date).slice(0, 7) <= lastMonth);
    const revenue = list.reduce((a, o) => a + Number(o.value ?? 0), 0);
    const cost = full.last.cost;
    const margin = revenue * (1 - taxRateOf(work)) - cost;
    return { margin, pct: marginPercent(margin, revenue) };
  }
  const margin = full.last.revenue * (1 - taxRateOf(work)) - full.last.cost;
  return { margin, pct: marginPercent(margin, full.last.revenue) };
}

/** Andamento (%) até o mês informado, como em Resultados. */
/** Sem pedido (nem valor): não há andamento a medir, então aparece em 100% (28/12). Só na tela; a receita não muda. */
export const noOrder = (work: any) => !Number(work?.order_value ?? 0) && !((Array.isArray(work?.orders) ? work.orders : []) as any[]).some((o) => Number(o?.value));
export function progressUntil(work: any, full: NonNullable<ReturnType<typeof buildBase>>, untilYm: string) {
  if (work.monthly_enabled || noOrder(work)) return 100;
  if (work.contract_enabled) {
    const b = billedUntil(full.entries, untilYm);
    return contractValueFraction(b.amount, Number(work.order_value ?? 0), b.months, Number(work.contract_months ?? 12)) * 100;
  }
  const r = full.rows.filter((x) => x.ym <= untilYm).pop();
  return r?.progress ?? 0;
}

export function monthlyOrderRevenue(work: any, from = "", until = "", selected?: readonly string[], upTo?: string): number {
  return ((Array.isArray(work.orders) ? work.orders : []) as any[]).filter((o) => o?.date && (!upTo || String(o.date).slice(0, 10) <= upTo) && isResultMonth(String(o.date).slice(0, 7), from, until, selected)).reduce((sum, o) => sum + Number(o.value ?? 0), 0);
}
