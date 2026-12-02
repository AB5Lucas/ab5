import * as XLSX from "xlsx";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { DRIVE, graph } from "./industry-sync.server";
import {
  TC_CLIENT, TC_ITEM_PREFIX, TC_PRODUCT_PREFIX, TC_RATEIO, consolidate, parseTcSheet, planItem, rateioEntries, sheetMonth, tcFile, tcYears, workForProduct,
  type TcOrder, type TcRow, type TcWork,
} from "./tc-sync";

type Credentials = { lovableKey: string; excelKey: string };
const enc = (p: string) => p.split("/").map(encodeURIComponent).join("/");
const today = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br = (d: string | null | undefined) => (d ? String(d).slice(0, 10).split("-").reverse().join("/") : "sem data");

function dbError(step: string, e: unknown) {
  const x = (e ?? {}) as { message?: string; details?: string | null; hint?: string | null; code?: string };
  return new Error(`${step}: ${[x.message, x.details, x.hint, x.code ? `(${x.code})` : ""].filter(Boolean).join(" · ") || JSON.stringify(e)}`);
}

/**
 * Pedidos › Três Corações: lê "GM - FATURAMENTO - <ano>.xlsx" (ano atual e anterior) e lança cada pedido como linha do
 * serviço do produto (lib/tc-sync.ts tem as regras). Execuções em billing_sync_runs com category "tres_coracoes";
 * o controle de cada pedido fica em mars_sync_items com chave "3C:<pedido>" (ref_month = data do pedido).
 */
export async function executeTcSync(c: Credentials, kind: string) {
  await supabaseAdmin.from("billing_sync_runs").update({ status: "error", finished_at: new Date().toISOString(), errors: 1, error_message: "Leitura interrompida antes de terminar" })
    .eq("category", "tres_coracoes").eq("status", "running").lt("started_at", new Date(Date.now() - 10 * 60_000).toISOString());
  const years = tcYears(today());
  const { data: run, error: re } = await supabaseAdmin.from("billing_sync_runs")
    .insert({ category: "tres_coracoes", source: "pedidos", ref_month: today().slice(0, 7), file_path: tcFile(years[years.length - 1]!), trigger_kind: kind, status: "running" })
    .select("id").single();
  if (re) throw re;
  const finish = (patch: Record<string, unknown>) => supabaseAdmin.from("billing_sync_runs").update({ finished_at: new Date().toISOString(), ...patch }).eq("id", run.id);
  try {
    const rows: TcRow[] = [];
    const missing: string[] = [];
    for (const year of years) {
      let buf: ArrayBuffer;
      try { buf = await graph(`${DRIVE}/root:/${enc(tcFile(year))}:/content`, c, true); }
      catch (err) { missing.push(`${tcFile(year).split("/").pop()}: ${err instanceof Error ? err.message : String(err)}`); continue; }
      const wb = XLSX.read(new Uint8Array(buf), { cellDates: false });
      for (const name of wb.SheetNames) {
        const ym = sheetMonth(name, year);
        if (!ym) continue;
        rows.push(...parseTcSheet(XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name]!, { header: 1, raw: true, defval: "" }), ym));
      }
    }
    // Sem o arquivo do ano atual não há o que ler (o do ano anterior pode não existir no começo do sistema).
    if (missing.length === years.length) {
      await finish({ status: "access_error", errors: 1, error_message: missing.join(" · ") });
      return { status: "access_error", message: missing.join(" · ") };
    }
    const res = await applyTc(rows);
    const message = [...missing.filter((m) => m.includes(String(years[years.length - 1]))), res.message].filter(Boolean).join(" · ");
    const status = res.pending ? "completed_pending" : "completed";
    await finish({ status, analyzed: rows.length, inserted: res.added, updated: res.updated, ignored: res.ignored, pending: res.pending, error_message: message || null });
    return { status, ...res, message };
  } catch (err) {
    const msg = err instanceof Error ? err.message : dbError("leitura", err).message;
    await finish({ status: "error", errors: 1, error_message: msg });
    return { status: "error", message: msg };
  }
}

async function applyTc(rows: TcRow[]) {
  const { data: client, error: ce } = await supabaseAdmin.from("clients").select("id").eq("name", TC_CLIENT).maybeSingle();
  if (ce) throw dbError("clientes", ce);
  if (!client) throw new Error(`Cliente ${TC_CLIENT} não encontrado`);
  const { data: worksData, error: we } = await supabaseAdmin.from("works").select("id, name, active, orders").eq("client_id", client.id);
  if (we) throw dbError("serviços da Três Corações", we);
  const works = ((worksData ?? []) as unknown as TcWork[]).map((w) => ({ ...w, orders: Array.isArray(w.orders) ? w.orders.slice() : [] }));
  const { data: ctl, error: me } = await supabaseAdmin.from("mars_sync_items").select("key, work_id, action").like("key", "3C%");
  if (me) throw dbError("controle da leitura", me);
  const prevAction = new Map((ctl ?? []).map((m) => [String(m.key), String(m.action)]));
  const chosen = new Map((ctl ?? []).filter((m) => String(m.key).startsWith(TC_PRODUCT_PREFIX) && m.work_id).map((m) => [String(m.key).slice(TC_PRODUCT_PREFIX.length), m.work_id as string]));

  const { items, skipped } = consolidate(rows);
  const changed = new Set<string>();
  const notes: string[] = [];
  const control: Record<string, unknown>[] = [];
  let added = 0; let updated = 0; let pending = 0;
  const now = new Date().toISOString();
  for (const item of items) {
    const act = planItem(item, works, chosen);
    let workId: string | null = null;
    let action = "existing";
    let what = "";
    if (act.kind === "add") {
      const w = works.find((x) => x.id === act.workId)!;
      w.orders = [...(w.orders ?? []), act.order];
      changed.add(w.id); added++; workId = w.id; action = "created";
      what = `Lançado em ${w.name}`;
    } else if (act.kind === "update") {
      const w = works.find((x) => x.id === act.workId)!;
      const orders = (w.orders ?? []).slice();
      orders[act.index] = act.order;
      w.orders = orders;
      changed.add(w.id); updated++; workId = w.id;
      if (prevAction.get(item.key) === "created") action = "created";
      const diffs = [
        Number(act.before.value ?? 0) !== item.value ? `valor ${brl(Number(act.before.value ?? 0))} → ${brl(item.value)}` : "",
        String(act.before.date ?? "").slice(0, 10) !== item.date ? `data ${br(act.before.date as string)} → ${br(item.date)}` : "",
      ].filter(Boolean).join(", ");
      what = `Acertado pela planilha: ${diffs}`;
      notes.push(`Pedido ${item.number} (${w.name}): ${diffs}`);
    } else if (act.kind === "same") {
      workId = act.workId;
      // Lançado por uma leitura anterior continua marcado como lançado pela leitura.
      if (prevAction.get(item.key) === "created") action = "created";
      what = "Já lançado";
    } else {
      pending++;
      what = `Pendente: produto "${item.product || "sem produto"}" sem serviço`;
    }
    control.push({
      key: item.key, ref_month: item.date, source: `3c-${item.source}`, quote: item.quote || null, order_number: item.number,
      description: item.description, value: item.value, requester: null, category: item.product || null,
      sheet_status: item.info || null, notes: [what, item.rows > 1 ? `${item.rows} linhas somadas` : ""].filter(Boolean).join(" · "),
      action, work_id: workId, synced_order: workId ? item.number : null, synced_value: workId ? item.value : null, updated_at: now,
    });
  }
  if (pending) notes.push(`${pending} pedido(s) pendente(s): escolha o serviço do produto na aba Três Corações`);
  for (const s of skipped) notes.push(`Linha ignorada (aba ${s.ym}, linha ${s.line}): ${!s.orders.length ? "faturamento sem Nº PC" : "sem valor"} · ${s.description.slice(0, 50)}`);
  // Pedidos lidos antes que saíram da planilha: a linha no serviço não é apagada, só avisada.
  const live = new Set(control.map((x) => String(x["key"])));
  const gone = (ctl ?? []).filter((m) => String(m.key).startsWith(TC_ITEM_PREFIX) && !live.has(String(m.key)));
  if (gone.length) notes.push(`Não estão mais na planilha (a linha no serviço foi mantida): ${gone.map((m) => String(m.key).slice(TC_ITEM_PREFIX.length)).join(", ")}`);

  await Promise.all([...changed].map(async (id) => {
    const w = works.find((x) => x.id === id)!;
    const orders = (w.orders ?? []) as TcOrder[];
    const nums = [...new Set(orders.map((o) => String(o.number ?? "")).filter(Boolean))];
    const { error } = await supabaseAdmin.from("works").update({
      orders: orders as never, order_number: nums.join(" / ") || null, order_value: orders.reduce((a, o) => a + Number(o.value ?? 0), 0),
    }).eq("id", id);
    if (error) throw dbError(`pedidos de ${w.name}`, error);
  }));
  if (control.length) {
    const { error } = await supabaseAdmin.from("mars_sync_items").upsert(control as never, { onConflict: "key" });
    if (error) throw dbError("controle da leitura (gravar)", error);
  }
  // Rateio das lavadoras (Batatas e Yokitos): lançamento por execução até a 24ª (lib/tc-sync.ts rateioEntries).
  for (const cfg of TC_RATEIO) {
    const w = workForProduct(cfg.product, works, chosen);
    if (!w) { notes.push(`Rateio das lavadoras (${cfg.product}): serviço não encontrado`); continue; }
    const { data: ex, error: ee } = await supabaseAdmin.from("work_entries").select("description, entry_date").eq("work_id", w.id).ilike("description", "%lavadora%");
    if (ee) throw dbError(`lançamentos de ${w.name}`, ee);
    const add = rateioEntries((w.orders ?? []) as TcOrder[], cfg.items, (ex ?? []).map((e) => ({ description: String(e.description ?? ""), entry_date: String(e.entry_date ?? "") })));
    if (!add.length) continue;
    const { error: ie } = await supabaseAdmin.from("work_entries").insert(add.map((e) => ({ ...e, work_id: w.id })) as never);
    if (ie) throw dbError(`rateio das lavadoras em ${w.name}`, ie);
    notes.push(`Rateio das lavadoras em ${w.name}: ${add.length} lançamento(s), ${brl(add.reduce((a, e) => a + e.amount, 0))}`);
  }
  return { added, updated, pending, ignored: skipped.length, message: notes.join(" · ") };
}

/** Escolha do serviço de um produto pendente (lembrada pelas próximas leituras); null desfaz a escolha. */
export async function setTcProductWork(product: string, workId: string | null) {
  const key = `${TC_PRODUCT_PREFIX}${product}`;
  if (!workId) {
    const { error } = await supabaseAdmin.from("mars_sync_items").delete().eq("key", key);
    if (error) throw dbError("escolha do serviço", error);
    return;
  }
  const [{ data: client }, { data: w, error: we }] = await Promise.all([
    supabaseAdmin.from("clients").select("id").eq("name", TC_CLIENT).maybeSingle(),
    supabaseAdmin.from("works").select("id, client_id").eq("id", workId).maybeSingle(),
  ]);
  if (we) throw dbError("serviço escolhido", we);
  if (!w || !client || w.client_id !== client.id) throw new Error("Escolha um serviço da Três Corações");
  const { error } = await supabaseAdmin.from("mars_sync_items").upsert({
    key, ref_month: today(), source: "3c-produto", quote: null, order_number: null, description: product, value: 0,
    action: "existing", work_id: workId, updated_at: new Date().toISOString(),
  } as never, { onConflict: "key" });
  if (error) throw dbError("escolha do serviço", error);
}
