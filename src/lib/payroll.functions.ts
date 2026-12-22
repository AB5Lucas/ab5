import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { extratoPath } from "./payroll-extrato";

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
      found.push({ ym, id: it.id, name: it.name, size: Number(it.size ?? 0), modified: it.lastModifiedDateTime ?? null });
    }
    return { found, missing };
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
