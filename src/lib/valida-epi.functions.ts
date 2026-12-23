import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Estoque › "Atualizar do Valida": mesma leitura das 08:00, na hora. Gestão, acesso geral de edição e responsáveis dos almoxarifados. */
export const syncValidaNow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const db = context.supabase as unknown as { rpc: (f: string, a?: unknown) => PromiseLike<{ data: unknown }> };
  const [edit, server] = await Promise.all([db.rpc("alm_general", { _edit: true }), context.supabase.from("alm_warehouses").select("id").eq("active", true).or(`titular_id.eq.${context.userId},substitute_id.eq.${context.userId}`).limit(1)]);
  if (!edit.data && !server.data?.length) throw new Error("Só o responsável do almoxarifado ou a gestão atualiza o estoque");
  const { executeValidaSync } = await import("./valida-epi.server");
  const res = await executeValidaSync("manual");
  if (res.status === "error") throw new Error(res.message);
  return res.result ?? null;
});
