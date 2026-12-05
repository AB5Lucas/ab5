import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

function credentials() {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const excelKey = process.env["MICROSOFT_EXCEL_API_KEY"];
  if (!lovableKey || !excelKey) throw new Error("Conexão do Excel indisponível");
  return { lovableKey, excelKey };
}

/** Lê agora as pastas de XML e de notas do mês (botão "Sincronizar" em Frota › Abastecimento). */
export const syncFleetNotesNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { month: string }) => {
    if (!/^\d{4}-\d{2}$/.test(d?.month ?? "")) throw new Error("Mês inválido");
    return d;
  })
  .handler(async ({ data, context }) => {
    const { data: allowed, error } = await context.supabase.rpc("can_access_page", { _path: "/frota/notas" });
    if (error || !allowed) throw new Error("Você não tem acesso a Frota › Abastecimento");
    const { executeFleetNotesSync } = await import("./fleet-notes.server");
    return executeFleetNotesSync(data.month, credentials());
  });

/** Miniaturas das fotos das notas do mês (tela de atribuição). */
export const fleetNoteThumbnails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { month: string }) => {
    if (!/^\d{4}-\d{2}$/.test(d?.month ?? "")) throw new Error("Mês inválido");
    return d;
  })
  .handler(async ({ data, context }) => {
    const { data: allowed, error } = await context.supabase.rpc("can_access_page", { _path: "/frota/notas" });
    if (error || !allowed) throw new Error("Você não tem acesso a Frota › Abastecimento");
    const { noteThumbnails } = await import("./fleet-notes.server");
    return noteThumbnails(data.month, credentials());
  });

/** Abre a nota (arquivo da pasta de notas) no SharePoint. */
export const fleetNoteLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { itemId: string }) => {
    if (!d?.itemId || typeof d.itemId !== "string") throw new Error("Arquivo inválido");
    return d;
  })
  .handler(async ({ data, context }) => {
    const { data: allowed, error } = await context.supabase.rpc("can_access_page", { _path: "/frota/notas" });
    if (error || !allowed) throw new Error("Você não tem acesso a Frota › Abastecimento");
    const [a, b] = await Promise.all([
      context.supabase.from("fleet_note_docs").select("item_id").eq("item_id", data.itemId).limit(1),
      context.supabase.from("fleet_invoices").select("item_id").eq("item_id", data.itemId).limit(1),
    ]);
    if (!(a.data?.length || b.data?.length)) throw new Error("Arquivo não encontrado");
    const { noteFileUrl } = await import("./fleet-notes.server");
    return noteFileUrl(data.itemId, credentials());
  });

/** Lê a pasta das faturas do posto (Frota › Abastecimento › Fiscal). */
export const syncFleetInvoicesNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: allowed, error } = await context.supabase.rpc("can_access_page", { _path: "/frota/notas" });
    if (error || !allowed) throw new Error("Você não tem acesso a Frota › Abastecimento");
    const { executeFleetInvoicesSync } = await import("./fleet-notes.server");
    return executeFleetInvoicesSync(credentials());
  });
