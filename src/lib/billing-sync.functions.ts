import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
export const syncBillingNow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: allowed, error } = await context.supabase.rpc("can_access_page_strict", { _path: "/relatorios/sincronizacao" });
  if (error || !allowed) throw new Error("Você não tem acesso à sincronização");
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const excelKey = process.env["MICROSOFT_EXCEL_API_KEY"];
  if (!lovableKey || !excelKey) throw new Error("Conexão do Excel indisponível");
  const { executeBillingSync } = await import("./billing-sync.server");
  return executeBillingSync({ lovableKey, excelKey }, "manual");
});
export const syncIndustryNow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: { month?: string | undefined } | undefined) => ({ month: d?.month && /^\d{4}-\d{2}$/.test(d.month) ? d.month : undefined }))
  .handler(async ({ context, data }) => {
  const [{ data: a }, { data: b }] = await Promise.all([
    context.supabase.rpc("can_access_page_strict", { _path: "/relatorios/sincronizacao" }),
    context.supabase.rpc("can_access_page_strict", { _path: "/fechamentos/suzano" })]);
  if (!a && !b) throw new Error("Você não tem acesso à sincronização");
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const excelKey = process.env["MICROSOFT_EXCEL_API_KEY"];
  if (!lovableKey || !excelKey) throw new Error("Conexão do Excel indisponível");
  const { executeIndustrySync } = await import("./industry-sync.server");
  return executeIndustrySync({ lovableKey, excelKey }, "manual", data.month ? [data.month] : undefined);
});
export const syncMarsNow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: { month?: string | undefined } | undefined) => ({ month: d?.month && /^\d{4}-\d{2}$/.test(d.month) ? d.month : undefined }))
  .handler(async ({ context, data }) => {
  const { data: ok } = await context.supabase.rpc("can_access_page_strict", { _path: "/fechamentos/suzano" });
  if (!ok) throw new Error("Você não tem acesso a Pedidos");
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const excelKey = process.env["MICROSOFT_EXCEL_API_KEY"];
  if (!lovableKey || !excelKey) throw new Error("Conexão do Excel indisponível");
  const { executeMarsSync } = await import("./mars-sync.server");
  return executeMarsSync({ lovableKey, excelKey }, "manual", data.month, { overwriteSuffix: true });
});
/** Pedidos › Três Corações: lê agora a planilha GM - FATURAMENTO - <ano>.xlsx (lib/tc-sync.server.ts). */
export const syncTcNow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: ok } = await context.supabase.rpc("can_access_page_strict", { _path: "/fechamentos/suzano" });
  if (!ok) throw new Error("Você não tem acesso a Pedidos");
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const excelKey = process.env["MICROSOFT_EXCEL_API_KEY"];
  if (!lovableKey || !excelKey) throw new Error("Conexão do Excel indisponível");
  const { executeTcSync } = await import("./tc-sync.server");
  return executeTcSync({ lovableKey, excelKey }, "manual");
});
/** Pedidos › Três Corações: serviço escolhido para um produto pendente; a leitura roda em seguida e lança os pedidos. */
export const setTcProductNow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: { product: string; workId: string | null }) => ({
    product: String(d?.product ?? "").trim().slice(0, 120),
    workId: typeof d?.workId === "string" && /^[0-9a-f-]{36}$/i.test(d.workId) ? d.workId : null,
  }))
  .handler(async ({ context, data }) => {
  const { data: ok } = await context.supabase.rpc("can_access_page_strict", { _path: "/fechamentos/suzano" });
  if (!ok) throw new Error("Você não tem acesso a Pedidos");
  if (!data.product) throw new Error("Produto não informado");
  const { setTcProductWork, executeTcSync } = await import("./tc-sync.server");
  await setTcProductWork(data.product, data.workId);
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const excelKey = process.env["MICROSOFT_EXCEL_API_KEY"];
  if (!lovableKey || !excelKey) return { status: "saved" };
  return executeTcSync({ lovableKey, excelKey }, "manual");
});
/** Faturamento: link da planilha VENDAS SERVIÇOS <ano>.xlsx (a mesma que a sincronização lê), para o botão "Abrir planilha". */
export const billingWorkbookLinkNow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: ok } = await context.supabase.rpc("can_access_page_strict", { _path: "/relatorios/sincronizacao" });
  if (!ok) throw new Error("Você não tem acesso ao Faturamento");
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const excelKey = process.env["MICROSOFT_EXCEL_API_KEY"];
  if (!lovableKey || !excelKey) throw new Error("Conexão do Excel indisponível");
  const { billingWorkbookLink } = await import("./billing-sync.server");
  return billingWorkbookLink({ lovableKey, excelKey });
});
