import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { decimoPaths, extratoPath } from "./payroll-extrato";

/**
 * Folha real (0357): o extrato mensal do Domínio fica no SharePoint do RH, na pasta do mês do FOPAG
 * (".../01  FOPAG/AAAA/MMAAAA/114-Extrato Mensal.pdf"). Mesmo conector do Comparativo (timesheet-mirror.functions.ts).
 * findPayrollExtrato só diz se o arquivo existe e quando mudou (para importar de novo quando o RH atualizar);
 * downloadPayrollExtrato devolve o PDF em base64 e o navegador o lê (pdfjs). Só administradores.
 */
const GW = "https://connector-gateway.lovable.dev/microsoft_excel";
const DRIVE = "/drives/b!5V4Lk-rJCUCH4KwrKzBCgQtORfWyeVZNr7N5qacwdyb7xsyD9fxASIPz40EKW7xL";

function keys() {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const excelKey = process.env["MICROSOFT_EXCEL_API_KEY"];
  if (!lovableKey || !excelKey) throw new Error("Conexão do SharePoint indisponível");
  return { Authorization: `Bearer ${lovableKey}`, "X-Connection-Api-Key": excelKey };
}
const encPath = (p: string) => p.split("/").map(encodeURIComponent).join("/");
const months = (d: { months?: unknown }) => {
  const ms = Array.isArray(d?.months) ? (d.months as unknown[]).map(String) : [];
  if (!ms.length || ms.length > 24 || ms.some((m) => !/^\d{4}-\d{2}$/.test(m))) throw new Error("Mês inválido");
  return { months: ms };
};
async function adminOnly(supabase: any) {
  const { data: ok } = await supabase.rpc("is_admin");
  if (!ok) throw new Error("Só administradores importam a folha");
}

export type PayrollFile = { ym: string; id: string; name: string; size: number; modified: string | null };

export const findPayrollExtrato = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(months)
  .handler(async ({ context, data }) => {
    await adminOnly(context.supabase);
    const headers = keys();
    const found: PayrollFile[] = [];
    const missing: string[] = [];
    for (const ym of data.months) {
      const res = await fetch(`${GW}${DRIVE}/root:/${encPath(extratoPath(ym))}?$select=id,name,size,lastModifiedDateTime,file`, { headers, signal: AbortSignal.timeout(15000) });
      if (res.status === 404) { missing.push(ym); continue; }
      if (!res.ok) throw new Error(`SharePoint indisponível (${res.status}): ${(await res.text()).slice(0, 300)}`);
      const it: any = await res.json();
      if (!it?.file) { missing.push(ym); continue; }
      // 13º do ano (decimoPaths): a data dele também conta, para ler de novo quando o RH gravar o 13º.
      const d = await findDecimo(ym, headers);
      const mod = [it.lastModifiedDateTime, d?.modified].filter(Boolean).sort().at(-1) ?? null;
      found.push({ ym, id: it.id, name: it.name, size: Number(it.size ?? 0), modified: mod });
    }
    return { found, missing };
  });

async function findDecimo(ym: string, headers: Record<string, string>) {
  for (const path of decimoPaths(ym)) {
    const res = await fetch(`${GW}${DRIVE}/root:/${encPath(path)}?$select=id,lastModifiedDateTime,file`, { headers, signal: AbortSignal.timeout(15000) });
    if (!res.ok) continue;
    const it: any = await res.json();
    if (it?.file) return { path, modified: (it.lastModifiedDateTime as string | undefined) ?? null };
  }
  return null;
}

/** Extrato do 13º do ano do mês (integral, senão o adiantamento); base64 vazio quando ainda não existe. */
export const downloadDecimoExtrato = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: { ym: string }) => {
    if (!/^\d{4}-\d{2}$/.test(d?.ym ?? "")) throw new Error("Mês inválido");
    return { ym: d.ym };
  })
  .handler(async ({ context, data }) => {
    await adminOnly(context.supabase);
    const headers = keys();
    const f = await findDecimo(data.ym, headers);
    if (!f) return { base64: "", path: null as string | null };
    const res = await fetch(`${GW}${DRIVE}/root:/${encPath(f.path)}:/content`, { headers, signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`Não foi possível baixar o extrato do 13º (${res.status})`);
    const u = new Uint8Array(await res.arrayBuffer());
    let s = "";
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
    return { base64: btoa(s), path: f.path as string | null };
  });

export const downloadPayrollExtrato = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: { ym: string }) => {
    if (!/^\d{4}-\d{2}$/.test(d?.ym ?? "")) throw new Error("Mês inválido");
    return { ym: d.ym };
  })
  .handler(async ({ context, data }) => {
    await adminOnly(context.supabase);
    const res = await fetch(`${GW}${DRIVE}/root:/${encPath(extratoPath(data.ym))}:/content`, { headers: keys(), signal: AbortSignal.timeout(60000) });
    if (res.status === 404) throw new Error("Extrato do mês não encontrado no SharePoint");
    if (!res.ok) throw new Error(`Não foi possível baixar o extrato (${res.status})`);
    const u = new Uint8Array(await res.arrayBuffer());
    let s = "";
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
    return { base64: btoa(s) };
  });

/**
 * Café da manhã pago na folha (rubrica 434, fora do custo/h): rateado entre os serviços pelas horas trabalhadas no
 * mês (pedido do usuário, 22/12/2026). Grava em work_entries marcadas com payroll_ym (0362) e substitui as do mês
 * a cada leitura do extrato. Só administradores.
 */
export const CAFE_RUBRIC = 434;
/** Desconto do café (falta no dia), abatido do valor pago. */
export const CAFE_DISCOUNT = 465;
export const CAFE_DESCRIPTION = "Café da manhã pago na folha (rubrica 434) · rateio pelas horas trabalhadas em cada serviço";
export const applyPayrollCafe = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: { ym: string }) => {
    if (!/^\d{4}-\d{2}$/.test(d?.ym ?? "")) throw new Error("Mês inválido");
    return { ym: d.ym };
  })
  .handler(async ({ context, data }) => {
    await adminOnly(context.supabase);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { monthHours } = await import("./purchases.server");
    const { data: people, error } = await supabaseAdmin.from("payroll_people" as never).select("rubrics, deductions").eq("ym", data.ym);
    if (error) throw error;
    let cents = 0;
    for (const p of (people ?? []) as { rubrics: { code: number; value: number }[] | null; deductions: { code: number; value: number }[] | null }[]) {
      for (const r of p.rubrics ?? []) if (Number(r.code) === CAFE_RUBRIC) cents += Math.round(Number(r.value) * 100);
      for (const r of p.deductions ?? []) if (Number(r.code) === CAFE_DISCOUNT) cents -= Math.round(Number(r.value) * 100);
    }
    const hours = [...(await monthHours(data.ym))].filter(([, h]) => h > 0);
    const total = hours.reduce((a, [, h]) => a + h, 0);
    const rows: { work_id: string; amount: number }[] = [];
    if (cents > 0 && total > 0) {
      let left = cents;
      hours.forEach(([work_id, h], i) => {
        const c = i === hours.length - 1 ? left : Math.round((cents * h) / total);
        left -= c;
        if (c) rows.push({ work_id, amount: c / 100 });
      });
    }
    const del = await supabaseAdmin.from("work_entries").delete().eq("payroll_ym" as never, data.ym as never);
    if (del.error) throw del.error;
    if (rows.length) {
      const group = crypto.randomUUID();
      const ins = await supabaseAdmin.from("work_entries").insert(rows.map((r) => ({
        work_id: r.work_id, entry_date: `${data.ym}-01`, competence_month: data.ym, category: "mao_obra", amount: r.amount,
        description: CAFE_DESCRIPTION, split_group: group, split_total: cents / 100, split_note: "Rateio pelas horas trabalhadas no mês", payroll_ym: data.ym,
      })) as never);
      if (ins.error) throw ins.error;
    }
    return { total: cents / 100, works: rows.length };
  });
