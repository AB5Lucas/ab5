import * as XLSX from "xlsx";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { DRIVE, graph } from "./industry-sync.server";
import { fileMatchesOrder, purchaseOrdersFolder } from "./purchase-orders";
import { TOTVS_SC_FILE, TOTVS_SC_SHEET, parseTotvsSheet, spDate, totvsSanity } from "./totvs-sc";

type Credentials = { lovableKey: string; excelKey: string };
const enc = (p: string) => p.split("/").map(encodeURIComponent).join("/");
const GRAPH = "https://graph.microsoft.com/v1.0";
const db = supabaseAdmin as any; // tabelas novas (totvs_*) ainda fora dos tipos gerados

/** Data da última gravação da planilha no OneDrive (sem baixar o arquivo). */
export async function totvsFileInfo(c: Credentials): Promise<{ id: string; modified: string } | null> {
  try {
    const f = await graph(`${DRIVE}/root:/${enc(TOTVS_SC_FILE)}?$select=id,lastModifiedDateTime`, c);
    return f?.id ? { id: f.id, modified: f.lastModifiedDateTime } : null;
  } catch { return null; }
}

async function saveState(patch: Record<string, unknown>) {
  await db.from("totvs_sync_state").update(patch).eq("id", 1);
}

export type TotvsSyncResult = {
  ok: boolean; message: string; rows?: number | undefined; read_at?: string; file_modified_at?: string | null;
  applied?: { imported: number; new: number; changed: number; orders: number; removed: number; bought?: number } | undefined; bought?: number;
};

/**
 * Lê a planilha SC TOTVS e grava as linhas (totvs_sc_rows); depois aplica nas SCs do TOTVS do Hub (totvs_apply_sync)
 * e marca COMPRADO os itens com pedido cujo PDF está na pasta de pedidos. Planilha com problema = não altera nada.
 * `onlyIfChanged`: não relê se o arquivo não mudou desde a última leitura (o job de 10 min usa assim).
 */
export async function executeTotvsSync(c: Credentials, opts: { onlyIfChanged?: boolean } = {}): Promise<TotvsSyncResult> {
  const { data: state } = await db.from("totvs_sync_state").select("*").eq("id", 1).maybeSingle();
  const info = await totvsFileInfo(c);
  const fail = async (message: string): Promise<TotvsSyncResult> => {
    await saveState({ last_error: message, last_error_at: new Date().toISOString() });
    await notifyFailure(message, state?.last_error);
    return { ok: false, message };
  };
  if (!info) return fail(`Planilha não encontrada: ${TOTVS_SC_FILE}`);
  if (opts.onlyIfChanged && state?.file_modified_at && new Date(info.modified) <= new Date(state.file_modified_at)) {
    const bought = await markBoughtByPdf(c);
    return { ok: true, message: "Planilha sem alteração desde a última leitura", rows: state.row_count ?? undefined, bought };
  }
  let values: unknown[][];
  try {
    const buf = await graph(`${DRIVE}/items/${info.id}/content`, c, true);
    const wb = XLSX.read(new Uint8Array(buf), { type: "array", cellDates: false });
    const ws = wb.Sheets[TOTVS_SC_SHEET];
    if (!ws) return fail(`A planilha não tem a aba ${TOTVS_SC_SHEET}`);
    values = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: "" });
  } catch (e) {
    return fail(`Não foi possível ler a planilha: ${(e as Error).message}`);
  }
  const parsed = parseTotvsSheet(values);
  if (parsed.missing.length) return fail(`Faltam colunas na planilha: ${parsed.missing.join(", ")}`);
  const bad = totvsSanity(state?.row_count, parsed.rows.length);
  if (bad) return fail(`${bad}. Nada foi alterado.`);

  const readAt = new Date().toISOString();
  for (let i = 0; i < parsed.rows.length; i += 500) {
    const { error } = await db.from("totvs_sc_rows").upsert(parsed.rows.slice(i, i + 500).map((r) => ({ ...r, read_at: readAt })), { onConflict: "numero,item" });
    if (error) return fail(`Erro ao gravar as linhas: ${error.message}`);
  }
  // Linhas que não vieram nesta leitura (item excluído no TOTVS) saem da tabela; a SC do Hub marca "removido".
  const del = await db.from("totvs_sc_rows").delete().lt("read_at", readAt);
  if (del.error) return fail(`Erro ao limpar as linhas antigas: ${del.error.message}`);
  const { data: applied, error: ae } = await db.rpc("totvs_apply_sync");
  if (ae) return fail(`Erro ao atualizar as SCs: ${ae.message}`);
  const bought = await markBoughtByPdf(c);
  const a = applied as TotvsSyncResult["applied"];
  const parts = [
    `${parsed.rows.length} linhas lidas`,
    a?.imported ? `${a.imported} SC(s) importada(s)` : "", a?.new ? `${a.new} item(ns) novo(s)` : "", a?.changed ? `${a.changed} alterado(s)` : "",
    a?.orders ? `${a.orders} pedido(s)` : "", a?.removed ? `${a.removed} removido(s)` : "", a?.bought ? `${a.bought} comprado(s)` : "", bought ? `${bought} PDF(s) de pedido anexado(s)` : "",
  ].filter(Boolean);
  const message = parts.join(" · ");
  await saveState({ last_read_at: readAt, file_modified_at: info.modified, row_count: parsed.rows.length, last_result: message, last_error: null, last_error_at: null });
  return { ok: true, message, rows: parsed.rows.length, read_at: readAt, file_modified_at: info.modified, applied: a, bought };
}

/** Falha nova (diferente da anterior): avisa Compras e os administradores no sino. */
async function notifyFailure(message: string, previous: string | null | undefined) {
  if (previous === message) return;
  const [{ data: buyers }, { data: admins }] = await Promise.all([db.rpc("notif_buyer_ids"), db.from("user_roles").select("user_id").eq("role", "admin")]);
  const ids = new Set<string>([...((buyers as string[] | null) ?? []), ...((admins as { user_id: string }[] | null) ?? []).map((a) => a.user_id)]);
  const key = Date.now().toString(36);
  for (const id of ids) {
    await db.rpc("notify_user", {
      _user: id, _module: "compras", _kind: "sc_totvs", _title: "Planilha SC TOTVS não foi lida", _body: message.slice(0, 300),
      _link: "/compras/solicitacoes", _ref: "SC TOTVS", _entity_type: "totvs_sync", _entity_id: null, _dedupe: `totvs:err:${key}:${id}`,
    });
  }
}

type DriveFile = { id: string; name: string; webUrl?: string; folder?: unknown; file?: unknown; createdDateTime?: string; fileSystemInfo?: { createdDateTime?: string } };

/** Arquivos da pasta de pedidos do ano (e das subpastas de 1 nível), listados uma vez por leitura. */
async function orderFiles(year: number, c: Credentials, cache: Map<number, DriveFile[]>): Promise<DriveFile[]> {
  const hit = cache.get(year);
  if (hit) return hit;
  const list = async (path: string) => {
    const out: DriveFile[] = [];
    let next: string | null = `${DRIVE}/root:/${enc(path)}:/children?$select=id,name,webUrl,folder,file,createdDateTime,fileSystemInfo&$top=999`;
    while (next) {
      let page: any;
      try { page = await graph(next, c); } catch { return out; }
      out.push(...((page?.value ?? []) as DriveFile[]));
      const link = page?.["@odata.nextLink"] as string | undefined;
      next = link ? link.replace(GRAPH, "") : null;
    }
    return out;
  };
  const base = purchaseOrdersFolder(year);
  const top = await list(base);
  const files = top.filter((f) => f.file);
  for (const f of top.filter((x) => x.folder)) files.push(...(await list(`${base}/${f.name}`)).filter((x) => x.file));
  cache.set(year, files);
  return files;
}

/**
 * Itens do TOTVS com pedido e sem PDF anexado (SC em Compras): procura o PDF do pedido na pasta de pedidos de
 * compras (ano atual e anterior) e anexa ao item. A data da compra não vem do PDF: o item vira COMPRADO na data em que
 * o pedido apareceu no relatório (totvs_apply_sync, migração 0282).
 */
export async function markBoughtByPdf(c: Credentials): Promise<number> {
  const { data: items } = await db.from("purchase_request_items")
    .select("id, order_number, status, order_file_path, purchase_requests!inner(stage)")
    .not("totvs_item", "is", null).not("order_number", "is", null)
    .eq("purchase_requests.stage", "compras")
    .is("order_file_path", null)
    .limit(300);
  if (!items?.length) return 0;
  const year = Number(spDate(new Date().toISOString()).slice(0, 4));
  const cache = new Map<number, DriveFile[]>();
  let bought = 0;
  for (const it of items as { id: string; order_number: string; status: string }[]) {
    let hit: DriveFile | undefined;
    for (const y of [year, year - 1]) {
      hit = (await orderFiles(y, c, cache)).find((f) => fileMatchesOrder(f.name, it.order_number));
      if (hit) break;
    }
    if (!hit) continue;
    const created = hit.fileSystemInfo?.createdDateTime ?? hit.createdDateTime ?? new Date().toISOString();
    const { data } = await db.rpc("totvs_item_bought", { _item: it.id, _date: spDate(created), _path: hit.webUrl ?? null });
    if (data) bought++;
  }
  return bought;
}

/** Job de 10 min: relê só se a planilha mudou (o script do PC atualiza de manhã e quando o Hub pede). */
export async function totvsJobTick(c: Credentials) {
  try {
    return await executeTotvsSync(c, { onlyIfChanged: true });
  } catch (e) {
    console.error("TOTVS sync failed", e);
    return { ok: false, message: (e as Error).message };
  }
}
