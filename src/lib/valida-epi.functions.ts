import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Ctx = { supabase: SupabaseClient<Database>; userId: string };
async function assertCanSync(context: Ctx) {
  const db = context.supabase as unknown as { rpc: (f: string, a?: unknown) => PromiseLike<{ data: unknown }> };
  const [edit, server] = await Promise.all([db.rpc("alm_general", { _edit: true }), context.supabase.from("alm_warehouses").select("id").eq("active", true).or(`titular_id.eq.${context.userId},substitute_id.eq.${context.userId}`).limit(1)]);
  if (!edit.data && !server.data?.length) throw new Error("Só o responsável do almoxarifado ou a gestão atualiza o estoque");
}

/** Estoque › "Atualizar do Valida": mesma leitura das 08:00, na hora. Gestão, acesso geral de edição e responsáveis dos almoxarifados. */
export const syncValidaNow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await assertCanSync(context);
  const { executeValidaSync } = await import("./valida-epi.server");
  const res = await executeValidaSync("manual");
  if (res.status === "error") throw new Error(res.message);
  return res.result ?? null;
});

/** Custo de EPI por obra, logo depois do saldo (chamada separada: a primeira carga é mais longa). */
export const syncValidaCosts = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await assertCanSync(context);
  const { executeEpiCosts } = await import("./valida-epi-cost.server");
  const res = await executeEpiCosts("manual");
  if (res.status === "error") throw new Error(`Custo de EPI: ${res.message}`);
  return null;
});
