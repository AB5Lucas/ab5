import * as XLSX from "xlsx";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { DRIVE, graph } from "./industry-sync.server";
import {
  MARS_CLIENT, MARS_CONTRACT_ORDER, attachOrder, blankNumber, carryContract, contractMonthLines, contractSheetOrder, contractWorkIds,
  findBoilerWork, findScaffoldWork, isContractPlaceholder, isQuote, isScaffoldRow, marsFile, marsSheetName, matchContractItems, matchPerson, rdoPersonName, matchWork,
  norm, orderOf, parseMarsSheet, planContractMonth, prevMonth, rowsToSync, sameName, type ContractItem, type MarsOrder, type MarsRow, type MarsWork,
  isSaldoLine, sameDescription, descDiff,
} from "./mars-sync";
import {
  SALDO_LISTS_RANGE, SALDO_LISTS_SHEET, SALDO_RESIDUAL, SALDO_SHEET, applySaldoLines, holderLine, looksAdditional, parseSaldoSheet, planSaldo, saldoLines,
  saldoLists, saldoListsMatrix, type SaldoDebit, type SaldoRow,
} from "./mars-saldo";

type Credentials = { lovableKey: string; excelKey: string };
const enc = (p: string) => p.split("/").map(encodeURIComponent).join("/");
const today = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const curMonth = () => today().slice(0, 7);
const nextMonth = (ym: string) => { const [y, m] = ym.split("-").map(Number) as [number, number]; return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`; };
const EMPTY_BUDGET = { mo: 0, materiais: 0, ferramentas: 0, andaimes: 0, transporte: 0, bdi: 1 };

/**
 * Lê a aba do mês da planilha da MARS e cria/atualiza os serviços (lib/mars-sync.ts tem as regras).
 * 1ª leitura (tabela de controle vazia): também a tabela de faturamento; depois só a de ordens de serviço.
 */
/** Erro do banco com a etapa e a mensagem legível (o objeto do Supabase virava "[object Object]" no histórico). */
function dbError(step: string, e: { message?: string; details?: string | null; hint?: string | null; code?: string } | unknown) {
  const x = (e ?? {}) as { message?: string; details?: string | null; hint?: string | null; code?: string };
  return new Error(`${step}: ${[x.message, x.details, x.hint, x.code ? `(${x.code})` : ""].filter(Boolean).join(" · ") || JSON.stringify(e)}`);
}

/**
 * Regrava a aba auxiliar das listas da coluna "Adicional de" (lib/mars-saldo.ts) só quando o conteúdo mudou; cria a
 * aba se a planilha (ex.: a do ano novo) ainda não tem. Devolve o que avisar no histórico da leitura ("" = nada).
 */
async function writeSaldoLists(c: Credentials, file: string, values: (string | number)[][]): Promise<string> {
  // Pelo id do arquivo, como a leitura do faturamento: o endereço pelo caminho (root:/…:/workbook) é recusado (403).
  const info = (await graph(`${DRIVE}/root:/${enc(file)}?$select=id`, c)) as { id?: string };
  if (!info?.id) return `Listas do "Adicional de" não gravadas: arquivo não encontrado`;
  // Grava pela conexão do SharePoint (tem permissão de edição na biblioteca); a do Excel só lê (403 EditModeAccessDenied)
  // e fica de reserva enquanto o SharePoint não estiver ligado ao projeto (MICROSOFT_SHAREPOINT_API_KEY).
  const spKey = process.env["MICROSOFT_SHAREPOINT_API_KEY"];
  const conns = [...(spKey ? [{ name: "microsoft_sharepoint", key: spKey }] : []), { name: "microsoft_excel", key: c.excelKey }];
  let last = "";
  for (const conn of conns) {
    const msg = await writeSaldoListsVia(c.lovableKey, conn.name, conn.key, info.id, values);
    if (!/\((401|403)\)/.test(msg)) return msg;
    last = msg;
  }
  return spKey ? last : `${last} · conexão do SharePoint não configurada no projeto`;
}

async function writeSaldoListsVia(lovableKey: string, connector: string, key: string, id: string, values: (string | number)[][]): Promise<string> {
  const wb = `https://connector-gateway.lovable.dev/${connector}${DRIVE}/items/${id}/workbook`;
  const range = `${wb}/worksheets/${encodeURIComponent(SALDO_LISTS_SHEET)}/range(address='${SALDO_LISTS_RANGE}')`;
  const call = (url: string, method: string, body?: unknown) => fetch(url, {
    method, headers: { Authorization: `Bearer ${lovableKey}`, "X-Connection-Api-Key": key, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20000),
  });
  const cell = (v: unknown) => (v == null ? "" : String(v).trim());
  let res = await call(`${range}?$select=values`, "GET");
  if (res.status === 404) {
    res = await call(`${wb}/worksheets/add`, "POST", { name: SALDO_LISTS_SHEET });
    if (!res.ok) return `Aba ${SALDO_LISTS_SHEET} não criada (${res.status})`;
  } else if (!res.ok) return `Listas do "Adicional de" não lidas (${res.status}): ${(await res.text()).slice(0, 120)}`;
  else {
    const cur = ((await res.json()) as { values?: unknown[][] }).values ?? [];
    if (values.every((row, i) => row.every((v, j) => cell(v) === cell(cur[i]?.[j])))) return "";
  }
  res = await call(range, "PATCH", { values });
  return res.ok ? `Listas do "Adicional de" atualizadas na planilha` : `Listas do "Adicional de" não gravadas (${res.status}): ${(await res.text()).slice(0, 120)}`;
}

/** opts.overwriteSuffix: troca o sufixo do CC dos serviços pelo da planilha mesmo se já preenchido (correção pontual). */
export async function executeMarsSync(c: Credentials, kind: string, month?: string, opts: { overwriteSuffix?: boolean } = {}) {
  const ym = month ?? curMonth();
  // Leitura antiga parada em "running" (servidor interrompido): fecha como erro para não confundir.
  await supabaseAdmin.from("billing_sync_runs").update({ status: "error", finished_at: new Date().toISOString(), errors: 1, error_message: "Leitura interrompida antes de terminar" })
    .eq("category", "mars").eq("status", "running").lt("started_at", new Date(Date.now() - 10 * 60_000).toISOString());
  const file = marsFile(ym);
  const { data: run, error: re } = await supabaseAdmin.from("billing_sync_runs")
    .insert({ category: "mars", source: "ordens", ref_month: ym, file_path: file, trigger_kind: kind, status: "running" }).select("id").single();
  if (re) throw re;
  const finish = (patch: Record<string, unknown>) => supabaseAdmin.from("billing_sync_runs").update({ finished_at: new Date().toISOString(), ...patch }).eq("id", run.id);
  // Contrato do mês atual sem a aba do mês (ou sem a planilha do ano novo): a linha sem número de cada serviço do
  // contrato nasce mesmo assim, com o valor do mês anterior; a planilha e o pedido acertam depois.
  const carry = async () => {
    if (ym !== curMonth()) return "";
    try { return (await applyMars([], ym)).message; }
    catch (err) { return `Contrato do mês não lançado: ${err instanceof Error ? err.message : dbError("contrato", err).message}`; }
  };
  try {
    let buf: ArrayBuffer;
    try { buf = await graph(`${DRIVE}/root:/${enc(file)}:/content`, c, true); }
    catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const extra = await carry();
      await finish({ status: "access_error", errors: 1, error_message: [`${file}: ${msg}`, extra].filter(Boolean).join(" · ") });
      return { status: "access_error", message: msg };
    }
    const wb = XLSX.read(new Uint8Array(buf), { cellDates: false });
    // Começo do mês sem a aba nova: usa a do mês anterior.
    let sheetYm = ym;
    let sheet = wb.Sheets[marsSheetName(ym)];
    if (!sheet && !month) { sheetYm = prevMonth(ym); sheet = wb.Sheets[marsSheetName(sheetYm)]; }
    if (!sheet) {
      const extra = await carry();
      await finish({ status: "waiting", error_message: [`Aguardando a aba "${marsSheetName(ym)}" em ${file}`, extra].filter(Boolean).join(" · ") });
      return { status: "waiting" };
    }
    const parsed = parseMarsSheet(XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: "" }));
    const saldoSheet = wb.Sheets[SALDO_SHEET];
    const saldo = saldoSheet ? parseSaldoSheet(XLSX.utils.sheet_to_json<unknown[]>(saldoSheet, { header: 1, raw: true, defval: "" })) : null;
    const res = await applyMars(parsed, sheetYm, !!opts.overwriteSuffix, saldo);
    // Lista suspensa da coluna "Adicional de": os serviços de cada cliente com tabela de saldo, pela aba do mês.
    if (saldo?.length) {
      try {
        const msg = await writeSaldoLists(c, file, saldoListsMatrix(saldoLists(parsed, saldo)));
        if (msg) res.message = [res.message, msg].filter(Boolean).join(" · ");
      } catch (err) { res.message = [res.message, `Listas do "Adicional de" não gravadas: ${err instanceof Error ? err.message : String(err)}`].filter(Boolean).join(" · "); }
    }
    if (sheetYm !== ym) {
      const extra = await carry();
      if (extra) res.message = [res.message, extra].filter(Boolean).join(" · ");
    }
    // Faturamentos da MARS pendentes: diz onde o pedido está na planilha (ou que não está) e por que não virou serviço.
    try {
      const { data: pend } = await supabaseAdmin.from("billing_sync_notes").select("order_number").eq("status", "pending").eq("cancelled", false).ilike("client_name", "%MARS%").not("order_number", "is", null);
      for (const o of [...new Set((pend ?? []).map((x) => String(x.order_number ?? "").replace(/\D/g, "")).filter((x) => x.length >= 6))]) {
        const row = parsed.find((r) => (r.order ?? "").replace(/\D/g, "") === o);
        if (row) {
          const why = row.cancelled ? "cancelado na planilha" : !(row.value > 0) ? "sem valor na planilha" : row.contract || row.contractItem ? "linha do contrato"
            : `lido como ${row.table}, Nº Orç. "${row.quote}", chave ${row.key}, valor ${row.value} (mesma chave de outra linha ou Nº Orç. já usado em outro serviço)`;
          res.message = [res.message, `Pedido ${o} na aba ${marsSheetName(sheetYm)}: ${why}`].filter(Boolean).join(" · ");
          continue;
        }
        const where: string[] = [];
        for (const name of wb.SheetNames) {
          const grid = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name]!, { header: 1, raw: false, defval: "" });
          grid.forEach((line, i) => { if ((line ?? []).some((c) => String(c ?? "").replace(/\D/g, "").includes(o))) where.push(`${name} linha ${i + 1} [${(line ?? []).slice(0, 8).map((c) => String(c ?? "").trim()).join(" | ")}]`); });
        }
        res.message = [res.message, where.length ? `Pedido ${o} fora da tabela lida: ${where.slice(0, 3).join(", ")}` : `Pedido ${o} não está na planilha`].filter(Boolean).join(" · ");
      }
    } catch { /* diagnóstico é opcional */ }
    await finish({ status: "completed", ref_month: sheetYm, analyzed: parsed.length, inserted: res.created, updated: res.updated, ignored: res.ignored, error_message: res.message || null });
    return { status: "completed", ...res };
  } catch (err) {
    const msg = err instanceof Error ? err.message : dbError("leitura", err).message;
    await finish({ status: "error", errors: 1, error_message: msg });
    return { status: "error", message: msg };
  }
}

async function applyMars(parsed: MarsRow[], ym: string, overwriteSuffix = false, saldo: SaldoRow[] | null = null) {
  const { data: client, error: ce } = await supabaseAdmin.from("clients").select("id").eq("name", MARS_CLIENT).maybeSingle();
  if (ce) throw dbError("clientes", ce);
  if (!client) throw new Error(`Cliente ${MARS_CLIENT} não encontrado`);
  const { data: worksData, error: we } = await supabaseAdmin.from("works").select("id, name, quote_number, orders, active, order_number, order_value, cc_suffix, supervisor_id").eq("client_id", client.id);
  if (we) throw dbError("serviços da MARS", we);
  const works = (worksData ?? []) as (MarsWork & { order_number: string | null; order_value: number | null; cc_suffix?: string | null; supervisor_id?: string | null })[];
  // Linhas "3C…" são da leitura da Três Corações (lib/tc-sync.server.ts), que usa a mesma tabela de controle.
  const { data: mapped, error: me } = await supabaseAdmin.from("mars_sync_items").select("*").not("key", "like", "3C%");
  if (me) throw dbError("controle da leitura", me);
  const byKey = new Map((mapped ?? []).map((m) => [m.key, m]));
  // 1ª leitura = a tabela de faturamento ainda não foi lida (nenhum item dela registrado); depois só a de ordens.
  const firstRun = !(mapped ?? []).some((m) => m.source === "faturamento");
  const date = ym === curMonth() ? today() : `${ym}-01`;
  let created = 0; let updated = 0; const notes: string[] = [];
  const allItems = rowsToSync(parsed, firstRun);
  const scaffold = findScaffoldWork(works);
  const boiler = findBoilerWork(works); // só para atualizar linhas já gravadas nela
  const ignored = parsed.filter((r) => !r.contract && !r.contractItem).length - allItems.length;
  // Serviços do contrato (vínculo item → serviço gravado nas chaves CI:<nome>): só recebem os itens do contrato.
  const known = new Map((mapped ?? []).filter((m) => String(m.key).startsWith("CI:") && m.work_id).map((m) => [String(m.key).slice(3), m.work_id as string]));
  const contractIds = contractWorkIds(works, known.values());
  const money = (n: unknown) => Math.round(Number(n ?? 0) * 100) / 100;
  // Saldo do cliente: plano de abatimento e destino de cada saída (lib/mars-saldo.ts); aplicado mais abaixo.
  const brlN = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  // Entrada aberta por Nº Orç.: quando o pedido dela aparece na aba do mês, a entrada passa a ter o número.
  for (const s of saldo ?? []) if (s.kind === "credit" && s.byQuote && !s.order) s.order = parsed.find((r) => r.quote === s.quote && !!r.order && !r.cancelled)?.order ?? null;
  const splan = saldo?.length ? planSaldo(saldo) : null;
  // Cada tabela da aba (uma por conta de saldo) é conferida com o saldo que ela mesma mostra; uma que não bata trava tudo.
  const saldoOk = !!splan && splan.accounts.every((x) => x.ok);
  const saldoItemWork = (name: string) => {
    const k = sameName(name);
    // Item escolhido na lista = descrição de uma linha da aba do mês: vale também o serviço do Nº Orç. dessa linha.
    const q = parsed.find((r) => isQuote(r.quote) && !r.cancelled && sameName(r.description) === k)?.quote;
    return (known.has(k) ? works.find((w) => w.id === known.get(k)) : undefined)
      ?? works.find((w) => contractIds.has(w.id) && sameName(w.name) === k) ?? works.find((w) => sameName(w.name) === k)
      ?? (q ? works.find((w) => (w.quote_number ?? "").trim() === q) : undefined);
  };
  const sdebits: { d: SaldoDebit; kind: "adicional" | "proprio" | "classificar"; target: MarsWork | undefined }[] = (saldoOk && splan ? splan.debits : []).map((d) => ({
    d, kind: d.row.item ? "adicional" : looksAdditional(d.row.description) ? "classificar" : "proprio", target: d.row.item ? saldoItemWork(d.row.item) : undefined,
  }));
  // Adicional (com ou sem item definido) nunca vira serviço próprio pela leitura comum.
  const saldoSkip = new Set(sdebits.filter((x) => x.kind !== "proprio").map((x) => x.d.row.quote));
  // Entrada de saldo só acresce o saldo: a linha dela na aba do mês (o Nº Orç. que abriu a entrada; ou o mesmo pedido
  // com o Nº Orç. citado na entrada ou o mesmo valor) nunca vira serviço nem linha de pedido pela leitura comum. O
  // serviço que já guarda a entrada (item do contrato, ou criado antes) continua, inativo: sem escala e sem rateio.
  const saldoCredits = (saldo ?? []).filter((x) => x.kind === "credit");
  const saldoDebitQuotes = new Set((saldo ?? []).filter((x) => x.kind === "debit").map((x) => x.quote));
  const isSaldoEntry = (r: MarsRow) => !saldoDebitQuotes.has(r.quote) && saldoCredits.some((x) => (x.byQuote && x.quote === r.quote)
    || (!!r.order && x.order === r.order && ((!!x.quote && x.quote === r.quote) || money(x.value) === money(r.value))));
  const items = allItems.filter((r) => !saldoSkip.has(r.quote) && !isSaldoEntry(r));

  // Tudo é juntado na memória e gravado em lote no fim (uma linha por vez estourava o tempo do servidor).
  const changedOrders = new Map<string, MarsWork>();
  const saveOrders = async (w: MarsWork, orders: MarsOrder[]) => { w.orders = orders; changedOrders.set(w.id, w); };
  const itemRows: Record<string, unknown>[] = [];
  const upsertItem = async (row: Record<string, unknown>) => { itemRows.push(row); };
  const newWorks: Record<string, unknown>[] = [];
  // Responsável pelo RDO (supervisor_id) pela coluna RESPONSÁVEL das ordens.
  const { data: peopleRows, error: ppe } = await supabaseAdmin.from("collaborators").select("id, full_name").eq("status", "active");
  if (ppe) throw dbError("colaboradores", ppe);
  const people = (peopleRows ?? []) as { id: string; full_name: string }[];
  const { data: links } = await supabaseAdmin.from("foreman_works").select("user_id, works!inner(client_id)").eq("works.client_id", client.id);
  const linkIds = [...new Set((links ?? []).map((l) => l.user_id))];
  const { data: users } = linkIds.length ? await supabaseAdmin.from("users_profiles").select("full_name").eq("active", true).in("id", linkIds) : { data: [] };
  const withAccess = new Set((users ?? []).map((u) => matchPerson(u.full_name ?? "", people)).filter((x): x is string => !!x));
  const unknownPeople = new Set<string>();
  const personOf = (name: string) => {
    if (!name) return null;
    const id = matchPerson(rdoPersonName(name), people, withAccess);
    if (!id) unknownPeople.add(name);
    return id;
  };
  const base = (r: MarsRow) => ({
    ref_month: ym, source: r.table, quote: r.quote || null, order_number: r.order, description: r.description, value: r.value,
    requester: r.requester || null, category: r.category || null, sheet_status: r.status || null, notes: r.notes || null,
    updated_at: new Date().toISOString(),
  });

  // Trava contra planilha desencontrada (ex.: coluna do Nº Orç. ordenada sozinha): a linha com a mesma chave precisa ter
  // a mesma descrição gravada antes; senão nada dessa linha é mexido, e com várias assim a leitura inteira é recusada.
  const mismatch: string[] = [];
  const mismatchKeys = new Set<string>();
  // Itens sem número já ligados a um serviço que junta vários (Contrato Andaimes), menos o próprio item: serve para
  // saber se uma linha sem número do mesmo valor já é de outro item ou está sobrando (e então é a deste).
  const trackedBlanks = (workId: string, value: number, key: string) => {
    const all = new Map<string, Record<string, unknown>>([...byKey].map(([k, v]): [string, Record<string, unknown>] => [k, v as Record<string, unknown>]));
    for (const x of itemRows) all.set(String(x["key"]), x);
    return [...all.values()].filter((x) => x["key"] !== key && x["work_id"] === workId && !x["synced_order"] && money(x["synced_value"]) === money(value)).length;
  };
  for (const r of items) {
    const m = byKey.get(r.key);
    if (m && m.description && !sameDescription(m.description, r.description)) {
      const [was, now] = descDiff(m.description, r.description);
      mismatch.push(`${r.quote || r.key}: gravado "${was}", planilha "${now}"`);
      mismatchKeys.add(r.key);
      continue;
    }
    // Controle desencontrado (herança da planilha embaralhada de 19/11): aponta para um serviço de outro Nº Orç., ou
    // guarda o pedido+valor que nesta leitura é de outra linha. O item é casado de novo, sem nunca criar serviço.
    const linked = m?.work_id ? works.find((x) => x.id === m.work_id) : undefined;
    const isPool = !!linked && (linked.id === scaffold?.id || linked.id === boiler?.id);
    const linkedQuote = (linked?.quote_number ?? "").trim();
    const so = String(m?.synced_order ?? "");
    const wrongLink = !!linked && !isPool && isQuote(r.quote) && isQuote(linkedQuote) && linkedQuote !== r.quote;
    const stale = !!m && !!so && so !== (r.order ?? "") && parsed.some((x) => x.key !== r.key && x.order === so && money(x.value) === money(m.synced_value));
    const rematch = wrongLink || stale;
    if (m && !rematch) {
      // Serviço criado pela leitura: o pedido que chegou depois ("SEM" → número) ou o valor novo troca a linha que a leitura gravou.
      const w = linked;
      // Também no Contrato Andaimes, onde a leitura acrescenta as linhas dos pedidos de andaime.
      // Só quando o pedido chega (antes sem número) ou o valor muda com o mesmo pedido; pedido já gravado nunca é trocado por outro.
      const numberOk = !so || (r.order ?? "") === so;
      if (!numberOk) notes.push(`Pedido não trocado (${r.quote || r.key}): gravado ${m.synced_order}, planilha ${r.order ?? "sem número"}`);
      if (w && numberOk && ((r.order ?? null) !== (m.synced_order ?? null) || r.value !== Number(m.synced_value ?? 0))) {
        const orders = (w.orders ?? []).slice();
        const i = orders.findIndex((o) => String(o.number ?? "") === so && Number(o.value ?? 0) === Number(m.synced_value ?? 0));
        if (i >= 0 && (m.action === "created" || isPool)) {
          orders[i] = { ...orders[i], number: r.order ?? "", value: r.value };
          await saveOrders(w, orders);
          updated++;
          await upsertItem({ key: r.key, ...base(r), action: m.action, work_id: w.id, synced_order: r.order, synced_value: r.value });
          continue;
        }
        // Serviço que já existia (criado à mão): quando o pedido chega, o número entra na linha sem número do mesmo
        // valor (ou vira linha nova se o serviço não tem o número); o valor lançado à mão não é mexido.
        if (!isPool && !so && r.order) {
          const next = attachOrder(orders, r.order, r.value, date);
          if (next) { await saveOrders(w, next); updated++; }
          await upsertItem({ key: r.key, ...base(r), action: m.action, work_id: w.id, synced_order: r.order, synced_value: r.value });
          continue;
        }
      }
      await upsertItem({ key: r.key, ...base(r), action: m.action, work_id: m.work_id, synced_order: m.synced_order, synced_value: m.synced_value });
      continue;
    }
    const hit = matchWork(r, works, contractIds);
    if (hit) {
      // Já existe: o pedido só entra se o serviço ainda não o tem, e na linha sem número do mesmo valor quando há uma
      // (pedido que chegou depois), para o valor do serviço não dobrar; senão, linha nova (ex.: medição mensal do Inbound).
      const next = attachOrder(hit.orders ?? [], r.order, r.value, date);
      // Ao recasar um controle desencontrado a leitura não acrescenta linha (o serviço pode ter o pedido antigo): só avisa.
      if (rematch && next && next.length > (hit.orders ?? []).length) {
        notes.push(`Pedido a conferir (${r.quote || r.key}): "${hit.name.slice(0, 40)}" não tem o pedido ${r.order} da planilha`);
        continue;
      }
      if (next) { await saveOrders(hit, next); updated++; }
      if (rematch) notes.push(`Vínculo corrigido (${r.quote || r.key}): ${hit.name.slice(0, 50)}`);
      await upsertItem({ key: r.key, ...base(r), action: "existing", work_id: hit.id, synced_order: r.order, synced_value: r.value });
      continue;
    }
    // Andaime → Contrato Andaimes (pela Categoria): entra como linha, não cria serviço. Nunca repete a linha: pedido que
    // o Contrato Andaimes já tem, ou linha sem número do mesmo valor que não é de outro item, só liga o item a ela.
    // Desde 01/12/2026 Caldeiraria vira serviço próprio, 1 a 1 (Base Calderaria inativada).
    const pool = scaffold && isScaffoldRow(r) ? scaffold : null;
    if (pool) {
      const orders = pool.orders ?? [];
      const spare = orders.filter((o) => blankNumber(o.number) && money(o.value) === money(r.value)).length - trackedBlanks(pool.id, r.value, r.key);
      let next: MarsOrder[] | null = null;
      if (r.order) {
        if (!orders.some((o) => String(o.number ?? "").trim() === r.order)) {
          const i = spare > 0 ? orders.findIndex((o) => blankNumber(o.number) && money(o.value) === money(r.value)) : -1;
          next = i >= 0 ? orders.map((o, j) => (j === i ? { ...o, number: r.order! } : o)) : [...orders, { number: r.order, value: r.value, date }];
        }
      } else if (spare <= 0) next = [...orders, { number: "", value: r.value, date }];
      if (next) { await saveOrders(pool, next); updated++; }
      if (rematch) notes.push(`Vínculo corrigido (${r.quote || r.key}): ${pool.name}`);
      await upsertItem({ key: r.key, ...base(r), action: "existing", work_id: pool.id, synced_order: r.order, synced_value: r.value });
      continue;
    }
    if (rematch) { notes.push(`Vínculo a conferir (${r.quote || r.key}): o controle aponta para ${linked ? `"${linked.name.slice(0, 40)}"` : "outro pedido"} e não há serviço próprio do item`); continue; }
    // Serviço novo só com Nº Orç. de verdade (linhas como "SALDO" ou de controle não viram serviço).
    if (!isQuote(r.quote)) { notes.push(`Linha sem Nº Orç. não virou serviço: ${r.description.slice(0, 60)}`); continue; }
    const id = crypto.randomUUID();
    const orders = [{ number: r.order ?? "", value: r.value, date }];
    newWorks.push({
      id, client_id: client.id, name: r.description.slice(0, 200), quote_number: r.quote || null, order_number: r.order, order_value: r.value,
      orders, budget_items: EMPTY_BUDGET, status: "active", active: true, monthly_enabled: false, cc_suffix: r.suffix || null,
      supervisor_id: personOf(r.responsible), // gestor: o do cliente (gatilho works_default_manager)
      notes: [`MARS: ${r.requester}`, r.category].filter(Boolean).join(" · ") || null,
    });
    // Entra na lista para casar repetições na mesma leitura (mesmo pedido em outro orçamento continua sendo serviço próprio).
    works.push({ id, name: r.description, quote_number: r.quote || null, orders: [], order_number: r.order, order_value: r.value, cc_suffix: r.suffix || null });
    await upsertItem({ key: r.key, ...base(r), action: "created", work_id: id, synced_order: r.order, synced_value: r.value });
    created++;
    if (r.table === "faturamento" && !firstRun) notes.push(`Serviço criado pelo faturamento (pedido ${r.order}): ${r.description}`);
  }

  if (mismatch.length >= 3) {
    throw new Error(`Planilha com Nº Orç. e descrições desencontrados em ${mismatch.length} linhas; nada foi gravado. Confira se a coluna do Nº Orç. não foi ordenada sozinha. Ex.: ${mismatch.slice(0, 3).join(" · ")}`);
  }
  if (mismatch.length) notes.push(`Não alterado (descrição diferente da gravada): ${mismatch.join(" · ")}`);

  // Contrato Sanitation. Desde 12/2026 cada item do contrato vem numa linha própria da planilha (bloco "Medição" abaixo
  // da linha CONTRATO SANITATION) e entra como a linha do mês no serviço que já existe, com o valor da planilha (sem
  // rateio). O pedido muda todo mês e chega depois: a linha nasce sem número no começo do mês (com o valor do mês
  // anterior até a planilha trazer os itens) e recebe o número quando ele aparece na planilha ou no faturamento da MARS
  // do mês com o valor do contrato (±R$ 1). A nota chega cheia e o faturamento a reparte pelo valor da linha de cada
  // serviço (billing_sync_process, método split). Uma linha por serviço e por mês: reler nunca cria a segunda.
  const cAll = parsed.filter((r) => r.contractItem && !r.cancelled && r.value > 0);
  const cRows = cAll.some((r) => r.table === "ordens") ? cAll.filter((r) => r.table === "ordens") : cAll;
  const deleteKeys: string[] = [];
  if (cRows.length || ym === curMonth()) {
    const ckey = `C:${ym}`;
    const cm = byKey.get(ckey);
    const prevReal = orderOf(cm?.synced_order); // pedido do mês já gravado: nunca é trocado por outro
    const monthOrders = new Set((mapped ?? []).filter((m) => String(m.key).startsWith("C:")).map((m) => orderOf(m.synced_order)).filter((n): n is string => !!n));
    const isContractNumber = (n: string) => n === MARS_CONTRACT_ORDER || monthOrders.has(n) || isContractPlaceholder(n) || blankNumber(n);
    // Linhas do contrato que o mês já tem (por serviço).
    const had: ContractItem[] = works.filter((w) => contractIds.has(w.id)).flatMap((w) => {
      const idx = contractMonthLines(w, ym, prevReal ?? "");
      return idx.length ? [{ workId: w.id, name: w.name, value: money(idx.reduce((a, i) => a + Number((w.orders ?? [])[i]?.value ?? 0), 0)), rows: [] }] : [];
    });
    let cItems: ContractItem[] = [];
    let unmatched: MarsRow[] = [];
    let carried = false;
    if (cRows.length) ({ items: cItems, unmatched } = matchContractItems(cRows, works, known, contractIds));
    else if (had.length || cm) cItems = had; // mês já aberto e planilha ainda sem os itens: só falta o número
    else {
      cItems = carryContract(works, ym, contractIds, isContractNumber);
      carried = cItems.length > 0;
      if (!carried) notes.push("Contrato: nenhum serviço com linha do contrato no mês anterior para abrir o mês");
    }
    const total = money(cItems.reduce((a, i) => a + i.value, 0));
    const sheetOrder = contractSheetOrder(cRows);
    let number = prevReal ?? "";
    if (cItems.length && !prevReal) {
      // Número que já é de outro mês (a aba nova costuma vir com o pedido do mês anterior copiado) não vale.
      const used = new Set<string>([MARS_CONTRACT_ORDER]);
      for (const w of works) for (const o of w.orders ?? []) { const n = orderOf(o.number); if (n && String(o.date ?? "").slice(0, 7) !== ym) used.add(n); }
      for (const m of mapped ?? []) { const n = orderOf(m.synced_order); if (n && String(m.key).startsWith("C:") && m.key !== ckey) used.add(n); }
      if (sheetOrder && !used.has(sheetOrder)) number = sheetOrder;
      else if (total > 0) {
        const { data: noteRows, error: ne } = await supabaseAdmin.from("billing_sync_notes").select("order_number, amount, issued_at, status")
          .ilike("client_name", "%MARS%").eq("cancelled", false).gte("issued_at", `${ym}-01`).lt("issued_at", `${nextMonth(ym)}-01`)
          .gte("amount", total - 1).lte("amount", total + 1).not("order_number", "is", null);
        if (ne) throw dbError("notas da medição", ne);
        // Primeiro a nota ainda pendente (é ela que espera o pedido), depois a mais antiga do mês.
        const pick = (noteRows ?? []).slice()
          .sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending") || String(a.issued_at).localeCompare(String(b.issued_at)))
          .map((n) => orderOf(n.order_number)).find((o) => !!o && !used.has(o));
        if (pick) number = pick;
      }
    } else if (prevReal && sheetOrder && sheetOrder !== prevReal) {
      notes.push(`Pedido do contrato não trocado (${ym}): gravado ${prevReal}, planilha ${sheetOrder}`);
    }
    // Quem tinha linha no mês e saiu da planilha perde a linha (só com todos os itens casados, para não tirar por engano).
    const drop = cRows.length && !unmatched.length ? had.filter((h) => !cItems.some((i) => i.workId === h.workId)).map((h) => h.workId) : [];
    const plan = planContractMonth(works, ym, cItems, number, `${ym}-01`, drop);
    for (const [id, orders] of plan) { await saveOrders(works.find((x) => x.id === id)!, orders); updated++; }
    if (cItems.length) {
      const headRow = parsed.find((r) => r.contract && !isQuote(r.quote) && r.table === "ordens") ?? parsed.find((r) => r.contract && !isQuote(r.quote));
      const now = new Date().toISOString();
      const ctl = (key: string, description: string, value: number, work_id: string | null) => ({
        key, ref_month: ym, source: "ordens", quote: "Medição", order_number: number || null, description, value,
        requester: headRow?.requester || null, category: headRow?.category || null, sheet_status: headRow?.status || null, notes: headRow?.notes || null,
        updated_at: now, action: "contract", work_id, synced_order: number || null, synced_value: value,
      });
      await upsertItem(ctl(ckey, headRow?.description || `CONTRATO SANITATION ${ym}`, total, null));
      // Vínculo item → serviço: nos meses seguintes o item vai direto ao mesmo serviço, mesmo que o serviço mude de nome.
      for (const it of cItems) for (const row of it.rows) await upsertItem(ctl(`CI:${row.nameKey}`, row.description, row.value, it.workId));
      // Registros antigos desses itens como item comum (ligados ao serviço errado pelo pedido) saem do controle.
      const names = new Set(cItems.flatMap((i) => i.rows.map((x) => x.nameKey)));
      for (const m of mapped ?? []) if (/^[PD]:/.test(String(m.key)) && !isQuote(String(m.quote ?? "")) && names.has(sameName(m.description))) deleteKeys.push(String(m.key));
      const brl = total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
      if (carried) notes.push(`Contrato ${ym}: pedido sem número aberto em ${cItems.length} serviço(s) com o valor do mês anterior (${brl})`);
      if (number && number !== prevReal) notes.push(`Contrato ${ym}: pedido ${number} lançado em ${cItems.length} serviço(s) (${brl})`);
    }
    for (const r of unmatched) notes.push(`Item do contrato sem serviço correspondente (não lançado): ${r.description.slice(0, 60)}`);
  }
  // Saldo do cliente (aba SALDO CLIENTE, lib/mars-saldo.ts). Cada saída do saldo vira linhas "pedido de saldo → valor
  // abatido" no serviço de destino (o próprio serviço, ou o item do contrato da coluna "Adicional de") e a linha do
  // pedido no serviço de origem diminui o mesmo tanto: o pedido de saldo nunca conta em dobro. Só aplica quando o saldo
  // calculado bate com o da planilha; adicional sem item fica "a classificar" (sem serviço e sem desconto na origem).
  if (splan && !saldoOk) {
    notes.push(`Saldo não aplicado: ${splan.accounts.filter((x) => !x.ok).map((x) => `${x.account || "conta sem nome"}: calculado ${brlN(x.balance)}, planilha ${brlN(x.sheetBalance ?? 0)}`).join("; ")}`);
  }
  if (splan && saldoOk) {
    const now = new Date().toISOString();
    const setOrders = async (w: MarsWork, orders: MarsOrder[]) => {
      const nw = newWorks.find((n) => n["id"] === w.id);
      if (!nw) { await saveOrders(w, orders); return; }
      // Serviço criado nesta mesma leitura: ainda não foi gravado, então muda o registro que vai ser inserido.
      w.orders = orders;
      nw["orders"] = orders;
      nw["order_number"] = [...new Set(orders.map((o) => String(o.number ?? "")).filter(Boolean))].join(" / ") || null;
      nw["order_value"] = orders.reduce((a, o) => a + Number(o.value ?? 0), 0);
    };
    const creditOrders = new Set(splan.credits.map((c) => c.row.order).filter((n): n is string => !!n));
    const targetOf = new Map<string, string | null>();
    for (const x of sdebits) {
      const q = x.d.row.quote;
      const target = x.kind === "adicional" ? x.target : x.kind === "proprio" ? works.find((w) => (w.quote_number ?? "").trim() === q) : undefined;
      targetOf.set(q, target?.id ?? null);
    }
    // Linha de abatimento que ficou num serviço que não é mais o destino (a saída mudou de item ou saiu da planilha).
    for (const w of works) {
      const cur = w.orders ?? [];
      const next = cur.filter((o) => !isSaldoLine(o) || targetOf.get(String(o.ref).slice(6)) === w.id);
      if (next.length !== cur.length) { await setOrders(w, next); updated++; }
    }
    const placed = new Map<number, number>(); // entrada → valor já colocado em algum serviço
    const seenQuote = new Set<string>();
    for (const x of sdebits) {
      const row = x.d.row;
      const q = row.quote;
      if (seenQuote.has(q)) continue; // mesmo Nº Orç. em duas linhas: as linhas somam
      seenQuote.add(q);
      const group = sdebits.filter((y) => y.d.row.quote === q).map((y) => y.d);
      const target = works.find((w) => w.id === targetOf.get(q));
      const value = money(group.reduce((a, d) => a + d.row.value, 0));
      const uncovered = money(group.reduce((a, d) => a + d.uncovered, 0));
      const where = [...group.flatMap((d) => d.uses).reduce((m2, u) => m2.set(u.order ?? SALDO_RESIDUAL, money((m2.get(u.order ?? SALDO_RESIDUAL) ?? 0) + u.value)), new Map<string, number>())]
        .map(([n, v]) => `${n}: ${brlN(v)}`).concat(uncovered > 0 ? [`a descoberto: ${brlN(uncovered)}`] : []).join(" · ");
      if (target) {
        const next = applySaldoLines(target.orders ?? [], q, group.flatMap((d) => saldoLines(d, date)), x.kind === "proprio" ? creditOrders : undefined);
        if (next) { await setOrders(target, next); updated++; }
        for (const u of group.flatMap((d) => d.uses)) placed.set(u.credit, money((placed.get(u.credit) ?? 0) + u.value));
      } else {
        notes.push(x.kind === "classificar" ? `Adicional a classificar (${q}): preencha "Adicional de" na aba SALDO CLIENTE`
          : x.kind === "adicional" ? `Adicional (${q}) sem serviço para o item "${row.item}"` : `Saída de saldo (${q}) sem serviço no Hub`);
      }
      if (uncovered > 0) notes.push(`Saldo insuficiente para ${q}: ${brlN(uncovered)} a descoberto`);
      await upsertItem({
        key: `SD:${q}`, ref_month: ym, source: "saldo", quote: q, order_number: null, description: row.description, value,
        requester: row.account || null, category: x.kind === "adicional" ? "Adicional" : x.kind === "proprio" ? "Serviço próprio" : "Adicional a classificar",
        sheet_status: row.item || null, notes: where || null, updated_at: now, action: "existing", work_id: target?.id ?? null,
        synced_order: null, synced_value: money(value - uncovered),
      });
    }
    const occ = new Map<string, number>();
    const holders = new Set<string>();
    for (const [ci, c] of splan.credits.entries()) {
      // Residual não tem pedido: a chave leva a conta, para o de uma tabela não se confundir com o de outra.
      // Entrada aberta por Nº Orç.: a chave é o Nº Orç. (não muda quando o pedido chega).
      const name = c.row.byQuote ? c.row.quote : c.row.order ?? `RESIDUAL:${c.row.account}`;
      const n = (occ.get(name) ?? 0) + 1;
      occ.set(name, n);
      const key = `SC:${name}:${n}`;
      const m = byKey.get(key);
      const put = placed.get(ci) ?? 0;
      let base = c.row.value; // valor original da linha do pedido no serviço de origem (guardado em sheet_status)
      let reduced = c.row.value;
      let holder: MarsWork | undefined;
      if (c.row.order || c.row.byQuote) {
        const tracked = m?.synced_value != null ? Number(m.synced_value) : null;
        // Entrada por Nº Orç.: o serviço desse Nº Orç. (se existe) guarda a entrada, na linha própria dele.
        const cands = c.row.byQuote
          ? works.filter((w) => (w.quote_number ?? "").trim() === c.row.quote).map((w) => {
            const own = (w.orders ?? []).map((o, i) => ({ o, i })).filter((y) => !isSaldoLine(y.o));
            const eq = (v: number | null) => (v == null ? undefined : own.find((y) => money(y.o.value) === money(v)));
            return { w, i: (eq(c.row.value) ?? eq(tracked) ?? (own.length === 1 ? own[0] : undefined))?.i ?? -1 };
          }).filter((y) => y.i >= 0)
          : works.map((w) => ({ w, i: holderLine(w.orders ?? [], c.row.order!, c.row.value, tracked) })).filter((y) => y.i >= 0);
        const pick = cands.find((y) => y.w.id === m?.work_id) ?? (cands.length === 1 ? cands[0] : undefined);
        if (pick) {
          const orders = (pick.w.orders ?? []).slice();
          const line = orders[pick.i]!;
          const cur = money(Number(line.value ?? 0));
          // Linha já reduzida numa leitura anterior: a conta parte do valor original gravado, não do reduzido.
          base = m && tracked != null && cur === money(tracked) ? Number(m.sheet_status ?? m.value) : cur;
          reduced = Math.max(0, money(base - put));
          // O pedido que chegou depois entra na linha da entrada aberta por Nº Orç.
          const number = c.row.byQuote && c.row.order && blankNumber(line.number) ? c.row.order : line.number;
          if (reduced !== cur || number !== line.number) { orders[pick.i] = { ...line, ...(number != null ? { number } : {}), value: reduced }; await setOrders(pick.w, orders); updated++; }
          holder = pick.w;
          holders.add(pick.w.id);
        }
        // Sem linha de origem é o normal: o pedido de entrada só acresce o saldo e não fica em serviço nenhum.
      }
      await upsertItem({
        key, ref_month: ym, source: "saldo", quote: c.row.quote || null, order_number: c.row.order, description: c.row.description, value: c.row.value,
        requester: c.row.account || null, category: "Entrada de saldo", sheet_status: String(base), notes: `usado ${brlN(c.used)} · saldo ${brlN(c.left)}`,
        updated_at: now, action: "existing", work_id: holder?.id ?? null, synced_order: c.row.order, synced_value: reduced,
      });
    }
    // Serviço que guarda uma entrada de saldo não recebe escala (inativo) nem rateio de compras (purchases.server.ts).
    const toClose = works.filter((w) => holders.has(w.id) && w.active !== false && !newWorks.some((n) => n["id"] === w.id));
    if (toClose.length) {
      const { error } = await supabaseAdmin.from("works").update({ active: false }).in("id", toClose.map((w) => w.id));
      if (error) notes.push(`Serviço de entrada de saldo não inativado: ${error.message}`);
      else notes.push(`Entrada de saldo, serviço fechado para escala: ${toClose.map((w) => w.name.slice(0, 40)).join("; ")}`);
    }
    // Entradas e saídas que saíram da planilha deixam o controle.
    const live = new Set(itemRows.map((r) => String(r["key"])));
    for (const m of mapped ?? []) if (/^S[CD]:/.test(String(m.key)) && !live.has(String(m.key))) deleteKeys.push(String(m.key));
  }
  const createdIds = new Set<string>(), waitingIds = new Set<string>();
  for (const x of itemRows) {
    if (x["action"] !== "created" || !x["work_id"]) continue;
    createdIds.add(String(x["work_id"]));
    if (isWaitingStatus(x["sheet_status"] as string | null)) waitingIds.add(String(x["work_id"]));
  }
  if (newWorks.length) {
    const { error } = await supabaseAdmin.from("works").insert(newWorks as never);
    if (error) throw dbError("criar serviços", error);
    const { error: pe } = await supabaseAdmin.from("work_progress")
      .upsert(newWorks.map((w) => ({ work_id: w["id"] as string, month: date, percent: waitingIds.has(w["id"] as string) ? 0 : 100 })), { onConflict: "work_id,month" });
    if (pe) throw dbError("andamento dos serviços novos", pe);
  }
  // Serviço criado pela planilha e ainda "Aguardando execução" fica em 0% (29/12): não gera receita antes de começar.
  // Quando o status muda, volta a 100% na data da leitura. Só mexe em serviço com um único andamento (o automático);
  // quem já teve andamento lançado à mão fica como está.
  const oldIds = [...createdIds].filter((id) => !newWorks.some((n) => n["id"] === id));
  if (oldIds.length) {
    const { data: prog } = await supabaseAdmin.from("work_progress").select("id, work_id, percent").in("work_id", oldIds);
    // Com nota emitida ou RDO o serviço já andou, diga o que disser a planilha: não volta para 0%.
    const waitOld = oldIds.filter((id) => waitingIds.has(id));
    const [{ data: nfs }, { data: rd }] = waitOld.length ? await Promise.all([
      supabaseAdmin.from("work_entries").select("work_id").eq("category", "faturamento").in("work_id", waitOld),
      supabaseAdmin.from("rdos").select("work_id").in("work_id", waitOld),
    ]) : [{ data: [] }, { data: [] }];
    const started = new Set([...(nfs ?? []), ...(rd ?? [])].map((x) => x.work_id as string));
    const byWork = new Map<string, { id: string; percent: number }[]>();
    for (const r of prog ?? []) byWork.set(r.work_id, [...(byWork.get(r.work_id) ?? []), { id: r.id, percent: Number(r.percent) }]);
    for (const [id, rows] of byWork) {
      const cur = rows[0];
      if (rows.length !== 1 || !cur) continue;
      const wait = waitingIds.has(id);
      const patch = wait && cur.percent === 100 && !started.has(id) ? { percent: 0 } : !wait && cur.percent === 0 ? { percent: 100, month: date } : null;
      if (!patch) continue;
      const { error } = await supabaseAdmin.from("work_progress").update(patch as never).eq("id", cur.id);
      if (error) notes.push(`Andamento não ajustado pelo status da planilha: ${error.message}`);
    }
  }
  await Promise.all([...changedOrders.values()].filter((w) => !newWorks.some((n) => n["id"] === w.id)).map(async (w) => {
    const orders = w.orders ?? [];
    const nums = [...new Set(orders.map((o) => String(o.number ?? "")).filter(Boolean))];
    const { error } = await supabaseAdmin.from("works").update({
      orders: orders as never, order_number: nums.join(" / ") || null, order_value: orders.reduce((a, o) => a + Number(o.value ?? 0), 0),
    }).eq("id", w.id);
    if (error) throw dbError("pedidos dos serviços", error);
  }));
  // Sufixo do CC (coluna C): serviço do item ainda sem sufixo recebe o da planilha (todas as linhas das duas tabelas,
  // inclusive itens já lidos antes); nunca troca um sufixo já preenchido. Medição do contrato não mexe.
  const itemWork = new Map(itemRows.map((x) => [String(x["key"]), x["work_id"] as string | null]));
  const suffixFor = new Map<string, string>();
  // Ordens primeiro (o faturamento repete o item com outro CC às vezes); Contrato Andaimes junta vários itens e não recebe sufixo.
  const seenSuffix = new Set<string>();
  for (const r of [...parsed.filter((x) => x.table === "ordens"), ...parsed.filter((x) => x.table !== "ordens")]) {
    if (!r.suffix || r.contract || r.contractItem || r.cancelled || isScaffoldRow(r) || mismatchKeys.has(r.key)) continue;
    const wid = itemWork.get(r.key) ?? byKey.get(r.key)?.work_id ?? matchWork(r, works, contractIds)?.id ?? null;
    const w = wid ? works.find((x) => x.id === wid) : undefined;
    const cur = (w?.cc_suffix ?? "").trim();
    if (!w || suffixFor.has(w.id) || seenSuffix.has(w.id) || newWorks.some((n) => n["id"] === w.id)) continue;
    // A 1ª linha do serviço decide (mesmo igual ao atual), para outra linha com outro CC não ficar trocando a cada leitura.
    suffixFor.set(w.id, r.suffix);
    if ((cur && !overwriteSuffix) || cur === r.suffix) { suffixFor.delete(w.id); seenSuffix.add(w.id); continue; }
    if (cur) notes.push(`Sufixo trocado: ${w.name} ${cur} → ${r.suffix}`);
  }
  await Promise.all([...suffixFor].map(async ([id, cc_suffix]) => {
    const { error } = await supabaseAdmin.from("works").update({ cc_suffix }).eq("id", id);
    if (error) notes.push(`Sufixo ${cc_suffix} não gravado: ${error.message}`);
  }));
  if (suffixFor.size) notes.push(`Sufixo preenchido em ${suffixFor.size} serviço(s)`);
  // Responsável pelo RDO: serviço ainda sem responsável recebe o RESPONSÁVEL da planilha; nunca troca o que já está no Hub.
  const foremanFor = new Map<string, string>();
  for (const r of parsed) {
    if (!r.responsible || r.contract || r.cancelled || mismatchKeys.has(r.key) || (!r.contractItem && isScaffoldRow(r))) continue;
    const k = sameName(r.description);
    const wid = r.contractItem ? known.get(k) ?? works.find((x) => contractIds.has(x.id) && sameName(x.name) === k)?.id
      : itemWork.get(r.key) ?? byKey.get(r.key)?.work_id ?? matchWork(r, works, contractIds)?.id;
    const w = wid ? works.find((x) => x.id === wid) : undefined;
    if (!w || w.supervisor_id || foremanFor.has(w.id) || newWorks.some((n) => n["id"] === w.id)) continue;
    const person = personOf(r.responsible);
    if (person) foremanFor.set(w.id, person);
  }
  await Promise.all([...foremanFor].map(async ([id, supervisor_id]) => {
    const { error } = await supabaseAdmin.from("works").update({ supervisor_id }).eq("id", id).is("supervisor_id", null);
    if (error) notes.push(`Responsável pelo RDO não gravado: ${error.message}`);
  }));
  if (foremanFor.size) notes.push(`Responsável pelo RDO preenchido em ${foremanFor.size} serviço(s)`);
  if (unknownPeople.size) notes.push(`Responsável da planilha não encontrado no Hub: ${[...unknownPeople].join(", ")}`);
  const noForeman = newWorks.filter((w) => !w["supervisor_id"]).map((w) => String(w["name"]).slice(0, 50));
  if (noForeman.length) notes.push(`Serviço novo sem responsável pelo RDO (preencha RESPONSÁVEL na planilha ou no Hub): ${noForeman.join("; ")}`);
  if (itemRows.length) {
    const { error } = await supabaseAdmin.from("mars_sync_items").upsert([...new Map(itemRows.map((x) => [String(x["key"]), x])).values()] as never, { onConflict: "key" });
    if (error) throw dbError("controle da leitura (gravar)", error);
  }
  if (deleteKeys.length) {
    const { error } = await supabaseAdmin.from("mars_sync_items").delete().in("key", deleteKeys);
    if (error) notes.push(`Controle antigo dos itens do contrato não apagado: ${error.message}`);
  }
  return { created, updated, ignored, firstRun, message: notes.join(" · ") };
}

/** Status da planilha da MARS que ainda não gera receita ("Aguardando execução"). */
export function isWaitingStatus(status?: string | null): boolean {
  return /aguardando\s+execu/i.test((status ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
}
