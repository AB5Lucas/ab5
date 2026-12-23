import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { applyLine, cleanupStockWorks, loadRefs } from "./purchases.server";
import type { CcItem } from "./purchases";
import { clientOnDay, EPI_BY_MOVEMENT_REASON, EPI_CC_PREFIX, EPI_COST_FROM, epiCostLines, epiPrices, epiRunDone, isEpiCode } from "./valida-epi-cost";
import { readValidaMovements } from "./valida-epi.server";

const FILE = "Valida EPI";
const day = (ms: number) => new Date(ms - 3 * 3600_000).toISOString().slice(0, 10);
async function all<T>(query: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>) {
  const rows: T[] = [];
  for (let page = 0; ; page++) {
    const { data, error } = await query(page * 1000, page * 1000 + 999);
    if (error) throw error;
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return rows;
  }
}

/** Cliente de cada pessoa (CPF) por dia: RDO com presença; sem RDO, a programação. */
async function personDays(from: string, to: string) {
  const [people, works, clients, rdo, plan] = await Promise.all([
    all<{ id: string; cpf: string | null }>((a, b) => supabaseAdmin.from("collaborators").select("id, cpf").order("id").range(a, b)),
    all<{ id: string; client_id: string | null }>((a, b) => supabaseAdmin.from("works").select("id, client_id").order("id").range(a, b)),
    supabaseAdmin.from("clients").select("id, name"),
    all<{ collaborator_id: string | null; work_id: string; report_date: string }>((a, b) => supabaseAdmin.from("rdo_workforce").select("collaborator_id, work_id, report_date").eq("present", true).gte("report_date", from).lte("report_date", to).order("id").range(a, b)),
    all<{ collaborator_id: string | null; work_id: string; daily_schedules: { schedule_date: string } }>((a, b) => supabaseAdmin.from("daily_allocations").select("collaborator_id, work_id, daily_schedules!inner(schedule_date)").gte("daily_schedules.schedule_date", from).lte("daily_schedules.schedule_date", to).order("id").range(a, b)),
  ]);
  if (clients.error) throw clients.error;
  const clientOf = new Map(works.map((w) => [w.id, w.client_id]));
  const cpfOf = new Map(people.map((p) => [p.id, (p.cpf ?? "").replace(/\D/g, "")]));
  const out = new Map<string, Map<string, string>>();
  const put = (person: string | null, date: string, work: string) => {
    const cpf = person ? cpfOf.get(person) : "", client = clientOf.get(work);
    if (!cpf || !client) return;
    const d = out.get(cpf) ?? new Map<string, string>();
    if (!d.has(date)) d.set(date, client);
    out.set(cpf, d);
  };
  for (const r of rdo) put(r.collaborator_id, r.report_date, r.work_id);
  for (const r of plan) put(r.collaborator_id, r.daily_schedules.schedule_date, r.work_id);
  const days = new Map([...out].map(([cpf, d]) => [cpf, [...d].map(([date, client]) => ({ date, client }))]));
  const yard = clients.data.find((c) => /^p[aá]tio$/i.test(c.name.trim()))?.id ?? null;
  return (cpf: string, date: string) => clientOnDay(days.get(cpf), date, yard);
}

/** Calcula as linhas de EPI sem gravar nada. */
export async function buildEpiCosts(user: string, password: string) {
  const { data: have, error } = await supabaseAdmin.from("purchase_cc_lines").select("id, ref_month, cc_code, amount, items, file_path").like("cc_code", `${EPI_CC_PREFIX}%`);
  if (error) throw error;
  // Recalcula o mês atual e o anterior; na primeira vez, desde o início do método.
  const now = new Date(Date.now() - 3 * 3600_000);
  const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
  const from = have.some((x) => x.ref_month === EPI_COST_FROM) && prev > EPI_COST_FROM ? prev : EPI_COST_FROM;
  const since = Date.parse(`${from}-01T12:00:00Z`);
  const [valida, person, clients, report] = await Promise.all([
    readValidaMovements(user, password, since),
    personDays(day(since - 31 * 86400_000), day(Date.now() + 16 * 86400_000)),
    supabaseAdmin.from("clients").select("id, name, cc_prefix"),
    all<{ id: string; ref_month: string; cc_code: string; cc_name: string | null; items: CcItem[]; item_states: { status: string; reason: string | null; index: number }[] | null }>((a, b) =>
      supabaseAdmin.from("purchase_cc_lines").select("id, ref_month, cc_code, cc_name, items, item_states").not("cc_code", "like", `${EPI_CC_PREFIX}%`).order("id").range(a, b)),
  ]);
  if (clients.error) throw clients.error;
  const price = epiPrices(report.flatMap((l) => l.items.filter((i) => isEpiCode(i.code)).map((i) => ({ ym: l.ref_month, code: i.code.trim(), qty: Number(i.qty), amount: Number(i.amount) }))));
  const result = epiCostLines({ ...valida, price, personClient: person, clients: clients.data.map((c) => ({ id: c.id, name: c.name, prefix: c.cc_prefix })), ccs: report.map((l) => ({ code: l.cc_code, name: l.cc_name })) });
  return { from, result, have, report };
}

/** Custo de EPI por obra pela movimentação do Valida. kind "daily" não repete depois que deu certo no dia (a partir das 08:00). */
export async function executeEpiCosts(kind: "daily" | "manual"): Promise<{ status: "ok" | "skipped" | "error"; message?: string }> {
  // alm_valida_runs (0369) fora dos tipos gerados.
  const db = supabaseAdmin as unknown as { from: (t: string) => any };
  let runId: string | null = null;
  try {
    if (kind === "daily") {
      const today = await db.from("alm_valida_runs").select("at, ok").eq("kind", "custo").gte("at", `${day(Date.now())}T11:00:00Z`).order("at", { ascending: false }).limit(20);
      if (today.error) throw new Error(today.error.message);
      if (epiRunDone(today.data ?? [])) return { status: "skipped" };
    }
    const user = process.env["VALIDA_EPI_USER"], password = process.env["VALIDA_EPI_PASSWORD"];
    if (!user || !password) throw new Error("Falta cadastrar o usuário e a senha do Valida EPI nos segredos do servidor");
    // Registrada como não concluída já no início: cortada pelo tempo do servidor no meio (EPI novo lançado e o do relatório
    // de compras ainda não retirado = custo em dobro), a próxima chamada do cron continua de onde parou.
    const start = await db.from("alm_valida_runs").insert({ kind: "custo", ok: false, message: "Interrompida antes do fim: continua na próxima tentativa" }).select("id").single();
    if (start.error) throw new Error(start.error.message);
    runId = start.data.id;
    const { from, result, have, report } = await buildEpiCosts(user, password);
    const sig = (amount: unknown, items: CcItem[]) => JSON.stringify([Number(amount), items.map((i) => [i.code, Number(i.qty), Number(i.amount)])]);
    const old = new Map(have.map((x) => [`${x.ref_month}|${x.cc_code}`, x]));
    // As linhas entram primeiro (sem file_path = ainda não aplicada); interrompida no meio, a próxima vez continua.
    const todo: string[] = [];
    for (const l of result.lines) {
      const o = old.get(`${l.ym}|${l.cc}`);
      old.delete(`${l.ym}|${l.cc}`);
      if (o?.file_path === FILE && sig(o.amount, (o.items ?? []) as CcItem[]) === sig(l.amount, l.items)) continue;
      const up = await supabaseAdmin.from("purchase_cc_lines").upsert({ ref_month: l.ym, cc_code: l.cc, cc_name: l.name, amount: l.amount, items: l.items, file_path: null }, { onConflict: "ref_month,cc_code" }).select("id").single();
      if (up.error) throw up.error;
      todo.push(up.data.id);
    }
    const stale = [...old.values()].filter((x) => x.ref_month >= from).map((x) => x.id);
    if (stale.length) { const d = await supabaseAdmin.from("purchase_cc_lines").delete().in("id", stale); if (d.error) throw d.error; }
    const refs = await loadRefs();
    const cache = new Map<string, Map<string, number>>();
    for (const id of todo) {
      await applyLine(id, refs, cache);
      const f = await supabaseAdmin.from("purchase_cc_lines").update({ file_path: FILE, synced_at: new Date().toISOString() }).eq("id", id);
      if (f.error) throw f.error;
    }
    // Compras do mês que ainda têm EPI lançado: refaz a linha, agora sem ele.
    for (const l of report) {
      if (!refs.epiMonths.has(l.ref_month)) continue;
      if (l.items.some((i, k) => isEpiCode(i.code) && l.item_states?.[k]?.reason !== EPI_BY_MOVEMENT_REASON)) await applyLine(l.id, refs, cache);
    }
    await cleanupStockWorks();
    const { lines, ...warnings } = result;
    const done = await db.from("alm_valida_runs").update({ at: new Date().toISOString(), ok: true, message: null, details: { ...warnings, linhas: lines.map((l) => ({ mes: l.ym, cc: l.cc, nome: l.name, valor: l.amount })) } }).eq("id", runId);
    if (done.error) throw new Error(done.error.message);
    return { status: "ok" };
  } catch (e) {
    const message = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
    console.error("Valida EPI custo failed", message);
    await (runId ? db.from("alm_valida_runs").update({ message }).eq("id", runId) : db.from("alm_valida_runs").insert({ kind: "custo", ok: false, message }));
    return { status: "error", message };
  }
}
