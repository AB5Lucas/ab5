import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { parseReportText, reportPrompt, type ReportData, type ReportKind, type ReportText } from "./work-report";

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
    const { askClaude, hasClaudeKey } = await import("./claude-ai.server");
    if (!hasClaudeKey()) throw new Error("IA não configurada (ANTHROPIC_API_KEY)");
    const { data: client, error: ce } = await sb.from("clients").select("name, city, manager_id").eq("id", data.clientId).single();
    if (ce) throw new Error(ce.message);
    let q = sb.from("rdos").select("id, number, report_date, activities, notes, work_id, works!inner(name, client_id, order_number, quote_number, manager_id)")
      .eq("works.client_id", data.clientId).order("report_date").order("number").limit(400);
    if (data.workId) q = q.eq("work_id", data.workId);
    if (data.kind === "semanal") q = q.gte("report_date", data.from!).lte("report_date", data.to!);
    const { data: rdos, error } = await q;
    if (error) throw new Error(error.message);
    if (!rdos?.length) throw new Error("Nenhum RDO nesse período");

    // Em blocos: a API devolve no máximo 1000 linhas por consulta.
    const ids = rdos.map((r) => r.id), team: { rdo_id: string; collaborator_id: string; worked_hours: number | null }[] = [], media: { rdo_id: string; storage_path: string }[] = [];
    for (let i = 0; i < ids.length; i += 15) {
      const part = ids.slice(i, i + 15);
      const [t, m] = await Promise.all([
        sb.from("rdo_workforce").select("rdo_id, collaborator_id, worked_hours").in("rdo_id", part).eq("present", true),
        sb.from("rdo_media").select("rdo_id, storage_path").in("rdo_id", part).eq("kind", "photo").order("created_at"),
      ]);
      if (t.error || m.error) throw new Error((t.error ?? m.error)!.message);
      team.push(...(t.data ?? [])); media.push(...(m.data ?? []));
    }
    const services = [...new Set(rdos.map((r) => r.works.name))];
    const first = rdos[0]!, last = rdos[rdos.length - 1]!, single = new Set(rdos.map((r) => r.work_id)).size === 1;
    const to = data.kind === "semanal" ? data.to! : last.report_date;
    const managerId = (single ? first.works.manager_id : null) ?? client.manager_id;
    const [prog, manager] = await Promise.all([
      single ? sb.from("work_progress").select("percent, month").eq("work_id", first.work_id).lte("month", to).order("month", { ascending: false }).limit(1).maybeSingle() : null,
      managerId ? sb.from("collaborators").select("full_name").eq("id", managerId).maybeSingle() : null,
    ]);
    const report: ReportData = {
      kind: data.kind, from: data.kind === "semanal" ? data.from! : first.report_date, to, client: client.name, city: client.city, services,
      order: single ? first.works.order_number : null, quote: single ? first.works.quote_number : null, manager: manager?.data?.full_name ?? null,
      progress: prog?.data ? { percent: Number(prog.data.percent), date: prog.data.month } : null,
      rdos: rdos.map((r) => {
        const people = team.filter((t) => t.rdo_id === r.id);
        return {
          id: r.id, number: r.number, date: r.report_date, service: r.works.name, activities: (r.activities ?? "").trim(), notes: (r.notes ?? "").trim(),
          people: people.map((p) => p.collaborator_id), hours: people.reduce((a, p) => a + Number(p.worked_hours ?? 0), 0),
          photos: media.filter((m) => m.rdo_id === r.id).map((m) => m.storage_path),
        };
      }),
    };
    if (!report.rdos.some((r) => r.activities || r.notes)) throw new Error("Os RDOs desse período não têm atividades nem observações preenchidas");
    const text = parseReportText(await askClaude(reportPrompt(report), { effort: "low", timeoutMs: 110000 }));
    return { data: report, text };
  });
