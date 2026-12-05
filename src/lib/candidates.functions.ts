import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const syncCandidates = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: ok, error } = await context.supabase.rpc("can_access_page_strict", { _path: "/demandas/contratacoes" });
    if (error || !ok) throw new Error("Sem acesso a Contratações");
    const lovableKey = process.env["LOVABLE_API_KEY"], excelKey = process.env["MICROSOFT_EXCEL_API_KEY"];
    if (!lovableKey || !excelKey) throw new Error("Conexão com o servidor de arquivos indisponível");
    const { startCandidateSync } = await import("./candidates.server");
    const { deferBilling } = await import("./billing-background.server");
    const { started, runId, task } = await startCandidateSync({ lovableKey, excelKey, onedriveKey: process.env["MICROSOFT_ONEDRIVE_API_KEY"] });
    deferBilling(task.catch(e => console.error("Candidate sync failed", e)));
    return { started, runId };
  });
