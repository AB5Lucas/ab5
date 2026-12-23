import * as XLSX from "xlsx";
import { parseValidaBalance, parseValidaMoves, validaCodes, type ValidaRawMove, type ValidaResult } from "./valida-epi";
import type { ValidaDelivery } from "./valida-epi-cost";

const BASE = "https://www.ab5.gestaoepi.com.br";
const COLUMNS = ["data_movimentacao", "operacao", "epi", "quantidade", "motivo", "centrodecusto", "fornecedor", "usuario", "nro_documento", "valor_unitario", "observacao", "anexo"];
/** Data de Brasília, n dias atrás, em dd/mm/aaaa. */
const brDay = (ms: number) => new Date(ms - 3 * 3600_000).toISOString().slice(0, 10).split("-").reverse().join("/");

/** Sessão no Valida por HTTP, sem navegador: guarda os cookies e só consulta. */
async function openSession(user: string, password: string) {
  const jar = new Map<string, string>();
  async function call(path: string, form?: Record<string, string>) {
    const res = await fetch(BASE + path, { method: form ? "POST" : "GET", redirect: "manual", signal: AbortSignal.timeout(25_000),
      headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), referer: `${BASE}/estoque/`, "x-requested-with": "XMLHttpRequest" },
      ...(form ? { body: new URLSearchParams(form) } : {}) });
    for (const c of res.headers.getSetCookie()) { const p = c.split(";")[0]!; const i = p.indexOf("="); if (i > 0) jar.set(p.slice(0, i).trim(), p.slice(i + 1)); }
    if (res.status >= 400) throw new Error(`Valida EPI respondeu ${res.status} em ${path}`);
    return res;
  }
  await (await call("/login")).arrayBuffer();
  await (await call("/login/login", { username: user, password })).arrayBuffer();
  return call;
}

/** Consulta de uma tela do Valida (DataTables): devolve todas as linhas ou falha. */
async function table<T>(call: Awaited<ReturnType<typeof openSession>>, path: string, columns: string[], filters: Record<string, string>, what: string): Promise<T[]> {
  const form: Record<string, string> = { draw: "1", start: "0", length: "20000", "order[0][column]": "0", "order[0][dir]": "desc", "search[value]": "", "search[regex]": "false", ...filters };
  columns.forEach((c, i) => Object.assign(form, { [`columns[${i}][data]`]: c, [`columns[${i}][name]`]: "", [`columns[${i}][searchable]`]: "true", [`columns[${i}][orderable]`]: "true",
    [`columns[${i}][search][value]`]: "", [`columns[${i}][search][regex]`]: "false" }));
  const text = await (await call(path, form)).text();
  let j: { iTotalDisplayRecords?: string | number; aaData?: T[]; erros?: string[] };
  try { j = JSON.parse(text); } catch { throw new Error(`O Valida EPI não aceitou o login (usuário ou senha) ou mudou a tela de ${what}`); }
  if (j.erros?.length || !Array.isArray(j.aaData)) throw new Error(`Valida EPI: ${j.erros?.join(" ") || `${what} sem dados`}`);
  if (Number(j.iTotalDisplayRecords) !== j.aaData.length) throw new Error(`Valida EPI devolveu ${j.aaData.length} de ${j.iTotalDisplayRecords} ${what}`);
  return j.aaData;
}
const readMoves = (call: Awaited<ReturnType<typeof openSession>>, since: number) => table<ValidaRawMove>(call, "/estoque/getMovimentacoesServerSide", COLUMNS,
  { data_inicio: brDay(since), data_fim: brDay(Date.now()), centrodecusto: "", ids_departamento: "", operacao: "0", fornecedor: "" }, "movimentações");
async function readStock(call: Awaited<ReturnType<typeof openSession>>) {
  const res = await call("/estoque/pdf", { tipo_epi: "", ids_epi: "", centrodecusto: "", ids_departamento: "", incluir_parametro_estoque: "0", incluir_ca_estoque: "0", excluir_estoque_zerado: "0", excel: "1" });
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf[0] !== 0x50 || buf[1] !== 0x4b) throw new Error("O relatório de saldo do Valida EPI não veio em Excel");
  const wb = XLSX.read(buf);
  return XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]!]!, { header: 1, raw: true, defval: null });
}

/** Para o custo de EPI: movimentações e entregas (com a pessoa) desde `since`, e o código de cada item. */
export async function readValidaMovements(user: string, password: string, since: number) {
  const call = await openSession(user, password);
  const codeByName = validaCodes(await readStock(call));
  const moves = await readMoves(call, since);
  const deliveries = await table<ValidaDelivery>(call, "/epi/getEpisEntreguesServerSide", ["id_entrega", "data_entrega", "funcionario", "epi", "centrodecusto", "motivo", "status_assinatura"],
    { data_inicio: brDay(since), data_fim: brDay(Date.now()), ids_epi: "", ids_motivo: "", ids_funcionario: "", ids_centrodecusto: "", ids_departamento: "", status_assinatura: "todos", origem_entrega: "" }, "entregas");
  return { codeByName, moves, deliveries };
}

/** Lê movimentações desde `since` e o saldo atual. Relê as movimentações depois do saldo: se entrou alguma no meio, começa de novo. */
export async function readValida(user: string, password: string, since: number) {
  const call = await openSession(user, password);
  const moves = () => readMoves(call, since);
  const top = (a: ValidaRawMove[]) => a.reduce((m, x) => Math.max(m, Number(x.id)), 0);
  let raw = await moves();
  for (let i = 0; i < 4; i++) {
    const balance = parseValidaBalance(await readStock(call));
    const again = await moves();
    if (top(again) === top(raw) && again.length === raw.length) {
      const codeByName = new Map(balance.map((b) => [b.name, b.code]));
      return { balance, moves: parseValidaMoves(raw, codeByName), maxId: top(raw) };
    }
    raw = again;
  }
  throw new Error("O Valida EPI está recebendo lançamentos agora; tente de novo em alguns minutos");
}

/** Copia o saldo do Valida para o estoque do HUB. kind "daily" não repete depois que deu certo no dia (a partir das 08:00). */
export async function executeValidaSync(kind: "daily" | "manual"): Promise<{ status: "ok" | "skipped" | "error"; message?: string; result?: ValidaResult }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // Tabelas e função da 0369 fora dos tipos gerados.
  const db = supabaseAdmin as unknown as { from: (t: string) => any; rpc: (f: string, a: unknown) => PromiseLike<{ data: unknown; error: { message: string } | null }> };
  try {
    const last = await db.from("alm_valida_runs").select("at, max_id").neq("kind", "custo").eq("ok", true).order("at", { ascending: false }).limit(1).maybeSingle();
    if (last.error) throw new Error(last.error.message);
    const lastAt = last.data ? Date.parse(last.data.at) : 0;
    const today8 = Date.parse(new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10) + "T11:00:00Z");
    if (kind === "daily" && lastAt >= today8) return { status: "skipped" };
    const user = process.env["VALIDA_EPI_USER"], password = process.env["VALIDA_EPI_PASSWORD"];
    if (!user || !password) throw new Error("Falta cadastrar o usuário e a senha do Valida EPI nos segredos do servidor");
    // Uma semana de folga; se ficou parado mais tempo, volta até a última leitura.
    const { balance, moves, maxId } = await readValida(user, password, Math.min(Date.now() - 7 * 86400_000, (lastAt || Date.now()) - 86400_000));
    const whs = await db.from("alm_warehouses").select("name, valida_cc").eq("active", true).not("valida_cc", "is", null);
    if (whs.error) throw new Error(whs.error.message);
    // Relatório incompleto não mexe no estoque.
    const absent = (whs.data as { name: string; valida_cc: string }[]).filter((w) => !balance.some((b) => b.cc === w.valida_cc)).map((w) => w.valida_cc);
    if (absent.length) throw new Error(`Centro de custo sem itens no relatório do Valida EPI: ${absent.join(", ")}`);
    const res = await db.rpc("alm_valida_apply", { _movs: moves, _bal: balance, _max: Math.max(maxId, Number(last.data?.max_id ?? 0)), _kind: kind });
    if (res.error) throw new Error(res.error.message);
    return { status: "ok", result: res.data as ValidaResult };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("Valida EPI sync failed", message);
    await db.from("alm_valida_runs").insert({ kind, ok: false, message });
    return { status: "error", message };
  }
}
