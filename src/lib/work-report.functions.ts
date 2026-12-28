import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ReportData, ReportKind, ReportText } from "./work-report";

const UUID = /^[0-9a-f-]{36}$/i, DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Textos e números do relatório de obra (resumo semanal ou entrega). Usa a sessão do usuário: a RLS só entrega os RDOs que ele
 * já pode ver. As fotos e o PDF ficam no navegador (lib/work-report-client.ts).
 */
export const generateWorkReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { kind: ReportKind; clientId: string; workId: string | null; from: string | null; to: string | null }) => {
    if (d?.kind !== "semanal" && d?.kind !== "entrega") throw new Error("Tipo de relatório inválido");
    if (!UUID.test(d.clientId ?? "")) throw new Error("Selecione o cliente");
    if (d.workId !== null && !UUID.test(d.workId)) throw new Error("Serviço inválido");
    if (d.kind === "entrega" && !d.workId) throw new Error("Selecione o serviço");
    if (d.kind === "semanal" && !(DAY.test(d.from ?? "") && DAY.test(d.to ?? "") && d.from! <= d.to!)) throw new Error("Informe o período");
    return d;
  })
  .handler(async ({ data, context }): Promise<{ data: ReportData; text: ReportText }> => {
    const sb = context.supabase;
    const { data: cliente } = await sb.rpc("is_cliente");
    if (cliente) throw new Error("Você não tem acesso aos relatórios de obra");
    const { hasClaudeKey } = await import("./claude-ai.server");
    if (!hasClaudeKey()) throw new Error("IA não configurada (ANTHROPIC_API_KEY)");
    const { readReport, writeReport } = await import("./work-report.server");
    const report = await readReport(sb, data);
    return { data: report, text: await writeReport(report) };
  });
