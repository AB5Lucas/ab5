import { parseBillingRows } from "./billing-sync";
import { billingSourceKey, documentAlias, parentheticalAlias } from "./billing-equivalences";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
type Credentials = { lovableKey: string; excelKey: string };
const DRIVE = "/drives/b!5V4Lk-rJCUCH4KwrKzBCgQtORfWyeVZNr7N5qacwdyb7xsyD9fxASIPz40EKW7xL";
const FOLDER = "01FSZSL2Z6G3GHBF3CLNBLV7FKL4CE5HP2"; // Serviços/FATURAMENTO - SERVIÇOS
const SHEET = "CONTROLE DE FATURAMENTOS";
async function readExcel(path: string, credentials: Credentials): Promise<any> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(`https://connector-gateway.lovable.dev/microsoft_excel${path}`, { headers: { Authorization: `Bearer ${credentials.lovableKey}`, "X-Connection-Api-Key": credentials.excelKey }, signal: AbortSignal.timeout(9000) }).catch((e: Error) => {
      // Planilha lenta: tenta mais uma vez, senão o faturamento do dia só entraria no dia seguinte.
      if (e.name === "TimeoutError" && attempt === 0) return null;
      throw e;
    });
    if (!response) continue;
    if (response.ok) return response.json();
    const body = await response.text();
    console.error(`Excel [${response.status}]: ${body}`);
    if ([429,503,504].includes(response.status) && attempt < 2) {
      const delay = Math.min(3000, Number(response.headers.get("Retry-After") ?? attempt + 1) * 1000);
      await new Promise(resolve => setTimeout(resolve, delay)); continue;
    }
    throw new Error(`Excel indisponível (${response.status}). A execução será tentada novamente. ${body.slice(0, 500)}`);
  }
  throw new Error("Não foi possível consultar o Excel");
}
/** Finds "VENDAS SERVIÇOS <ano>.xlsx"; in the first 7 days of a new year falls back to the previous year's file. */
async function resolveWorkbook(credentials: Credentials) {
  const now = new Date(); const year = now.getUTCFullYear();
  const list = await readExcel(`${DRIVE}/items/${FOLDER}/children?$select=id,name,webUrl&$top=200`, credentials);
  const find = (y: number) => (list.value as { id: string; name: string; webUrl?: string }[]).find(i => new RegExp(`^VENDAS SERVI[ÇC]OS\\s*${y}\\s*\\.xlsx$`, "i").test(i.name.trim()));
  const cur = find(year);
  if (cur) return { id: cur.id, name: cur.name.trim(), webUrl: cur.webUrl ?? null, waiting: false };
  const dayOfYear = (now.getTime() - Date.UTC(year, 0, 1)) / 86400000;
  const prev = find(year - 1);
  if (prev && dayOfYear < 7) return { id: prev.id, name: prev.name.trim(), webUrl: prev.webUrl ?? null, waiting: true };
  throw new Error(`Planilha VENDAS SERVIÇOS ${year} não encontrada na pasta FATURAMENTO - SERVIÇOS`);
}
export async function executeBillingSync(credentials: Credentials, kind: string) {
  const { data: runId, error: startError } = await supabaseAdmin.rpc("billing_sync_start", { p_kind: kind });
  if (startError) throw startError;
  if (!runId) return { status: "running", message: "Já existe uma sincronização em andamento" };
  try {
    const wbInfo = await resolveWorkbook(credentials);
    await supabaseAdmin.from("billing_sync_runs").update({ file_path: wbInfo.name, ref_month: String(new Date().getUTCFullYear()) }).eq("id", runId);
    const workbook = `${DRIVE}/items/${wbInfo.id}/workbook/worksheets/${SHEET}`;
    const bounds = await readExcel(`${workbook}/usedRange(valuesOnly=true)?$select=rowCount,columnCount`, credentials);
    const rows: unknown[][] = [];
    const count = Number(bounds.rowCount);
    if (!Number.isInteger(count) || count < 1 || count > 100000) throw new Error("Tamanho da planilha inválido");
    for (let start = 1; start <= count; start += 1000) {
      const page = await readExcel(`${workbook}/range(address='A${start}:AF${Math.min(start + 999, count)}')?$select=values`, credentials);
      if (!Array.isArray(page.values)) throw new Error("Valores da planilha indisponíveis");
      rows.push(...page.values);
    }
    const parsed = parseBillingRows(rows);
    await addAutomaticEquivalences(parsed.notes);
    const { data, error } = await supabaseAdmin.rpc("billing_sync_import_external", { p_run: runId, p_notes: JSON.parse(JSON.stringify(parsed.notes)) });
    if (error) throw error;
    await fillOrderFromReconciledNotes(String(runId));
    await supabaseAdmin.rpc("billing_purge_cross_duplicates");
    if (parsed.invalid) {
      await supabaseAdmin.from("billing_sync_history").insert({ run_id: runId, action: "invalid_dates", snapshot: { invalid: parsed.invalid, reason: "Linhas sem data de emissão válida não foram importadas" } });
    }
    if (wbInfo.waiting) await supabaseAdmin.from("billing_sync_runs").update({ error_message: `Planilha do novo ano ainda não criada; usando ${wbInfo.name}` }).eq("id", runId);
    return { status: "completed", runId, stats: data, ignored: parsed.ignored, invalid: parsed.invalid };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await supabaseAdmin.from("billing_sync_runs").update({ status: "error", finished_at: new Date().toISOString(), errors: 1, error_message: message }).eq("id", runId);
    throw error;
  }
}
/** Link da planilha VENDAS SERVIÇOS do ano (a mesma que a sincronização lê), para abrir no Excel Online. */
export async function billingWorkbookLink(credentials: Credentials) {
  const wb = await resolveWorkbook(credentials);
  if (!wb.webUrl) throw new Error(`Link da planilha ${wb.name} indisponível`);
  return { name: wb.name, url: wb.webUrl };
}

/**
 * Cliente da planilha que não bate com nenhum cadastro nem equivalência: grava a equivalência sozinho (aparece em
 * Faturamento › Equivalências) quando (1) o pedido/orçamento da nota é de serviços de um único cliente com nome parecido
 * ("MAHLE METAL LEVE" → MAHLE), ou com nome diferente quando o pedido e o valor (tolerância) batem (TAKEDA), ou (2) o nome sem a unidade entre parênteses é de um único cliente ("MANSERV (ITAU)").
 * Assim a nota é lançada pelo pedido, orçamento ou valor exato como as do nome cadastrado.
 */
async function addAutomaticEquivalences(notes: { client: string; order?: string | null; quote?: string | null; amountCents?: number | null }[]) {
  if (!notes.length) return;
  const [{ data: clients }, { data: eq }, { data: works }, { data: settings }] = await Promise.all([
    supabaseAdmin.from("clients").select("id, name"),
    supabaseAdmin.from("billing_client_equivalences").select("source_key"),
    supabaseAdmin.from("works").select("client_id, order_number, quote_number, orders, order_value"),
    supabaseAdmin.from("billing_sync_settings").select("tolerance_cents").maybeSingle(),
  ]);
  const tol = Number((settings as { tolerance_cents?: number } | null)?.tolerance_cents ?? 5);
  const list = (clients ?? []).map((c) => ({ id: c.id, name: c.name ?? "" }));
  const keys = list.map((c) => ({ id: c.id, key: billingSourceKey(c.name) }));
  const known = new Set((eq ?? []).map((e) => e.source_key));
  const rows = notes.flatMap((n) => {
    // 1º pelo pedido/orçamento (MAHLE METAL LEVE → MAHLE); depois pelo nome sem a unidade entre parênteses.
    const hit = documentAlias(n, list, (works ?? []) as never, known, tol) ?? (/\(.*\)/.test(n.client) ? parentheticalAlias(n.client, keys, known) : null);
    if (!hit) return [];
    known.add(hit.sourceKey);
    return [{ source_key: hit.sourceKey, source_name: n.client.trim(), client_id: hit.clientId, updated_at: new Date().toISOString() }];
  });
  if (!rows.length) return;
  const { error } = await supabaseAdmin.from("billing_client_equivalences").upsert(rows, { onConflict: "source_key" });
  if (error) console.error("Equivalências automáticas não gravadas", error);
}

const digitsOf = (v: unknown) => String(v ?? "").replace(/\D/g, "");
/**
 * Nota lançada pelo valor (conciliação/tolerância) cuja linha tem Nro. Pedido ou Proposta: o serviço recebe o que
 * ainda não tem. Pedido = na linha de pedido sem número do mesmo valor (ou, sem ela, em order_number vazio); Proposta =
 * quote_number vazio. Nunca troca um número já preenchido.
 */
async function fillOrderFromReconciledNotes(runId: string) {
  const { data: notes, error } = await supabaseAdmin.from("billing_sync_notes")
    .select("work_id, amount, order_number, quote_number, method, status")
    .eq("run_id", runId).eq("status", "posted").in("method", ["reconciliation", "tolerance"]).not("work_id", "is", null);
  if (error) { console.error("Pedido/proposta das notas conciliadas", error); return; }
  for (const n of notes ?? []) {
    const order = String(n.order_number ?? "").trim();
    const quote = String(n.quote_number ?? "").trim();
    const orderOk = digitsOf(order).length >= 4;
    const quoteOk = !!quote && !/^N\/?A$/i.test(quote);
    if (!orderOk && !quoteOk) continue;
    const { data: w } = await supabaseAdmin.from("works").select("id, orders, order_number, quote_number").eq("id", n.work_id!).maybeSingle();
    if (!w) continue;
    const patch: Record<string, unknown> = {};
    const orders = (Array.isArray(w.orders) ? w.orders : []) as { number?: string | null; value?: number | null }[];
    const has = orders.some((o) => digitsOf(o.number) === digitsOf(order)) || digitsOf(w.order_number) === digitsOf(order);
    if (orderOk && !has) {
      const cents = Math.round(Number(n.amount ?? 0) * 100);
      const i = orders.findIndex((o) => !String(o.number ?? "").trim() && Math.round(Number(o.value ?? 0) * 100) === cents);
      if (i >= 0) {
        const next = orders.map((o, j) => (j === i ? { ...o, number: order } : o));
        patch["orders"] = next;
        patch["order_number"] = [...new Set(next.map((o) => String(o.number ?? "").trim()).filter(Boolean))].join(" / ") || null;
      } else if (!String(w.order_number ?? "").trim() && !orders.some((o) => String(o.number ?? "").trim())) {
        patch["order_number"] = order;
      }
    }
    if (quoteOk && !String(w.quote_number ?? "").trim()) patch["quote_number"] = quote;
    if (!Object.keys(patch).length) continue;
    const { error: ue } = await supabaseAdmin.from("works").update(patch as never).eq("id", w.id);
    if (ue) console.error("Pedido/proposta não gravados no serviço", ue);
  }
}
