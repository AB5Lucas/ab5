import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Botão "Sincronizar agora" da aba Atestados. */
export const syncMedicalLeaves = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: ok } = await context.supabase.rpc("can_access_page", { _path: "/ausencias" });
    if (!ok) throw new Error("Sem acesso a Ausências");
    const lovableKey = process.env["LOVABLE_API_KEY"], excelKey = process.env["MICROSOFT_EXCEL_API_KEY"];
    if (!lovableKey || !excelKey) throw new Error("Conexão com o servidor de arquivos indisponível");
    const { executeMedicalLeaveSync } = await import("./medical-leaves.server");
    return executeMedicalLeaveSync({ lovableKey, excelKey, onedriveKey: process.env["MICROSOFT_ONEDRIVE_API_KEY"] });
  });
