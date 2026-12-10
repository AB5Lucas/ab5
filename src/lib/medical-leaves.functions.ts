import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const syncMedicalLeaves = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: ok, error } = await context.supabase.rpc("can_access_page", { _path: "/ausencias" });
    if (error || !ok) throw new Error("Sem acesso a Ausências");
    const lovableKey = process.env["LOVABLE_API_KEY"], excelKey = process.env["MICROSOFT_EXCEL_API_KEY"];
    if (!lovableKey || !excelKey) throw new Error("Conexão com o servidor de arquivos indisponível");
    const { startMedicalLeaveSync } = await import("./medical-leaves.server");
    const { started,runIds,task } = await startMedicalLeaveSync({ lovableKey,excelKey,onedriveKey:process.env["MICROSOFT_ONEDRIVE_API_KEY"] }, undefined, { resume: true });
    // O botão espera a leitura terminar (até ~100 s, 20 arquivos): no site publicado a tarefa "em segundo plano"
    // era encerrada logo depois da resposta e a sincronização nunca andava.
    const results = await task.catch(e => { console.error("Medical leaves sync failed",e); return null; });
    const sum = (k: "processed" | "created" | "renamed" | "pending") => (results ?? []).reduce((n, r) => n + r[k], 0);
    return { started, runIds, failed: started && !results, processed: sum("processed"), created: sum("created"), renamed: sum("renamed"), pending: sum("pending") };
  });
