import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const syncMedicalLeaves = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: ok, error } = await context.supabase.rpc("can_access_page", { _path: "/ausencias" });
    if (error || !ok) throw new Error("Sem acesso a Ausências");
    const lovableKey = process.env["LOVABLE_API_KEY"], excelKey = process.env["MICROSOFT_EXCEL_API_KEY"];
    if (!lovableKey || !excelKey) throw new Error("Conexão com o servidor de arquivos indisponível");
    const { startMedicalLeaveSync } = await import("./medical-leaves.server");
    const { deferBilling } = await import("./billing-background.server");
    const { started,runIds,task } = await startMedicalLeaveSync({ lovableKey,excelKey,onedriveKey:process.env["MICROSOFT_ONEDRIVE_API_KEY"] }, undefined, { resume: true });
    const background = task.catch(e => console.error("Medical leaves sync failed",e));
    // Preview Node keeps the promise alive; published requests use waitUntil.
    deferBilling(background);
    return {started,runIds};
  });
